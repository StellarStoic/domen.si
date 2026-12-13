// STRING-M: is the string an LLM just handed back the string we started with?
//
// Everything here is pure and network-free — the view owns the DOM, this owns the judgement. The case
// that motivated it: a model returns text that looks identical on screen and is not identical, because
// a no-break space, a curly apostrophe, a zero-width space or a CRLF arrived instead of what was sent.

/** Characters that look like nothing, or like something else, and change a comparison. */
export const INVISIBLE = new Map([
    [0x0000, 'null'], [0x0009, 'tab'], [0x000a, 'line feed'], [0x000d, 'carriage return'],
    [0x00a0, 'no-break space'], [0x00ad, 'soft hyphen'], [0x2002, 'en space'], [0x2003, 'em space'],
    [0x2007, 'figure space'], [0x200b, 'zero-width space'], [0x200c, 'zero-width non-joiner'],
    [0x200d, 'zero-width joiner'], [0x2028, 'line separator'], [0x2029, 'paragraph separator'],
    [0x2060, 'word joiner'], [0x3000, 'ideographic space'], [0xfeff, 'byte-order mark'],
]);

/** A typographic pass: what a model "helpfully" rewrites when it retypes text. */
const TYPOGRAPHIC = new Map([
    ['\u2018', "'"], ['\u2019', "'"], ['\u201a', "'"], ['\u201b', "'"], ['\u2032', "'"],
    ['\u201c', '"'], ['\u201d', '"'], ['\u201e', '"'], ['\u201f', '"'], ['\u2033', '"'],
    ['\u2013', '-'], ['\u2014', '-'], ['\u2212', '-'], ['\u2010', '-'], ['\u2011', '-'],
    ['\u2026', '...'], ['\u00a0', ' '],
]);

export const DEFAULT_OPTIONS = Object.freeze({
    trim: false, collapse: false, ignoreCase: false, stripInvisible: false, typographic: false, unicode: 'none',
});

export const MAX_INPUT = 20000;

const toCodePoints = value => Array.from(String(value ?? ''));

/** Every character in `text` that is worth seeing but does not look like anything. */
export function scanInvisible(text) {
    const found = [];
    let index = 0;
    for (const char of toCodePoints(text)) {
        const code = char.codePointAt(0);
        const name = INVISIBLE.get(code);
        if (name) found.push({ index, code, name, char, hex: code.toString(16).toUpperCase().padStart(4, '0') });
        index += 1;
    }
    return found;
}

/** Three different answers to "how long is it", which is where "identical" arguments usually start. */
export function lengths(text) {
    const value = String(text ?? '');
    return {
        chars: value.length,
        codePoints: toCodePoints(value).length,
        bytes: new TextEncoder().encode(value).length,
    };
}

// Deleting a no-break space would glue two words together and call the result a match, so the
// whitespace-like invisibles become an ordinary space and only the truly zero-width ones disappear.
const SPACE_LIKE = new Set([0x0009, 0x00a0, 0x2002, 0x2003, 0x2007, 0x2028, 0x2029, 0x3000, 0xfeff]);
function stripInvisibles(text) {
    let out = '';
    for (const char of toCodePoints(text)) {
        const code = char.codePointAt(0);
        if (code === 0x000d) { out += '\n'; continue; }        // CRLF and CR are one line ending
        if (SPACE_LIKE.has(code)) { out += ' '; continue; }
        if (INVISIBLE.has(code)) continue;                       // zero-width: gone without a trace
        out += char;
    }
    return out;
}

function straighten(text) {
    let out = '';
    for (const char of toCodePoints(text)) out += TYPOGRAPHIC.get(char) ?? char;
    return out;
}

/** The text as the comparison should see it. */
export function normalize(text, options = {}) {
    const given = { ...DEFAULT_OPTIONS, ...(options || {}) };
    let out = String(text ?? '');
    if (given.stripInvisible) out = stripInvisibles(out);
    if (given.typographic) out = straighten(out);
    if (given.unicode === 'nfc') out = out.normalize('NFC');
    if (given.unicode === 'nfd') out = out.normalize('NFD');
    if (given.ignoreCase) out = out.toLowerCase();
    if (given.collapse) out = out.replace(/\s+/g, ' ');
    if (given.trim) out = out.trim();
    return out;
}

