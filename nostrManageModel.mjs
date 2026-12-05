// NOSTR MANAGE — the model behind the other lists a reader can own, beside the NIP-38 statuses.
//
// The site already reads Nostr events; this is the first place where it writes things the reader owns. The
// kinds chosen are the ones a person actually manages by hand, and each is replaceable or addressable, so a
// write is a whole-list replacement — which is why reading the current version before editing matters:
//
//   10002  NIP-65  relay list ("where people can find me, and where I read")
//   10000  NIP-51  mute list
//   30315  NIP-38  statuses, one address per `d` tag (handled by statusAuditModel)
//   5      NIP-09  deletions, which can remove any event or address
//
// Nothing here touches a key. Every builder returns an unsigned template; the reader's own signer signs it.
//
// The rules the parsers follow: never invent an entry the relay did not send, never lose a tag the reader
// did not ask to change (a mute list has hashtags, words and threads beside the pubkeys, and a rebuild that
// drops them silently unmutes things), and keep the order stable so a diff of two versions is readable.

export const KIND_MUTE_LIST = 10000;
export const KIND_RELAY_LIST = 10002;
export const KIND_BOOKMARK_LIST = 10003;
export const KIND_APP_DATA = 30078;

export const MANAGED_KINDS = [
    { kind: KIND_RELAY_LIST, name: 'RELAY LIST', nip: '65', addressable: false },
    { kind: KIND_MUTE_LIST, name: 'MUTE LIST', nip: '51', addressable: false },
    { kind: 30315, name: 'STATUS', nip: '38', addressable: true },
];

export function tagValues(event, name) {
    return (event?.tags || []).filter(tag => Array.isArray(tag) && tag[0] === name).map(tag => tag[1]);
}

export function isHexKey(text) {
    return /^[0-9a-f]{64}$/i.test(String(text || '').trim());
}

/** A replaceable event's coordinate: `kind:<pubkey>:`. Kept identical to what NIP-01 calls an address. */
export function replaceableAddress(pubkey, kind) {
    return `${kind}:${pubkey}:`;
}

// ---- NIP-65 relay list -------------------------------------------------------------------------------

/**
 * Reads a kind 10002 event: one `r` tag per relay, with an optional marker. No marker means read *and*
 * write, which is the part clients get wrong in both directions.
 */
export function parseRelayList(event) {
    const entries = [];
    const seen = new Set();
    for (const tag of event?.tags || []) {
        if (!Array.isArray(tag) || tag[0] !== 'r') continue;
        const url = String(tag[1] || '').trim();
        if (!url || seen.has(url)) continue;
        seen.add(url);
        const marker = String(tag[2] || '').toLowerCase();
        entries.push({
            url,
            read: marker ? marker === 'read' : true,
            write: marker ? marker === 'write' : true,
            marked: !!marker,
        });
    }
    return {
        entries,
        created_at: Number(event?.created_at) || 0,
        id: event?.id || null,
        unknownTags: (event?.tags || []).filter(tag => Array.isArray(tag) && !['r', 'alt', 'client', 'nonce'].includes(tag[0])),
    };
}

/** Builds the replacement relay list. A relay used for both directions is written without a marker. */
export function buildRelayListEvent({ pubkey, entries = [], now = Math.floor(Date.now() / 1000), keepUnknown = [] }) {
    if (!isHexKey(pubkey)) throw new Error('a 64-character hex public key is needed');
    const tags = [];
    const used = new Set();
    for (const entry of entries) {
        const url = String(entry.url || '').trim();
        if (!url || used.has(url)) continue;
        used.add(url);
        if (entry.read && entry.write) tags.push(['r', url]);
        else if (entry.read) tags.push(['r', url, 'read']);
        else if (entry.write) tags.push(['r', url, 'write']);
        // an entry with neither is dropped: a relay nobody reads and nobody writes to is a typo
    }
    for (const tag of keepUnknown) tags.push(tag);
    return { kind: KIND_RELAY_LIST, created_at: now, tags, content: '', pubkey };
}

// ---- NIP-51 mute list --------------------------------------------------------------------------------

