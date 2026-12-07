// PEN & PAPER — the article model, the shipped documents, and the wiring that makes the cube open a view.
//
// The model is pure, so the interesting checks run here in node: inline markup must not become a hole
// (a url in the text is a url, never an attribute), a Wikipedia address carrying parentheses must survive
// whole, and both shipped articles must pass validate() — a broken JSON is a blank screen in a view that
// has no other way to report it.
//
// The wiring checks are static on purpose: the failure they guard is a missing line, not a wrong render.

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

import {inline, plain, slug, toc, headingIds, readingMinutes, wordCount, minutesLabel,
        articlePath, otherLang, langLabel, validate, INDEX_PATH} from '../penPaperModel.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SCRIPT = readFileSync(join(ROOT, 'script.js'), 'utf8');
const INDEX_HTML = readFileSync(join(ROOT, 'index.html'), 'utf8');
const VIEW = readFileSync(join(ROOT, 'penPaper.js'), 'utf8');

const shelfIndex = JSON.parse(readFileSync(join(ROOT, 'data/penPaper/index.json'), 'utf8'));
const DOCS = shelfIndex.articles.flatMap(entry =>
    entry.languages.map(lang => ({entry, lang, doc: JSON.parse(readFileSync(join(ROOT, entry.files[lang]), 'utf8'))})));
const sl = DOCS[0].doc;
const en = DOCS[1].doc;

