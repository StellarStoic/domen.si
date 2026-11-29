// PEN & PAPER — the rules, without a browser.
//
// An article is a JSON document of blocks; this module turns the inline markup in it into HTML, builds the
// table of contents, and refuses a document that is missing what the view needs. Everything here is pure so
// tests/penPaper.test.mjs can check it in node.

export const INDEX_PATH = 'data/penPaper/index.json';

export function articlePath(id, lang) {
    return `data/penPaper/${id}-${lang}.json`;
}

export function otherLang(lang) {
    return lang === 'sl' ? 'en' : 'sl';
}

export function langLabel(lang) {
    return lang === 'sl' ? 'slovensko' : 'english';
}

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// The article's own markup, and only this much of it: [label](url), **bold**, *italic*.
// A url may itself carry one pair of parentheses — several Wikipedia addresses do, and a naive
// [^)]+ stops at the first one and ships a truncated link.
const LINK_RE = /\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;

export function inline(text) {
    let html = escapeHtml(text);
    html = html.replace(LINK_RE, (_all, label, url) => {
        const safe = /^(https?:\/\/|\/|#)/i.test(url) ? url : '#';
        const outside = /^https?:/i.test(safe) ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a href="${safe}"${outside}>${label}</a>`;
    });
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[\s(–—])[*]([^*\n]+)[*](?=[\s.,;:!?)]|$)/g, '$1<em>$2</em>');
    return html;
}

// The text of an inline-marked string, for ids, headings and the contents list.
export function plain(text) {
    return String(text ?? '')
        .replace(LINK_RE, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .trim();
}

export function slug(text) {
    return plain(text)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[čć]/g, 'c')
        .replace(/š/g, 's')
        .replace(/ž/g, 'z')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'odsek';
}

export function headingIds(blocks) {
    const seen = new Map();
    const ids = [];
    (blocks || []).forEach((block, index) => {
        if (block?.t !== 'h2' && block?.t !== 'h3') { ids.push(null); return; }
        const base = slug(block.text);
        const count = (seen.get(base) || 0) + 1;
        seen.set(base, count);
        ids.push(count === 1 ? base : `${base}-${count}`);
    });
    return ids;
}

export function toc(blocks) {
    const ids = headingIds(blocks);
    return (blocks || [])
        .map((block, index) => (block?.t === 'h2' ? { id: ids[index], text: plain(block.text) } : null))
        .filter(Boolean);
}

export function wordsOf(value) {
    return String(value ?? '').trim().split(/\s+/).filter(Boolean).length;
}

export function wordCount(blocks) {
    let words = 0;
    for (const block of blocks || []) {
        words += wordsOf(block?.text);
        words += wordsOf(block?.title);
        words += wordsOf(block?.caption);
        for (const item of block?.items || []) {
            if (typeof item === 'string') { words += wordsOf(item); continue; }
            words += wordsOf(item?.name) + wordsOf(item?.role) + wordsOf(item?.affairs) + wordsOf(item?.outcome) + wordsOf(item?.label);
        }
    }
    return words;
}

// Reading time at 190 words a minute, never less than a minute: "1 min" is a promise the page can keep,
// "0 min" is a fault.
export function readingMinutes(blocks, wpm = 190) {
    return Math.max(1, Math.round(wordCount(blocks) / wpm));
}

export function minutesLabel(minutes, lang = 'sl') {
    return lang === 'sl' ? `${minutes} min branja` : `${minutes} min read`;
}

const BLOCK_TYPES = new Set(['h2', 'h3', 'p', 'lead', 'ul', 'ol', 'figure', 'note', 'people', 'sources', 'download', 'read']);

export function validate(article) {
    const problems = [];
    if (!article || typeof article !== 'object') return ['article is not an object'];
    for (const field of ['id', 'lang', 'title', 'standfirst', 'date', 'blocks']) {
        if (!article[field]) problems.push(`missing ${field}`);
    }
    if (article.lang && !['sl', 'en'].includes(article.lang)) problems.push(`unknown lang ${article.lang}`);
    if (!Array.isArray(article.blocks)) return problems.concat('blocks is not an array');

    article.blocks.forEach((block, index) => {
        if (!BLOCK_TYPES.has(block?.t)) { problems.push(`block ${index}: unknown type ${block?.t}`); return; }
        if (['h2', 'h3', 'p', 'lead', 'note', 'download', 'read'].includes(block.t) && !block.text && !block.label) {
            problems.push(`block ${index} (${block.t}): no text`);
        }
        if (block.t === 'read' && !block.article) problems.push(`block ${index} (read): no article id`);
        if (['ul', 'ol', 'people', 'sources'].includes(block.t) && !(block.items || []).length) {
            problems.push(`block ${index} (${block.t}): no items`);
        }
        if (block.t === 'figure') {
            for (const key of ['src', 'alt', 'caption']) if (!block[key]) problems.push(`block ${index} (figure): no ${key}`);
        }
        if (block.t === 'people') {
            (block.items || []).forEach((person, i) => {
                if (!person?.name) problems.push(`block ${index} person ${i}: no name`);
                if (!/^https?:\/\//.test(person?.url || '')) problems.push(`block ${index} person ${i}: no absolute url`);
            });
        }
        if (block.t === 'sources') {
            (block.items || []).forEach((source, i) => {
                if (!source?.label) problems.push(`block ${index} source ${i}: no label`);
                if (!/^https?:\/\//.test(source?.url || '')) problems.push(`block ${index} source ${i}: no absolute url`);
            });
        }
    });
    return problems;
}