/**
 * Reads a kind 10000 event by category. Every category is kept, including the ones this tool does not edit,
 * because rebuilding a mute list is a whole-list write.
 */
export function parseMuteList(event) {
    const out = { pubkeys: [], hashtags: [], words: [], threads: [], events: [], relays: [], other: [] };
    const push = (list, value) => { if (value && !list.includes(value)) list.push(value); };
    for (const tag of event?.tags || []) {
        if (!Array.isArray(tag)) continue;
        const value = tag[1];
        if (tag[0] === 'p') push(out.pubkeys, value);
        else if (tag[0] === 't') push(out.hashtags, value);
        else if (tag[0] === 'word') push(out.words, value);
        else if (tag[0] === 'e') push(out.events, value);
        else if (tag[0] === 'a') push(out.threads, value);
        else if (tag[0] === 'r') push(out.relays, value);
        else if (tag[0] !== 'client' && tag[0] !== 'alt' && tag[0] !== 'nonce') out.other.push(tag);
    }
    return { ...out, created_at: Number(event?.created_at) || 0, id: event?.id || null };
}

export function buildMuteListEvent({ pubkey, mute, now = Math.floor(Date.now() / 1000) }) {
    if (!isHexKey(pubkey)) throw new Error('a 64-character hex public key is needed');
    const source = mute || {};
    const tags = [];
    for (const value of source.pubkeys || []) if (value) tags.push(['p', value]);
    for (const value of source.hashtags || []) if (value) tags.push(['t', value]);
    for (const value of source.words || []) if (value) tags.push(['word', value]);
    for (const value of source.events || []) if (value) tags.push(['e', value]);
    for (const value of source.threads || []) if (value) tags.push(['a', value]);
    for (const value of source.relays || []) if (value) tags.push(['r', value]);
    for (const tag of source.other || []) if (Array.isArray(tag)) tags.push(tag);
    return { kind: KIND_MUTE_LIST, created_at: now, tags, content: '', pubkey };
}

/** The one mute entry a reader is most likely to undo: a public key, by hex or npub. */
export function withoutMutePubkey(mute, pubkeyHex) {
    const target = String(pubkeyHex || '').toLowerCase();
    return { ...mute, pubkeys: (mute.pubkeys || []).filter(value => String(value).toLowerCase() !== target) };
}

// ---- writing a status --------------------------------------------------------------------------------

/**
 * A status the reader writes. `expirationMinutes` > 0 adds a NIP-40 expiry, which is what a now-playing
 * style status wants and what a permanent one must not have.
 */
export function buildStatusEvent({ pubkey, identifier = 'general', content = '', expirationMinutes = 0, now = Math.floor(Date.now() / 1000), client = 'domen.si' }) {
    if (!isHexKey(pubkey)) throw new Error('a 64-character hex public key is needed');
    const tags = [['d', identifier || '']];
    if (client) tags.push(['client', client]);
    if (Number(expirationMinutes) > 0) {
        tags.push(['expiration', String(now + Math.round(Number(expirationMinutes) * 60))]);
    }
    return { kind: 30315, created_at: now, tags, content: String(content || ''), pubkey };
}

// ---- NIP-09 deletions, for anything ---------------------------------------------------------------

/**
 * A deletion for any event ids and any addresses. NIP-09 wants a `k` per kind named, so the caller may pass
 * the kinds it is deleting; when it does not, the kinds are read out of the addresses.
 */
export function buildDeletionFor({ pubkey, ids = [], addresses = [], kinds = [], reason = '', now = Math.floor(Date.now() / 1000) }) {
    if (!isHexKey(pubkey)) throw new Error('a 64-character hex public key is needed');
    const tags = [];
    const seenIds = new Set();
    const seenAddresses = new Set();
    for (const id of ids) {
        const value = String(id || '').trim().toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(value) || seenIds.has(value)) continue;
        seenIds.add(value);
        tags.push(['e', value]);
    }
    const kindsFound = new Set(kinds.map(String));
    for (const address of addresses) {
        const value = String(address || '').trim();
        if (!/^\d+:[0-9a-f]{64}:/.test(value) || seenAddresses.has(value)) continue;
        seenAddresses.add(value);
        tags.push(['a', value]);
        kindsFound.add(value.split(':')[0]);
    }
    if (!tags.length) throw new Error('nothing valid to delete: give a 64-character event id or a kind:pubkey:d address');
    for (const kind of kindsFound) if (kind) tags.push(['k', kind]);
    return { kind: 5, created_at: now, tags, content: String(reason || ''), pubkey };
}

