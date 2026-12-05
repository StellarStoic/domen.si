// Tests for RELAY HONESTY. The fixtures are the real events D's own relays returned on 5 December 2026:
// a woopod "now playing" status with a six-minute expiry, an older copy of the same status on damus, and an
// empty Amethyst status that one relay kept after a deletion.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    DEFAULT_RELAYS, KIND_STATUS, KIND_DELETE, normalizeRelayUrl, parseRelayList, statusAddress,
    expirationOf, queryFilters, buildRequest, auditStatuses, buildDeletionEvent, buildClearEvent, describeAudit,
    variantLine, isHexKey,
} from '../statusAuditModel.mjs';

const PUB = '000000005e9dda01479c76c5f4fccbaebe4e7856e02f8e85adba05ad62ad6927';

const MUSIC_NEW = {
    id: '3b8394b4a75ed908f2f8' + '0'.repeat(44),
    pubkey: PUB,
    kind: 30315,
    created_at: 1796502386,                       // 2026-12-05 20:26 UTC
    content: 'Moon — LinkedIn Is Everything Wrong With Society | Moon',
    tags: [['d', 'music'], ['client', 'woopod'], ['expiration', '1796502747'], ['r', 'https://play.woopod.com/p?f=x']],
};
const MUSIC_OLD = {
    id: '20956b47ba11e21caf50' + '0'.repeat(44),
    pubkey: PUB,
    kind: 30315,
    created_at: 1796502146,                       // 2026-12-05 20:22 UTC
    content: 'Moon — LinkedIn Is Everything Wrong With Society | Moon',
    tags: [['d', 'music'], ['client', 'woopod'], ['expiration', '1796502507']],
};
const GENERAL_EMPTY = {
    id: '53239ba34d3a8108bddb' + '0'.repeat(44),
    pubkey: PUB,
    kind: 30315,
    created_at: 1796166240,                       // 2026-12-01 23:04 UTC
    content: '',
    tags: [['d', 'general'], ['client', 'Amethyst']],
};
const DELETION = {
    id: 'b69315efd6a6' + '0'.repeat(52),
    pubkey: PUB,
    kind: 5,
    created_at: 1796166300,
    content: '',
    tags: [['e', GENERAL_EMPTY.id]],
};

const SATOSHI = 'wss://nostr.satoshi.si';
const DAMUS = 'wss://relay.damus.io';
const NOS = 'wss://nos.lol';
const YAKI = 'wss://nostr-01.yakihonne.com';

function fixtures() {
    return {
        [SATOSHI]: [MUSIC_NEW, DELETION],
        [NOS]: [MUSIC_NEW, GENERAL_EMPTY, DELETION],
        [DAMUS]: [MUSIC_OLD],
        [YAKI]: [GENERAL_EMPTY],
    };
}

test('relay addresses are normalised, deduplicated and never left as a bare host', () => {
    assert.equal(normalizeRelayUrl(' nos.lol/ '), 'wss://nos.lol');
    assert.equal(normalizeRelayUrl('ws://nos.lol'), 'wss://nos.lol');
    assert.equal(normalizeRelayUrl('ws://127.0.0.1:8299'), 'ws://127.0.0.1:8299', 'a loopback mock keeps ws://');
    assert.equal(normalizeRelayUrl('wss://nos.lol///'), 'wss://nos.lol');
    assert.equal(normalizeRelayUrl('# a comment'), '');
    assert.deepEqual(parseRelayList('nos.lol, wss://nos.lol\nwss://relay.damus.io'), ['wss://nos.lol', 'wss://relay.damus.io']);
    assert.equal(DEFAULT_RELAYS.length >= 4, true);
});

test('a public key has to be 64 hex characters before an event can be built', () => {
    assert.equal(isHexKey(PUB), true);
    assert.equal(isHexKey('npub1xyz'), false);
    assert.equal(statusAddress(PUB, 'music'), `30315:${PUB}:music`);
    assert.equal(statusAddress(PUB), `30315:${PUB}:`);
});

test('both filters travel in ONE request, so the second EOSE cannot be missed', () => {
    const request = buildRequest('sub-1', PUB);
    assert.equal(request[0], 'REQ');
    assert.equal(request[1], 'sub-1');
    assert.equal(request.length, 4, 'one message, two filters — not two messages');
    assert.deepEqual(request[2].kinds, [KIND_STATUS]);
    assert.deepEqual(request[3].kinds, [KIND_DELETE]);
    const filters = queryFilters(PUB);
    assert.deepEqual(filters.map(f => f.kinds), [[KIND_STATUS], [KIND_DELETE]]);
    assert.equal(filters.every(f => f.authors[0] === PUB), true);
    assert.equal(expirationOf(MUSIC_NEW), 1796502747);
    assert.equal(expirationOf(GENERAL_EMPTY), null);
});

test('the relay holding an older copy of an addressable event is named', () => {
    const audit = auditStatuses(fixtures(), { now: 1796502400 });     // before the music status expires
    const music = audit.groups.find(group => group.identifier === 'music');
    assert.equal(music.variants.length, 2);
    assert.equal(music.newest.id, MUSIC_NEW.id);
    assert.deepEqual(music.skewRelays, [DAMUS]);
    assert.equal(music.flags.skew, true);
    assert.equal(music.flags.expired, false);
    assert.deepEqual(music.relays.sort(), [SATOSHI, DAMUS, NOS].sort());
    const old = music.variants.find(variant => variant.id === MUSIC_OLD.id);
    assert.equal(old.superseded, true);
});

