// STATUS AUDIT — the model behind RELAY HONESTY.
//
// The question this answers is not "what is my status" but "which relay is lying about it". A NIP-38 status
// is kind 30315, an *addressable* event: one address per (pubkey, `d` tag), where the newest `created_at`
// wins. Three separate promises make it disappear, and any relay may break any of them:
//
//   1. replacement — a newer event at the same address makes the older one obsolete (addressable events);
//   2. deletion    — a kind 5 naming the event id (`e`) or its address (`a`) removes it (NIP-09);
//   3. expiry      — an `expiration` tag means the relay should drop the event after that time (NIP-40).
//
// woopod publishes "now playing" statuses with a six-minute expiry, so a relay that ignores expiry serves a
// listening session from days ago. That is the case this model exists for.
//
// Everything here is pure: events in, verdicts out. No network, no DOM, no clock of its own — `now` is
// passed in, so a test can pin it.

export const KIND_STATUS = 30315;
export const KIND_DELETE = 5;

// His relays first, then a few large public ones. Editable in the view: this is a starting point, not a
// claim that these five are the whole network.
export const DEFAULT_RELAYS = [
    'wss://nostr.satoshi.si',
    'wss://relay.damus.io',
    'wss://nos.lol',
    'wss://relay.primal.net',
    'wss://nostr-01.yakihonne.com',
];

