// STRING-M's rules, without a browser. The point of the tool is that "it looks the same" is not an
// answer, so the tests here are mostly about the cases where the eye is wrong.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
    DEFAULT_OPTIONS, analyze, changedBy, distance, firstDifference, lengths, normalize, scanInvisible, similarity,
} from '../stringMatchModel.mjs';

const check = (original, candidate, options = {}) => analyze(original, candidate, { ...DEFAULT_OPTIONS, ...options });

test('an identical string is identical, and says nothing else', () => {
    const r = check('The quick brown fox', 'The quick brown fox');
    assert.equal(r.verdict, 'identical');
    assert.equal(r.identical, true);
    assert.equal(r.match, true);
    assert.equal(r.difference, null);
    assert.equal(r.similarity.ratio, 1);
});

test('a no-break space is not a space: it matches only when invisibles are stripped', () => {
    const r = check('one two', 'one\u00a0two');
    assert.equal(r.identical, false);
    assert.equal(r.match, false, 'without normalisation this is a different string');
    assert.equal(r.difference.index, 3);
    assert.equal(r.difference.candidate.code, 0xa0);
    assert.equal(r.difference.candidate.name, 'no-break space');
    const relaxed = check('one two', 'one\u00a0two', { stripInvisible: true, collapse: true });
    assert.equal(relaxed.match, true);
    assert.equal(relaxed.identical, false, 'matching after normalisation is still not identity');
});

test('a curly apostrophe and a straight one are a normalisation decision, not a match', () => {
    const original = "It's a test";
    const candidate = 'It\u2019s a test';
    assert.equal(check(original, candidate).match, false);
    const fixed = check(original, candidate, { typographic: true });
    assert.equal(fixed.match, true);
    assert.equal(fixed.difference, null);
});

test('zero-width spaces are reported with their positions', () => {
    const found = scanInvisible('a\u200bb\u200bc');
    assert.equal(found.length, 2);
    assert.deepEqual(found.map(f => f.index), [1, 3]);
    assert.equal(found[0].name, 'zero-width space');
    assert.equal(found[0].hex, '200B');
});

test('three lengths can disagree: bytes, UTF-16 units and code points', () => {
    assert.deepEqual(lengths('abc'), { chars: 3, codePoints: 3, bytes: 3 });
    assert.deepEqual(lengths('č'), { chars: 1, codePoints: 1, bytes: 2 }, 'a Slovenian letter is two bytes');
    assert.deepEqual(lengths('👍'), { chars: 2, codePoints: 1, bytes: 4 }, 'an emoji is one code point, two units');
});

test('the first difference is counted in code points, so an emoji does not shift the index', () => {
    const r = check('👍a', '👍b');
    assert.equal(r.difference.index, 1);
    assert.equal(r.difference.original.char, 'a');
    assert.equal(r.difference.candidate.char, 'b');
});

test('a prefix means one side ran out, and the report says which', () => {
    const r = check('hello world', 'hello');
    assert.equal(r.difference.missing, 'candidate');
    assert.equal(r.difference.index, 5);
    assert.equal(r.difference.original.char, ' ');
    const opposite = check('hello', 'hello world');
    assert.equal(opposite.difference.missing, 'original');
});

test('case, whitespace and trim are separate switches and each names itself', () => {
    assert.equal(check('Hello', 'hello').match, false);
    assert.equal(check('Hello', 'hello', { ignoreCase: true }).match, true);
    assert.equal(check('a  b', 'a b').match, false);
    assert.equal(check('a  b', 'a b', { collapse: true }).match, true);
    assert.equal(check('x ', 'x').match, false);
    assert.equal(check('x ', 'x', { trim: true }).match, true);
    // A no-break space trips two of them at once: it is an invisible character and one of the
    // typographic substitutions, so the report names both rather than picking one.
    assert.deepEqual(changedBy('  A\u00a0b ', { ignoreCase: true, collapse: true, trim: true }).sort(),
        ['collapse', 'ignoreCase', 'stripInvisible', 'trim', 'typographic']);
});

test('unicode normalisation distinguishes precomposed from decomposed', () => {
    const composed = '\u00e9', decomposed = 'e\u0301';
    assert.equal(composed === decomposed, false);
    assert.equal(check(composed, decomposed).match, false);
    assert.equal(check(composed, decomposed, { unicode: 'nfc' }).match, true);
    assert.equal(normalize(composed, { unicode: 'nfd' }).length, 2);
});

test('similarity is a fraction of the longer string and never exceeds one', () => {
    assert.deepEqual(similarity('kitten', 'sitting'), { distance: 3, ratio: 1 - 3 / 7 });
    assert.equal(similarity('', '').ratio, 1);
    assert.equal(similarity('abc', '').ratio, 0);
    const r = check('the cat sat', 'the cat sat down');
    assert.equal(r.match, false);
    assert.equal(r.similarity.ratio, 1 - 5 / 16, 'five added characters over a sixteen-character longer string');
    assert.equal(r.similarity.distance, 5, 'five characters were added');
});

test('an over-long pair is flagged rather than silently compared forever', () => {
    const r = check('x'.repeat(20001), 'x'.repeat(20001));
    assert.equal(r.tooLong, true);
    assert.equal(r.identical, true, 'the verdict is still honest for the pair');
});

test('distance is symmetric and zero for equal strings', () => {
    assert.equal(distance('flaw', 'lawn'), distance('lawn', 'flaw'));
    assert.equal(distance('same', 'same'), 0);
    assert.equal(firstDifference('same', 'same'), null);
});