/** Which normalisations actually changed something — a verdict should name its own reason. */
export function changedBy(original, options = {}) {
    const source = String(original ?? '');
    const reasons = [];
    const steps = [
        ['stripInvisible', { ...DEFAULT_OPTIONS, stripInvisible: true }],
        ['typographic', { ...DEFAULT_OPTIONS, typographic: true }],
        ['unicode:' + (options.unicode || 'none'), { ...DEFAULT_OPTIONS, unicode: options.unicode || 'none' }],
        ['ignoreCase', { ...DEFAULT_OPTIONS, ignoreCase: true }],
        ['collapse', { ...DEFAULT_OPTIONS, collapse: true }],
        ['trim', { ...DEFAULT_OPTIONS, trim: true }],
    ];
    for (const [name, step] of steps) {
        if (name === 'unicode:none') continue;
        if (normalize(source, step) !== source) reasons.push(name);
    }
    return reasons;
}

/** The first place two strings part, counted in code points so an emoji does not shift the index. */
export function firstDifference(a, b) {
    const left = toCodePoints(a), right = toCodePoints(b);
    const limit = Math.min(left.length, right.length);
    for (let i = 0; i < limit; i += 1) {
        if (left[i] !== right[i]) {
            return {
                index: i,
                original: { char: left[i], code: left[i].codePointAt(0), name: INVISIBLE.get(left[i].codePointAt(0)) || '' },
                candidate: { char: right[i], code: right[i].codePointAt(0), name: INVISIBLE.get(right[i].codePointAt(0)) || '' },
            };
        }
    }
    if (left.length === right.length) return null;
    const longer = left.length > right.length ? left : right;
    const at = limit;
    return {
        index: at,
        missing: left.length > right.length ? 'candidate' : 'original',
        original: { char: left[at] ?? '', code: left[at] ? left[at].codePointAt(0) : null, name: '' },
        candidate: { char: right[at] ?? '', code: right[at] ? right[at].codePointAt(0) : null, name: '' },
    };
}

/** Levenshtein distance over code points, two rows so a phone can do it. */
export function distance(a, b) {
    const left = toCodePoints(a), right = toCodePoints(b);
    if (!left.length) return right.length;
    if (!right.length) return left.length;
    let previous = Array.from({ length: right.length + 1 }, (_, i) => i);
    for (let i = 1; i <= left.length; i += 1) {
        const current = [i];
        for (let j = 1; j <= right.length; j += 1) {
            current[j] = Math.min(
                previous[j] + 1,
                current[j - 1] + 1,
                previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1),
            );
        }
        previous = current;
    }
    return previous[right.length];
}

/** 0 = nothing in common, 1 = identical. Distance over the longer string, so it never exceeds 1. */
export function similarity(a, b) {
    const left = toCodePoints(a), right = toCodePoints(b);
    const longest = Math.max(left.length, right.length);
    if (!longest) return { distance: 0, ratio: 1 };
    const d = distance(a, b);
    return { distance: d, ratio: Math.max(0, 1 - d / longest) };
}

/**
 * The whole judgement.
 *
 * `identical` is the byte-for-byte answer; `match` is the answer under the chosen normalisations. Both
 * are reported because "it matched" and "it was the same string" are different claims.
 */
export function analyze(original, candidate, options = {}) {
    const a = String(original ?? ''), b = String(candidate ?? '');
    const tooLong = a.length > MAX_INPUT || b.length > MAX_INPUT;
    const shipped = normalize(a, options);
    const returned = normalize(b, options);
    const identical = a === b;
    const match = shipped === returned;
    return {
        identical,
        match,
        tooLong,
        original: a,
        candidate: b,
        normalizedOriginal: shipped,
        normalizedCandidate: returned,
        changed: changedBy(a, options),
        difference: identical ? null : firstDifference(shipped, returned),
        lengths: { original: lengths(a), candidate: lengths(b) },
        invisibles: { original: scanInvisible(a), candidate: scanInvisible(b) },
        // Quadratic in the length of the pair: a phone should not spend seconds on it, and an answer
        // nobody waited for is not an answer. The verdicts above do not need it.
        similarity: tooLong ? { distance: null, ratio: null } : similarity(shipped, returned),
        verdict: identical ? 'identical' : match ? 'normalised' : 'different',
    };
}