// ---- auditing any replaceable kind ---------------------------------------------------------------

/**
 * The same question the status view asks, for a kind that has one version per author (10000, 10002, …):
 * which relays serve which version, and which of them are serving an old one. Expiry and deletion are
 * checked too, because a relay may serve a version the author already replaced or deleted.
 */
export function auditReplaceable(eventsByRelay, kind, { now = Math.floor(Date.now() / 1000), pubkey = null } = {}) {
    const relays = Object.keys(eventsByRelay || {});
    const variants = new Map();
    const deletions = { ids: new Map(), addresses: new Map() };
    for (const relay of relays) {
        for (const event of eventsByRelay[relay] || []) {
            if (Number(event.kind) === 5) {
                for (const tag of event.tags || []) {
                    if (tag[0] === 'e') deletions.ids.set(tag[1], Math.max(deletions.ids.get(tag[1]) || 0, Number(event.created_at) || 0));
                    if (tag[0] === 'a') deletions.addresses.set(tag[1], Math.max(deletions.addresses.get(tag[1]) || 0, Number(event.created_at) || 0));
                }
                continue;
            }
            if (Number(event.kind) !== Number(kind)) continue;
            const existing = variants.get(event.id);
            if (existing) {
                if (!existing.relays.includes(relay)) existing.relays.push(relay);
                continue;
            }
            variants.set(event.id, {
                id: event.id,
                created_at: Number(event.created_at) || 0,
                content: typeof event.content === 'string' ? event.content : '',
                relays: [relay],
                raw: event,
                expiration: Number((event.tags || []).find(tag => tag[0] === 'expiration')?.[1]) || null,
            });
        }
    }
    const author = pubkey || Array.from(variants.values())[0]?.raw?.pubkey || null;
    const address = author ? replaceableAddress(author, kind) : null;
    const list = Array.from(variants.values()).sort((a, b) => b.created_at - a.created_at);
    for (const variant of list) {
        variant.expired = variant.expiration !== null && variant.expiration <= now;
        variant.deleted = (deletions.ids.get(variant.id) || 0) >= variant.created_at
            || (address !== null && (deletions.addresses.get(address) || 0) >= variant.created_at);
    }
    const newest = list[0] || null;
    const skewRelays = [];
    for (const relay of relays) {
        const served = list.filter(variant => variant.relays.includes(relay));
        if (!served.length || !newest) continue;
        const newestHere = served.reduce((best, variant) => (variant.created_at > best.created_at ? variant : best), served[0]);
        if (newestHere.id !== newest.id) skewRelays.push(relay);
    }
    return {
        kind: Number(kind),
        address,
        variants: list,
        newest,
        skewRelays,
        relays: Array.from(new Set(list.flatMap(variant => variant.relays))),
        flags: {
            missing: list.length === 0,
            versions: list.length > 1,
            skew: skewRelays.length > 0,
            expired: newest ? newest.expired : false,
            deleted: list.some(variant => variant.deleted),
        },
    };
}

export function describeReplaceable(audit, label) {
    if (!audit) return '';
    if (audit.flags.missing) return `No ${label} found on the relays that answered.`;
    const parts = [`${label} from ${new Date(audit.newest.created_at * 1000).toISOString().replace('T', ' ').slice(0, 16)} UTC`];
    if (audit.variants.length > 1) parts.push(`${audit.variants.length} versions in circulation`);
    if (audit.skewRelays.length) parts.push(`old copy on ${audit.skewRelays.map(url => url.replace(/^wss:\/\//, '')).join(', ')}`);
    if (audit.flags.expired) parts.push('past its expiration');
    if (audit.flags.deleted) parts.push('deleted by its author, still served');
    return `${parts.join(' · ')}.`;
}