export function normalizeRelayUrl(raw) {
    let text = String(raw || '').trim();
    if (!text || text.startsWith('#')) return '';
    if (!/^wss?:\/\//i.test(text)) text = `wss://${text}`;
    const loopback = /^ws:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(text);
    if (!loopback) text = text.replace(/^ws:\/\//i, 'wss://');   // https pages cannot open plain ws://
    return text.replace(/\/+$/, '');
}

export function parseRelayList(text) {
    const out = [];
    for (const piece of String(text || '').split(/[\s,]+/)) {
        const url = normalizeRelayUrl(piece);
        if (url && !out.includes(url)) out.push(url);
    }
    return out;
}

export function isHexKey(text) {
    return /^[0-9a-f]{64}$/i.test(String(text || '').trim());
}

export function tagValues(event, name) {
    return (event?.tags || []).filter(tag => Array.isArray(tag) && tag[0] === name).map(tag => tag[1]);
}

export function tagValue(event, name) {
    return tagValues(event, name)[0];
}

/** The addressable coordinate a status lives at: `30315:<pubkey>:<d>`. */
export function statusAddress(pubkey, identifier = '') {
    return `${KIND_STATUS}:${pubkey}:${identifier || ''}`;
}

export function expirationOf(event) {
    const raw = Number(tagValue(event, 'expiration'));
    return Number.isFinite(raw) && raw > 0 ? raw : null;
}

/** The filters the view sends to every relay: this author's statuses and their deletion receipts. */
export function queryFilters(pubkey, { statusLimit = 200, deleteLimit = 200 } = {}) {
    return [
        { kinds: [KIND_STATUS], authors: [pubkey], limit: statusLimit },
        { kinds: [KIND_DELETE], authors: [pubkey], limit: deleteLimit },
    ];
}

/**
 * One NIP-01 REQ carrying BOTH filters. Sending them as two separate REQ messages with the same
 * subscription id is the trap: the relay answers the first with its own EOSE, the client settles there and
 * closes the socket, and the deletion receipts — the second filter — never arrive. The view then reports a
 * deleted status as clean, which is the one wrong answer this tool must never give.
 */
export function buildRequest(subId, pubkey, options = {}) {
    return ['REQ', subId, ...queryFilters(pubkey, options)];
}

function indexDeletions(events) {
    const byId = new Map();
    const byAddress = new Map();
    for (const event of events) {
        if (Number(event.kind) !== KIND_DELETE) continue;
        for (const id of tagValues(event, 'e')) {
            const previous = byId.get(id) || 0;
            if (Number(event.created_at) > previous) byId.set(id, Number(event.created_at));
        }
        for (const address of tagValues(event, 'a')) {
            const previous = byAddress.get(address) || 0;
            if (Number(event.created_at) > previous) byAddress.set(address, Number(event.created_at));
        }
    }
    return { byId, byAddress };
}

function isDeleted(variant, address, deletions) {
    const byId = deletions.byId.get(variant.id);
    if (byId !== undefined && byId >= Number(variant.created_at)) return true;
    const byAddress = deletions.byAddress.get(address);
    return byAddress !== undefined && byAddress >= Number(variant.created_at);
}

/**
 * eventsByRelay: { 'wss://relay': [event, …] }
 * Returns groups keyed by address, each variant labelled with the relays that serve it and the promises
 * those relays broke. `relaySkew` names the relays holding an older copy than the newest one seen anywhere —
 * those are the relays that ignored replacement.
 */
export function auditStatuses(eventsByRelay, { now = Math.floor(Date.now() / 1000), pubkey = null } = {}) {
    const relays = Object.keys(eventsByRelay || {});
    const allEvents = [];
    for (const relay of relays) {
        for (const event of eventsByRelay[relay] || []) allEvents.push({ relay, event });
    }
    const deletions = indexDeletions(allEvents.map(entry => entry.event));

    const byAddress = new Map();
    for (const { relay, event } of allEvents) {
        if (Number(event.kind) !== KIND_STATUS) continue;
        const author = event.pubkey || pubkey;
        if (!author) continue;
        const identifier = tagValue(event, 'd') || '';
        const address = statusAddress(author, identifier);
        if (!byAddress.has(address)) byAddress.set(address, { address, identifier, pubkey: author, variants: new Map() });
        const group = byAddress.get(address);
        const existing = group.variants.get(event.id);
        if (existing) {
            if (!existing.relays.includes(relay)) existing.relays.push(relay);
        } else {
            group.variants.set(event.id, {
                id: event.id,
                identifier,
                address,
                created_at: Number(event.created_at) || 0,
                content: typeof event.content === 'string' ? event.content : '',
                client: tagValue(event, 'client') || '',
                expiration: expirationOf(event),
                relays: [relay],
                raw: event,
            });
        }
    }

    const groups = [];
    for (const group of byAddress.values()) {
        const variants = Array.from(group.variants.values()).sort((a, b) => b.created_at - a.created_at);
        const newest = variants[0] || null;
        for (const variant of variants) {
            variant.expired = variant.expiration !== null && variant.expiration <= now;
            variant.deleted = isDeleted(variant, group.address, deletions);
            variant.superseded = newest !== null && variant.created_at < newest.created_at;
        }
        // A relay that serves an older variant of an address while a newer one exists anywhere has not
        // implemented addressable replacement. It is not an error: it is the finding.
        const skewRelays = [];
        for (const relay of relays) {
            const served = variants.filter(variant => variant.relays.includes(relay));
            if (!served.length) continue;
            const newestHere = served.reduce((best, variant) => (variant.created_at > best.created_at ? variant : best), served[0]);
            if (newest && newestHere.id !== newest.id) skewRelays.push(relay);
        }
        // Which relays returned a deletion naming this address or one of its versions: a relay that stored
        // the event but never the receipt is the one serving a deleted status.
        const deletionRelays = [];
        for (const { relay, event } of allEvents) {
            if (Number(event.kind) !== KIND_DELETE) continue;
            const hitsId = variants.some(variant => tagValues(event, 'e').includes(variant.id));
            const hitsAddress = tagValues(event, 'a').includes(group.address);
            if ((hitsId || hitsAddress) && !deletionRelays.includes(relay)) deletionRelays.push(relay);
        }
        const flags = {
            versions: variants.length > 1,
            skew: skewRelays.length > 0,
            expired: newest ? newest.expired : false,
            deleted: variants.some(variant => variant.deleted),
            empty: newest ? newest.content.trim() === '' : true,
        };
        groups.push({
            ...group,
            variants,
            newest,
            flags,
            skewRelays,
            deletionRelays,
            relays: Array.from(new Set(variants.flatMap(variant => variant.relays))),
        });
    }
    groups.sort((a, b) => (b.newest?.created_at || 0) - (a.newest?.created_at || 0));

    const totals = {
        relays: relays.length,
        groups: groups.length,
        statuses: groups.reduce((sum, group) => sum + group.variants.length, 0),
        expired: groups.filter(group => group.flags.expired).length,
        deleted: groups.filter(group => group.flags.deleted).length,
        skew: groups.filter(group => group.flags.skew).length,
        empty: groups.filter(group => group.flags.empty).length,
    };
    return { groups, totals, deletions: deletions.byId.size + deletions.byAddress.size };
}

/**
 * A NIP-09 deletion for the selected variants: one `e` per event and one `a` per address, plus the `k`
 * tag NIP-09 asks for. The `a` tag is the part most clients forget, and it is the part that removes the
 * address rather than a single version of it.
 */
export function buildDeletionEvent({ pubkey, variants = [], reason = '', now = Math.floor(Date.now() / 1000) }) {
    if (!isHexKey(pubkey)) throw new Error('a 64-character hex public key is needed to build a deletion');
    if (!variants.length) throw new Error('nothing selected to delete');
    const tags = [];
    const seenE = new Set();
    const seenA = new Set();
    for (const variant of variants) {
        if (!seenE.has(variant.id)) {
            seenE.add(variant.id);
            tags.push(['e', variant.id]);
        }
        const address = variant.address || statusAddress(pubkey, variant.identifier || '');
        if (!seenA.has(address)) {
            seenA.add(address);
            tags.push(['a', address]);
        }
    }
    tags.push(['k', String(KIND_STATUS)]);
    return { kind: KIND_DELETE, created_at: now, tags, content: reason || '', pubkey };
}

/**
 * The clear that works even on a relay that ignores NIP-09: a fresh status at the same address with empty
 * content. Every NIP-38 client renders that as "no status", and replacement is the one promise a relay must
 * implement to be a relay at all.
 */
export function buildClearEvent({ pubkey, identifier = '', reason = '', now = Math.floor(Date.now() / 1000) }) {
    if (!isHexKey(pubkey)) throw new Error('a 64-character hex public key is needed to build a status');
    const tags = [['d', identifier || ''], ['client', 'domen.si']];
    return { kind: KIND_STATUS, created_at: now, tags, content: '', pubkey, _reason: reason };
}

/** One sentence for the top of the view. */
export function describeAudit(audit) {
    const { totals, groups } = audit;
    if (!totals.groups) return 'No status found on the relays that answered.';
    const parts = [`${totals.groups} status${totals.groups === 1 ? '' : 'es'} across ${totals.relays} relay${totals.relays === 1 ? '' : 's'}`];
    if (totals.expired) parts.push(`${totals.expired} kept past expiry`);
    if (totals.deleted) parts.push(`${totals.deleted} still served after a deletion`);
    if (totals.skew) {
        const names = Array.from(new Set(groups.filter(group => group.flags.skew).flatMap(group => group.skewRelays)))
            .map(url => url.replace(/^wss:\/\//, ''));
        parts.push(`${names.length} relay${names.length === 1 ? '' : 's'} holding an old copy (${names.join(', ')})`);
    }
    return `${parts.join(' · ')}.`;
}

/** Everything the view needs to show one variant as a line of text. */
export function variantLine(variant) {
    const bits = [variant.client || 'unknown client'];
    if (variant.expired) bits.push('expired');
    if (variant.deleted) bits.push('deleted');
    if (variant.superseded) bits.push('old copy');
    return bits.join(' · ');
}