test('a status kept past its expiration tag is flagged, not hidden', () => {
    const audit = auditStatuses(fixtures(), { now: 1796502800 });     // after 20:32
    const music = audit.groups.find(group => group.identifier === 'music');
    assert.equal(music.flags.expired, true);
    assert.equal(audit.totals.expired, 1);
    assert.match(describeAudit(audit), /kept past expiry/);
});

test('an event served after a deletion is flagged, and the relays with the receipt are listed', () => {
    const audit = auditStatuses(fixtures(), { now: 1796502800 });
    const general = audit.groups.find(group => group.identifier === 'general');
    assert.equal(general.flags.deleted, true);
    assert.equal(general.variants[0].deleted, true);
    assert.deepEqual(general.deletionRelays.sort(), [SATOSHI, NOS].sort());
    // yakihonne served the event but not the deletion — that is the liar in this fixture
    assert.equal(general.relays.includes(YAKI), true);
    assert.equal(general.deletionRelays.includes(YAKI), false);
});

test('one address with one live version is clean', () => {
    const audit = auditStatuses({ [SATOSHI]: [MUSIC_NEW] }, { now: 1796502400 });
    const music = audit.groups[0];
    assert.equal(music.flags.skew, false);
    assert.equal(music.flags.versions, false);
    assert.equal(music.flags.expired, false);
    assert.equal(music.flags.deleted, false);
    assert.equal(music.flags.empty, false);
});

test('an empty status is reported as empty, not as content', () => {
    const audit = auditStatuses({ [YAKI]: [GENERAL_EMPTY] }, { now: 1796502800 });
    assert.equal(audit.groups[0].flags.empty, true);
});

test('no events at all is a sentence, not a crash', () => {
    const audit = auditStatuses({}, { now: 1796502800 });
    assert.equal(audit.totals.groups, 0);
    assert.match(describeAudit(audit), /No status found/);
});

test('a deletion carries an e per event, an a per address and the k tag', () => {
    const audit = auditStatuses(fixtures(), { now: 1796502800 });
    const music = audit.groups.find(group => group.identifier === 'music');
    const event = buildDeletionEvent({ pubkey: PUB, variants: music.variants, reason: 'stale now-playing', now: 1796502900 });
    assert.equal(event.kind, 5);
    assert.equal(event.created_at, 1796502900);
    assert.equal(event.content, 'stale now-playing');
    const ids = event.tags.filter(tag => tag[0] === 'e').map(tag => tag[1]);
    const addresses = event.tags.filter(tag => tag[0] === 'a').map(tag => tag[1]);
    assert.deepEqual(ids.sort(), [MUSIC_NEW.id, MUSIC_OLD.id].sort());
    assert.deepEqual(addresses, [`30315:${PUB}:music`]);
    assert.deepEqual(event.tags.filter(tag => tag[0] === 'k'), [['k', '30315']]);
});

test('clearing a status is a fresh empty event at the same address', () => {
    const event = buildClearEvent({ pubkey: PUB, identifier: 'music', now: 1796502900 });
    assert.equal(event.kind, KIND_STATUS);
    assert.equal(event.content, '');
    assert.deepEqual(event.tags[0], ['d', 'music']);
    assert.equal(event.created_at, 1796502900);
    assert.throws(() => buildClearEvent({ pubkey: 'npub1nope', identifier: 'music' }), /64-character hex/);
    assert.throws(() => buildDeletionEvent({ pubkey: PUB, variants: [] }), /nothing selected/);
});

test('a variant line says what is wrong with it in the reader\'s words', () => {
    const variant = { id: 'x', client: 'woopod', expired: true, deleted: false, superseded: true };
    assert.equal(variantLine(variant), 'woopod · expired · old copy');
    assert.equal(variantLine({ id: 'y', client: '' }), 'unknown client');
});

test('the audit summary names the relay that keeps an old copy', () => {
    const audit = auditStatuses(fixtures(), { now: 1796502800 });
    const summary = describeAudit(audit);
    assert.match(summary, /2 statuses across 4 relays/);
    assert.match(summary, /relay\.damus\.io/);
    assert.match(summary, /still served after a deletion/);
});

test('the stylesheet uses palette roles, never a literal colour', () => {
    const css = readFileSync(new URL('../statusAudit.css', import.meta.url), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '');          // comments talk about colours; declarations must not
    assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, 'a hex literal cannot follow the white theme');
    assert.doesNotMatch(css, /\brgba?\(/i, 'use a palette role');
});

test('the view never parses markup from a relay and never says Tor', () => {
    const view = readFileSync(new URL('../statusAudit.js', import.meta.url), 'utf8')
        .replace(/^\s*\/\/.*$/gm, '');                // a comment may name the danger; the code may not do it
    assert.doesNotMatch(view, /\.innerHTML\s*=/, 'event content is untrusted text: use textContent');
    assert.doesNotMatch(view, /insertAdjacentHTML|outerHTML\s*=/, 'no markup from a relay, by any door');
    assert.doesNotMatch(view, /\.textContent\s*=\s*[^;]*<[a-z]/, 'text only');
    assert.doesNotMatch(view, /\bTor\b/, 'the plumbing is not the reader\'s business');
});