test('inline markup: text is escaped before anything else happens', () => {
    assert.equal(inline('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
    assert.equal(inline('a & b'), 'a &amp; b');
    assert.equal(inline('"quoted"'), '&quot;quoted&quot;');
});

test('inline markup: links get an absolute target and no opener', () => {
    const html = inline('see [Delo](https://www.delo.si/)');
    assert.match(html, /<a href="https:\/\/www\.delo\.si\/" target="_blank" rel="noopener noreferrer">Delo<\/a>/);
});

test('inline markup: a url with parentheses survives whole', () => {
    const html = inline('[Domovina](https://sl.wikipedia.org/wiki/Domovina_(medij))');
    assert.match(html, /href="https:\/\/sl\.wikipedia\.org\/wiki\/Domovina_\(medij\)"/);
    assert.match(html, />Domovina<\/a>$/);
});

test('inline markup: a scheme that is not http(s) is neutralised', () => {
    assert.match(inline('[x](javascript:alert(1))'), /href="#"/);
});

test('inline markup: bold and italic, in that order', () => {
    assert.equal(inline('**močno** in *ležeče*'), '<strong>močno</strong> in <em>ležeče</em>');
    assert.equal(plain('**močno** in *ležeče*'), 'močno in ležeče');
});

test('plain() strips links to their label', () => {
    assert.equal(plain('pred [Delo](https://www.delo.si/) potem'), 'pred Delo potem');
});

test('slug() keeps Slovene letters readable and stays unique', () => {
    assert.equal(slug('Kdo je čigav'), 'kdo-je-cigav');
    assert.equal(slug('Štrancarjev krog'), 'strancarjev-krog');
    const blocks = [{t: 'h2', text: 'Viri'}, {t: 'h2', text: 'Viri'}, {t: 'p', text: 'x'}];
    assert.deepEqual(headingIds(blocks), ['viri', 'viri-2', null]);
});

test('toc() lists the second-level headings only, in order', () => {
    const blocks = [
        {t: 'h2', text: 'Prva karta'},
        {t: 'p', text: 'besedilo'},
        {t: 'h3', text: 'podnaslov'},
        {t: 'h2', text: 'Druga **karta**'},
    ];
    assert.deepEqual(toc(blocks), [
        {id: 'prva-karta', text: 'Prva karta'},
        {id: 'druga-karta', text: 'Druga karta'},
    ]);
});

test('reading time never claims zero minutes', () => {
    assert.equal(readingMinutes([{t: 'p', text: 'kratek stavek'}] ), 1);
    assert.equal(readingMinutes([]), 1);
    assert.ok(wordCount(sl.blocks) > 900);
    assert.equal(minutesLabel(4, 'sl'), '4 min branja');
    assert.equal(minutesLabel(4, 'en'), '4 min read');
});

test('paths and language pairs', () => {
    assert.equal(articlePath('mediji-2026', 'sl'), 'data/penPaper/mediji-2026-sl.json');
    assert.equal(INDEX_PATH, 'data/penPaper/index.json');
    assert.equal(otherLang('sl'), 'en');
    assert.equal(otherLang('en'), 'sl');
    assert.equal(langLabel('sl'), 'slovensko');
});

test('validate() accepts every shipped article, in both languages', () => {
    assert.equal(DOCS.length, 8, 'four pieces, each in two languages');
    for (const {entry, lang, doc} of DOCS) {
        assert.deepEqual(validate(doc), [], `${entry.id}/${lang}`);
        assert.equal(doc.id, entry.id);
        assert.equal(doc.lang, lang);
    }
    const ids = new Set(DOCS.map(d => d.doc.id));
    assert.deepEqual([...ids].sort(), ['afere-2026', 'gorivo-2026', 'mediji-2026', 'uredba-2025-1707']);
});

test('the paired pieces point at each other; a standalone essay points at nothing', () => {
    for (const {entry, lang, doc} of DOCS) {
        const reads = doc.blocks.filter(b => b.t === 'read');
        if (entry.pair) {
            assert.equal(reads.length, 1, `${entry.id}/${lang} names the other piece once`);
            assert.notEqual(reads[0].article, entry.id, 'it points at the other piece, not itself');
            assert.ok(DOCS.some(d => d.doc.id === reads[0].article), 'and that piece exists');
        } else {
            assert.equal(reads.length, 0, `${entry.id}/${lang} stands alone`);
        }
    }
});

test('validate() refuses a document the view cannot render', () => {
    const broken = {
        id: 'x', lang: 'de', title: 't', standfirst: 's', date: 'd',
        blocks: [
            {t: 'nope'},
            {t: 'figure', src: 'a.png'},
            {t: 'people', items: [{name: 'Brez povezave'}]},
            {t: 'sources', items: [{label: 'Brez naslova'}]},
            {t: 'read', label: 'Brez članka'},
        ],
    };
    const problems = validate(broken);
    assert.ok(problems.some(p => p.includes('unknown lang')));
    assert.ok(problems.some(p => p.includes('unknown type')));
    assert.ok(problems.some(p => p.includes('figure')));
    assert.ok(problems.some(p => p.includes('person 0')));
    assert.ok(problems.some(p => p.includes('source 0')));
    assert.ok(problems.some(p => p.includes('read') && p.includes('no article id')));
});

test('the byline is AI, on every piece and in both languages', () => {
    for (const {entry, lang, doc} of DOCS) {
        assert.equal(doc.author, 'AI', `${entry.id}/${lang}`);
    }
});

test('every figure and download the article points at exists in the repo', () => {
    for (const {doc} of DOCS) {
        for (const block of doc.blocks) {
            if (block.t === 'figure') {
                assert.ok(existsSync(join(ROOT, block.src)), `${doc.lang}: missing ${block.src}`);
            }
            if (block.t === 'download') {
                assert.ok(existsSync(join(ROOT, block.href)), `${doc.lang}: missing ${block.href}`);
            }
        }
    }
});

test('the shelf lists four pieces, each in both languages with its own PDF', () => {
    assert.equal(shelfIndex.articles.length, 4);
    for (const entry of shelfIndex.articles) {
        assert.deepEqual(entry.languages, ['sl', 'en']);
        for (const lang of entry.languages) {
            assert.ok(existsSync(join(ROOT, entry.pdf[lang])), `${entry.id}/${lang} PDF`);
            assert.ok(existsSync(join(ROOT, entry.files[lang])), `${entry.id}/${lang} JSON`);
        }
        assert.ok(shelfIndex.note?.sl && shelfIndex.note?.en, 'the shelf carries its own note');
    }
    const pdfs = shelfIndex.articles.flatMap(e => Object.values(e.pdf));
    assert.equal(new Set(pdfs).size, 8, 'eight PDFs, no name reused');
    const paired = shelfIndex.articles.filter(a => a.pair).map(a => a.id);
    assert.deepEqual(paired, ['mediji-2026', 'afere-2026'], 'the two media pieces are the pair');
});

test('the board wires the cube to the view', () => {
    assert.match(SCRIPT, /stats === 'penPaper'/);
    assert.match(SCRIPT, /window\.penPaperView\?\.open\?\.\(interest\)/);
    assert.match(SCRIPT, /window\.penPaperView\?\.close\?\.\(\)/);
    // closes before the container is cleared, or the shell outlives the render
    assert.ok(SCRIPT.indexOf("window.penPaperView?.close?.()") < SCRIPT.indexOf("container.innerHTML = ''"));
    // the gesture guards: a touch on the view must not pan the board under it
    const guards = SCRIPT.match(/\.closest\('[^']*\.polistat-view[^']*'\)/g) || [];
    assert.ok(guards.length >= 3);
    for (const guard of guards) assert.ok(guard.includes('.pen-paper-view'), guard.slice(0, 60));
    // BACK steps out of an article before it leaves the view
    assert.match(SCRIPT, /window\.penPaperView\.back\(\)/);
});

test('index.html carries both assets with a version', () => {
    assert.match(INDEX_HTML, /<link rel="stylesheet" href="penPaper\.css\?v=\d+">/);
    assert.match(INDEX_HTML, /<script type="module" src="penPaper\.js\?v=\d+"><\/script>/);
});

test('the view never hides the board panel for everyone else', () => {
    assert.doesNotMatch(VIEW, /panel\.hidden\s*=\s*true/);
    assert.match(VIEW, /panel\.classList\.add\('active'\)/);
    assert.match(VIEW, /querySelector\('\.pen-paper-panel'\)/);
});
