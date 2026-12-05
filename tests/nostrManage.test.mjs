// Tests for the lists the RELAY HONESTY view manages beside the statuses: the NIP-65 relay list, the NIP-51
// mute list, a status with an expiry, and a deletion of anything. The rules that matter here are the ones
// that lose data when broken — a rebuilt mute list that drops its hashtags, a relay list whose read/write
// markers are wrong, a deletion that names an address it cannot delete.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    KIND_RELAY_LIST, KIND_MUTE_LIST, replaceableAddress, parseRelayList, buildRelayListEvent, parseMuteList,
    buildMuteListEvent, withoutMutePubkey, buildStatusEvent, buildDeletionFor, auditReplaceable,
    describeReplaceable,
} from '../nostrManageModel.mjs';

const PUB = '000000005e9dda01479c76c5f4fccbaebe4e7856e02f8e85adba05ad62ad6927';
const OTHER = 'a'.repeat(64);
const THIRD = 'b'.repeat(64);

const RELAY_EVENT = {
    id: 'r1'.repeat(32),
    pubkey: PUB,
    kind: KIND_RELAY_LIST,
    created_at: 1796500000,
    content: '',
    tags: [['r', 'wss://nostr.satoshi.si'], ['r', 'wss://nos.lol', 'read'], ['r', 'wss://relay.damus.io', 'write'], ['r', 'wss://nos.lol']],
};

const MUTE_EVENT = {
    id: 'm1'.repeat(32),
    pubkey: PUB,
    kind: KIND_MUTE_LIST,
    created_at: 1796500000,
    content: '',
    tags: [['p', OTHER], ['p', THIRD], ['t', 'spam'], ['word', 'airdrop'], ['e', 'e'.repeat(64)], ['a', `30315:${PUB}:music`], ['r', 'wss://nos.lol']],
};

test('a relay list is read with its markers, and no marker means read and write', () => {
    const parsed = parseRelayList(RELAY_EVENT);
    assert.equal(parsed.entries.length, 3, 'the duplicate url is dropped');
    const satoshi = parsed.entries.find(entry => entry.url === 'wss://nostr.satoshi.si');
    assert.deepEqual([satoshi.read, satoshi.write, satoshi.marked], [true, true, false]);
    const nos = parsed.entries.find(entry => entry.url === 'wss://nos.lol');
    assert.deepEqual([nos.read, nos.write, nos.marked], [true, false, true]);
    const damus = parsed.entries.find(entry => entry.url === 'wss://relay.damus.io');
    assert.deepEqual([damus.read, damus.write, damus.marked], [false, true, true]);
});

test('an unmarked relay is written back without a marker, and a relay with neither direction is dropped', () => {
    const event = buildRelayListEvent({
        pubkey: PUB,
        entries: [
            { url: 'wss://nostr.satoshi.si', read: true, write: true },
            { url: 'wss://nos.lol', read: true, write: false },
            { url: 'wss://relay.damus.io', read: false, write: true },
            { url: 'wss://typo.example', read: false, write: false },
        ],
        now: 1796500100,
    });
    assert.equal(event.kind, KIND_RELAY_LIST);
    assert.deepEqual(event.tags, [
        ['r', 'wss://nostr.satoshi.si'],
        ['r', 'wss://nos.lol', 'read'],
        ['r', 'wss://relay.damus.io', 'write'],
    ]);
    assert.equal(event.content, '');
});

test('a rebuild of the relay list keeps any tag this tool does not understand', () => {
    const event = buildRelayListEvent({
        pubkey: PUB, entries: [{ url: 'wss://nostr.satoshi.si', read: true, write: true }],
        keepUnknown: [['alt', 'my relays']], now: 1796500100,
    });
    assert.deepEqual(event.tags.at(-1), ['alt', 'my relays']);
});

test('a mute list is read by category, and nothing is invented', () => {
    const mute = parseMuteList(MUTE_EVENT);
    assert.deepEqual(mute.pubkeys, [OTHER, THIRD]);
    assert.deepEqual(mute.hashtags, ['spam']);
    assert.deepEqual(mute.words, ['airdrop']);
    assert.deepEqual(mute.events, ['e'.repeat(64)]);
    assert.deepEqual(mute.threads, [`30315:${PUB}:music`]);
    assert.deepEqual(mute.relays, ['wss://nos.lol']);
});

test('every mute category survives a rebuild — dropping one unmutes something', () => {
    const mute = parseMuteList(MUTE_EVENT);
    const rebuilt = buildMuteListEvent({ pubkey: PUB, mute, now: 1796500200 });
    assert.equal(rebuilt.kind, KIND_MUTE_LIST);
    const again = parseMuteList(rebuilt);
    assert.deepEqual(again.pubkeys, mute.pubkeys);
    assert.deepEqual(again.hashtags, mute.hashtags);
    assert.deepEqual(again.words, mute.words);
    assert.deepEqual(again.events, mute.events);
    assert.deepEqual(again.threads, mute.threads);
    assert.deepEqual(again.relays, mute.relays);
});

