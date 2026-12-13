// PSWD SAFE's rules, without a browser. The digest uses Node's own WebCrypto, the same API the page
// uses, so a passing test here is the same computation the reader's tab performs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    PREFIX_LENGTH, attributionNote, describeHash, failureAdvice, formatCount, hashFor, isHash, lookup,
    normaliseHash, parseRange, rangeUrl, sha1Hex, splitHash, verdict, whatLeaves,
} from '../pswdSafeModel.mjs';

const view = readFileSync(new URL('../pswdSafe.js', import.meta.url), 'utf8');

// A real response fragment from api.pwnedpasswords.com/range/5BAA6, captured with the tool built.
const RANGE = [
    '003CD215739D7C1B2218670D26F81408237:2',
    '003D68EB55068C33ACE09247EE4C639306B:29',
    '1E4C9B93F3F0682250B6CF8331B7EE68FD8:52373976',
    'F1D2D2F924E986AC86FDF7B36C94BCDF32BEEC15:0',   // an Add-Padding line: not a breach
].join('\r\n');

test('SHA-1 matches the published test vectors', async () => {
    assert.equal(await sha1Hex(''), 'DA39A3EE5E6B4B0D3255BFEF95601890AFD80709');
    assert.equal(await sha1Hex('abc'), 'A9993E364706816ABA3E25717850C26C9CD0D89D');
    // the vector HIBP's own documentation uses
    assert.equal(await sha1Hex('password'), '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
});

test('the hash splits the way the range API needs it', async () => {
    const { prefix, suffix } = splitHash(await sha1Hex('password'));
    assert.equal(prefix, '5BAA6');
    assert.equal(prefix.length, PREFIX_LENGTH, 'exactly five characters are allowed to leave');
    assert.equal(suffix, '1E4C9B93F3F0682250B6CF8331B7EE68FD8');
    assert.equal(suffix.length, 35);
});

test('a random string still yields a five-character prefix and a 35-character suffix', async () => {
    for (const value of ['', 'a', 'č š ž', '👍🏽', 'x'.repeat(200)]) {
        const { prefix, suffix } = splitHash(await sha1Hex(value));
        assert.equal(prefix.length, 5);
        assert.equal(suffix.length, 35);
        assert.match(prefix + suffix, /^[0-9A-F]{40}$/);
    }
});

test('only SHA-1 hex is accepted', () => {
    assert.throws(() => splitHash('nope'));
    assert.throws(() => splitHash('5BAA6'));
    assert.equal(splitHash('5baa61e4c9b93f3f0682250b6cf8331b7ee68fd8').prefix, '5BAA6', 'case is normalised');
});

test('the range response is parsed, and padding is not mistaken for a breach', () => {
    const hits = parseRange(RANGE);
    assert.equal(hits.size, 3, 'the :0 padding line is dropped');
    assert.equal(hits.get('1E4C9B93F3F0682250B6CF8331B7EE68FD8'), 52373976);
    assert.equal(hits.has('F1D2D2F924E986AC86FDF7B36C94BCDF32BEEC15'), false);
    assert.equal(parseRange('').size, 0);
    assert.equal(parseRange('garbage\n\n:4\n123:4').size, 0, 'lines that are not a hash:count are ignored');
});

test('the lookup is local and case-insensitive', () => {
    const hits = parseRange(RANGE);
    assert.deepEqual(lookup(hits, '1e4c9b93f3f0682250b6cf8331b7ee68fd8'), { found: true, count: 52373976 });
    assert.deepEqual(lookup(hits, '003CD215739D7C1B2218670D26F81408237'), { found: true, count: 2 });
    assert.deepEqual(lookup(hits, '0000000000000000000000000000000000A'), { found: false, count: 0 });
    assert.deepEqual(lookup(new Map(), 'ABC'), { found: false, count: 0 });
});

test('"not found" is never reported as safe', () => {
    assert.deepEqual(verdict(null), { level: 'unknown', label: 'Not checked yet' });
    assert.equal(verdict({ found: false, count: 0 }).level, 'fresh');
    assert.match(verdict({ found: false, count: 0 }).label, /Not found in a known breach/);
    assert.equal(verdict({ found: true, count: 3 }).level, 'seen');
    assert.equal(verdict({ found: true, count: 52373976 }).level, 'common');
});

test('counts are formatted for reading and the prefix is named honestly', () => {
    assert.equal(formatCount(52373976), '52,373,976');
    assert.equal(formatCount(0), '0');
    assert.equal(whatLeaves('5BAA6'), 'Sent: 5BAA6', 'one short label, no paragraph');
});

test('the range address can be reopened by the reader', () => {
    assert.equal(rangeUrl('5baa6'), 'https://api.pwnedpasswords.com/range/5BAA6');
    assert.throws(() => rangeUrl('5BAA'), /exactly five hex characters/);
    assert.throws(() => rangeUrl(''), /exactly five hex characters/);
    assert.throws(() => rangeUrl('ZZZZZ'), /exactly five hex characters/);
});

test('a failed lookup is never dressed up as a result', () => {
    const blocked = failureAdvice({ online: true });
    assert.match(blocked, /nothing was checked/i);
    assert.match(blocked, /NoScript/);
    assert.doesNotMatch(blocked, /\bsafe\b|\bsecure\b|\bstrong\b/i);
    const offline = failureAdvice({ online: false });
    assert.match(offline, /offline/i);
    assert.match(offline, /nothing was checked/i);
    assert.doesNotMatch(offline, /NoScript/);
    assert.notEqual(blocked, offline);
    assert.ok(blocked.length < 90 && offline.length < 60, 'a refusal is a line, not an essay');
});

test('a hash the reader already has is accepted as-is, and anything else is refused', async () => {
    const known = await sha1Hex('password');
    assert.equal(normaliseHash(known.toLowerCase()), known);
    assert.equal(normaliseHash('  ' + known + '  '), known);
    for (const bad of ['', known.slice(0, 39), known + 'A', 'Z'.repeat(40), 'not a hash', null]) {
        assert.equal(normaliseHash(bad), null);
    }
});

test('one field does both jobs: a string is hashed, a pasted hash is used as it is', async () => {
    const known = await sha1Hex('password');
    const typed = await hashFor('password');
    assert.deepEqual(typed, { hash: known, fromHash: false });
    const pasted = await hashFor(known.toLowerCase());
    assert.deepEqual(pasted, { hash: known, fromHash: true });
    assert.equal(isHash(known), true);
    assert.equal(isHash('password'), false);
    assert.equal(isHash('5BAA6'), false);
});

test('the dig-deeper view splits a hash the same way the lookup does', async () => {
    const known = await sha1Hex('password');
    const details = describeHash(known);
    assert.equal(details.hash, known);
    assert.equal(details.prefix, '5BAA6');
    assert.equal(details.suffix, '1E4C9B93F3F0682250B6CF8331B7EE68FD8');
    assert.equal(details.prefix.length + details.suffix.length, 40);
    assert.throws(() => describeHash('nope'), /forty hex characters/);
});

test('the count is never mistaken for the breach it came from', () => {
    const note = attributionNote();
    assert.match(note, /never the breach/i);
    assert.ok(note.length < 70, 'one line, not a lecture');
    assert.doesNotMatch(note, /LinkedIn|Adobe|Collection #1/);   // no invented attribution
});

test('the hash is on show under DIG DEEPER, with the two ways to take it', () => {
    assert.match(view, /pswdsafe__deeper/, 'the disclosure exists');
    assert.match(view, /class="pswdsafe__hash" id="pswdsafe-hash"/, 'the whole hash has its own node');
    assert.match(view, /class="pswdsafe__copy"/);
    assert.match(view, /class="pswdsafe__usehash"/);
    assert.match(view, /hashFor\(/, 'the hash is computed as the reader types');
    assert.match(view, /field\.addEventListener\('input', scheduleHash\)/, 'and updates live');
    assert.match(view, /rel="noopener noreferrer"/, 'an outbound link must not hand over the opener');
});

test('the view keeps no paragraph of explainer copy', () => {
    const body = view.slice(view.indexOf('section.innerHTML'), view.indexOf('return section'));
    const sentences = (body.match(/[.!?](\s|<)/g) || []).length;
    assert.ok(sentences <= 4, `explainer copy crept back in: ${sentences} sentences in the shell`);
    assert.doesNotMatch(body, /k-anonymity|Troy Hunt|password managers check against/i);
});
