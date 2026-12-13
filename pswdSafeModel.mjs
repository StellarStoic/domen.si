// PSWD SAFE — has this string ever appeared in a breach?
//
// The check is Have I Been Pwned's Pwned Passwords range API (k-anonymity): the string is hashed in
// this tab, and only the FIRST FIVE characters of the SHA-1 leave the page. The service answers with
// every suffix under that prefix — around two thousand of them — and the match is decided locally.
// HIBP keeps the corpus, so nothing here can tell you a password is safe, only that it has not been
// seen in the breaches HIBP holds.

export const RANGE_BASE = 'https://api.pwnedpasswords.com/range/';
export const PREFIX_LENGTH = 5;

/** Bytes to upper-case hex, which is the shape the range API speaks. */
export function toHex(buffer) {
    return Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/**
 * SHA-1 of the text, hex and upper-case.
 *
 * SHA-1 is not a security choice here — it is the protocol HIBP publishes — and the digest never
 * leaves the browser in full: only its five-character prefix is ever requested.
 */
export async function sha1Hex(text, subtle = globalThis.crypto?.subtle) {
    if (!subtle) throw new Error('This browser cannot hash locally, so nothing was sent.');
    const bytes = new TextEncoder().encode(String(text));
    return toHex(await subtle.digest('SHA-1', bytes));
}

/** "5BAA61E4…" → { prefix: "5BAA6", suffix: "1E4C9B93…" }. */
export function splitHash(hash) {
    const value = String(hash || '').toUpperCase();
    if (!/^[0-9A-F]{40}$/.test(value)) throw new Error('That is not a SHA-1 hash.');
    return { prefix: value.slice(0, PREFIX_LENGTH), suffix: value.slice(PREFIX_LENGTH) };
}

/**
 * The range response: one `SUFFIX:COUNT` per line.
 *
 * With `Add-Padding` the service also returns entries with a count of zero purely to make responses a
 * similar size; those are not breaches and must never be reported as one.
 */
export function parseRange(body) {
    const hits = new Map();
    for (const line of String(body || '').split(/\r?\n/)) {
        const match = /^([0-9A-F]{35}):(\d+)$/.exec(line.trim().toUpperCase());
        if (!match) continue;
        const count = Number(match[2]);
        if (count > 0) hits.set(match[1], count);
    }
    return hits;
}

/** The local half of the k-anonymity exchange: is our suffix in the answer? */
export function lookup(hits, suffix) {
    const wanted = String(suffix || '').toUpperCase();
    const count = hits instanceof Map ? hits.get(wanted) : undefined;
    return { found: Number.isFinite(count), count: Number.isFinite(count) ? count : 0 };
}

export function formatCount(count) {
    return Number(count || 0).toLocaleString('en-US');
}

/**
 * Three answers, and the words matter: "not found" is not "safe".
 *
 * `fresh`    — not in the corpus; the honest claim is "not seen in a known breach".
 * `seen`     — appeared a few times: treat it as burned.
 * `common`   — thousands of appearances: it is in every cracking list.
 */
export function verdict(result) {
    if (!result || typeof result.found !== 'boolean') return { level: 'unknown', label: 'Not checked yet' };
    if (!result.found) return { level: 'fresh', label: 'Not found in a known breach' };
    const count = Number(result.count) || 0;
    if (count >= 1000) return { level: 'common', label: 'Common — in every cracking list' };
    return { level: 'seen', label: 'Found in a breach' };
}

/** What the request actually reveals, in the words the panel shows the reader. */
export function whatLeaves(prefix) {
    return `Only the first five characters of the SHA-1 leave this page: ${prefix || '—'}. The service answers with every hash under it, and the comparison happens here.`;
}

/** The headers the request carries. Padding makes two different lookups look alike on the wire. */
export function requestHeaders() {
    return { 'Add-Padding': 'true' };
}

/**
 * Accept a hash the reader already has instead of a string.
 *
 * There is no endpoint that takes a whole hash: `/pwnedpassword/<40 hex>` answers 400 ("the hash prefix was
 * not in a valid format"), which leaves the range API as the only way in — so a full hash is checked the
 * same way a string is, by sending five of its characters and comparing the rest here.
 */
export function normaliseHash(value) {
    const trimmed = String(value || '').trim().toUpperCase();
    return /^[0-9A-F]{40}$/.test(trimmed) ? trimmed : null;
}

/** The three facts about a hash that the reader is entitled to see. */
export function describeHash(hash) {
    const upper = normaliseHash(hash);
    if (!upper) throw new Error('A SHA-1 hash is forty hex characters.');
    return { hash: upper, prefix: upper.slice(0, PREFIX_LENGTH), suffix: upper.slice(PREFIX_LENGTH) };
}

/**
 * Why a count is all this can ever report.
 *
 * Attribution for a password does not exist in the free dataset: the range response is `suffix:count` and
 * nothing else. Per-breach naming exists for email addresses through the breached-account API, which needs a
 * paid key — a key cannot sit in a page that anyone can read.
 */
export function attributionNote() {
    return 'Have I Been Pwned reports how many times a password appears in its corpus, never which breach it came from — the range response carries a count and nothing else, and the dataset holds no per-breach attribution for passwords at all. Naming the breach exists only for email addresses, through the breach API, which needs a paid key that cannot live in a public page. Any tool that names a breach for a password is either guessing or using a paid private dataset.';
}

/** The exact address the page asks for, so a reader can open it themselves when something blocks it. */
export function rangeUrl(prefix) {
    const value = String(prefix || '').toUpperCase();
    if (!/^[0-9A-F]{5}$/.test(value)) throw new Error('A range lookup needs exactly five hex characters.');
    return RANGE_BASE + value;
}

/**
 * What to say when the request never completed.
 *
 * `ERR_BLOCKED_BY_CLIENT` is a content blocker in the reader's own browser — the single most common
 * reason this lookup fails, because a request to a security API looks like any other third-party call to
 * a blocklist. Offline is the other reason, and the two must not be confused in the wording: one is
 * fixed by allowing the site, the other by reconnecting.
 */
export function failureAdvice({ online = true } = {}) {
    if (!online) {
        return 'You appear to be offline, so nothing was looked up and nothing was concluded. The hash was never sent.';
    }
    return 'The request was blocked before it left the browser — that is a content blocker (uBlock Origin, NoScript, Brave Shields, AdGuard, Firefox strict protection), not this page. Nothing was looked up and nothing was concluded. This page makes exactly one request and carries no tracker; allow api.pwnedpasswords.com for this site, or check the prefix by hand below.';
}