test('unmuting one key touches only that key', () => {
    const mute = parseMuteList(MUTE_EVENT);
    const after = withoutMutePubkey(mute, OTHER.toUpperCase());
    assert.deepEqual(after.pubkeys, [THIRD]);
    assert.deepEqual(after.hashtags, mute.hashtags);
    assert.deepEqual(after.words, mute.words);
});

test('a written status carries its slot and optionally an expiry', () => {
    const plain = buildStatusEvent({ pubkey: PUB, identifier: 'general', content: 'hello', now: 1796500300 });
    assert.equal(plain.kind, 30315);
    assert.deepEqual(plain.tags, [['d', 'general'], ['client', 'domen.si']]);
    assert.equal(plain.content, 'hello');

    const expiring = buildStatusEvent({ pubkey: PUB, identifier: 'music', content: 'now playing', expirationMinutes: 6, now: 1796500300 });
    assert.deepEqual(expiring.tags[2], ['expiration', String(1796500300 + 360)]);
    assert.throws(() => buildStatusEvent({ pubkey: 'npub1nope', content: 'x' }), /64-character hex/);
});

test('a deletion names ids, addresses and the kinds it is deleting', () => {
    const event = buildDeletionFor({
        pubkey: PUB,
        ids: ['c'.repeat(64), 'c'.repeat(64), 'not-an-id'],
        addresses: [`30315:${PUB}:music`, 'bad'],
        reason: 'gone',
        now: 1796500400,
    });
    assert.equal(event.kind, 5);
    assert.equal(event.content, 'gone');
    const e = event.tags.filter(tag => tag[0] === 'e').map(tag => tag[1]);
    const a = event.tags.filter(tag => tag[0] === 'a').map(tag => tag[1]);
    const k = event.tags.filter(tag => tag[0] === 'k').map(tag => tag[1]);
    assert.deepEqual(e, ['c'.repeat(64)], 'the duplicate and the invalid id are dropped');
    assert.deepEqual(a, [`30315:${PUB}:music`]);
    assert.deepEqual(k, ['30315'], 'the kind comes out of the address');
});

test('a deletion with nothing valid in it is refused, not published empty', () => {
    assert.throws(() => buildDeletionFor({ pubkey: PUB, ids: ['nope'], addresses: ['also-nope'] }), /nothing valid to delete/);
});

test('which relay serves which version of a replaceable list is named', () => {
    const older = { ...RELAY_EVENT, id: 'old'.repeat(21) + 'o', created_at: 1796400000, tags: [['r', 'wss://nostr.satoshi.si']] };
    const audit = auditReplaceable({
        'wss://nostr.satoshi.si': [RELAY_EVENT],
        'wss://nos.lol': [older],
    }, KIND_RELAY_LIST, { now: 1796500500, pubkey: PUB });
    assert.equal(audit.variants.length, 2);
    assert.equal(audit.newest.id, RELAY_EVENT.id);
    assert.deepEqual(audit.skewRelays, ['wss://nos.lol']);
    assert.equal(audit.address, replaceableAddress(PUB, KIND_RELAY_LIST));
    assert.match(describeReplaceable(audit, 'Relay list'), /old copy on nos\.lol/);
});

test('an empty relay list is reported as not published, not as clean', () => {
    const audit = auditReplaceable({ 'wss://nos.lol': [] }, KIND_RELAY_LIST, { now: 1796500500, pubkey: PUB });
    assert.equal(audit.flags.missing, true);
    assert.match(describeReplaceable(audit, 'Relay list'), /No Relay list found/);
});

test('a replaceable list that was deleted and is still served is flagged', () => {
    const deletion = { id: 'd'.repeat(64), pubkey: PUB, kind: 5, created_at: 1796500001, content: '', tags: [['a', replaceableAddress(PUB, KIND_RELAY_LIST)]] };
    const audit = auditReplaceable({ 'wss://nos.lol': [RELAY_EVENT, deletion] }, KIND_RELAY_LIST, { now: 1796500600, pubkey: PUB });
    assert.equal(audit.flags.deleted, true);
});

test('the view offers the five tabs and no markup door for relay data', async () => {
    const { readFileSync } = await import('node:fs');
    const view = readFileSync(new URL('../statusAudit.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    for (const tab of ['STATUS', 'WRITE STATUS', 'RELAY LIST', 'MUTE LIST', 'DELETE']) {
        assert.match(view, new RegExp(`'${tab}'`), `${tab} is offered`);
    }
    assert.doesNotMatch(view, /\.innerHTML\s*=/, 'relay content is text');
    assert.doesNotMatch(view, /insertAdjacentHTML|outerHTML\s*=/, 'no markup door');
    assert.doesNotMatch(view, /\bTor\b/, 'the plumbing stays out of the reader\'s way');
    // the signer path the reader asked for: the extension is preferred and its own key is offered
    assert.match(view, /nostr\?\.getPublicKey|nostr\.getPublicKey/, 'the key can come from the signer');
    assert.match(view, /signEvent/, 'signing goes through the signer');
});
