// PEN & PAPER — the written pieces, read on the board.
//
// The cube carries stats: "penPaper". The view has two screens: the shelf (one card per article, both
// languages, a PDF) and the reader (the article itself, with a contents list and its sources). Nothing is
// fetched from anywhere but this site: the articles are JSON files in data/penPaper/.

import {INDEX_PATH, articlePath, otherLang, langLabel, inline, plain, toc, headingIds,
        readingMinutes, minutesLabel, validate, escapeHtml} from './penPaperModel.mjs?v=1';

(function initPenPaper(global) {
    let container = null;
    let root = null;
    let body = null;
    let buttonLangSl = null;
    let buttonLangEn = null;

    const state = {
        open: false,
        lang: 'sl',
        screen: 'shelf',        // 'shelf' | 'reader'
        articles: [],
        note: null,             // the shelf's own sentence, from the index, when it carries one
        article: null,
        error: '',
        loading: false,
        interest: null,
    };

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function cardFor(entry) {
        const card = el('article', 'pen-paper-card');
        const head = el('div', 'pen-paper-card__head');
        const titles = el('div');
        const title = el('h3', 'pen-paper-card__title', entry.title?.[state.lang] || entry.id);
        const standfirst = el('p', 'pen-paper-card__standfirst', entry.standfirst?.[state.lang] || '');
        const meta = el('div', 'pen-paper-card__meta');
        meta.append(
            el('span', '', entry.date?.[state.lang] || ''),
            el('span', 'pen-paper-dot', '·'),
            el('span', '', langLabel(state.lang)),
        );
        titles.append(title, standfirst, meta);
        head.append(titles);
        card.append(head);

        const actions = el('div', 'pen-paper-card__actions');
        const read = el('button', 'pen-paper-btn pen-paper-btn--primary', state.lang === 'sl' ? 'Beri članek' : 'Read the article');
        read.type = 'button';
        read.addEventListener('click', () => openArticle(entry.id, state.lang));
        actions.append(read);

        const pdfHref = entry.pdf?.[state.lang];
        if (pdfHref) {
            const pdf = el('a', 'pen-paper-btn', 'PDF');
            pdf.href = pdfHref;
            pdf.setAttribute('download', '');
            pdf.title = state.lang === 'sl' ? 'Prenesi PDF' : 'Download the PDF';
            actions.append(pdf);
        }
        const alt = otherLang(state.lang);
        const other = el('button', 'pen-paper-btn pen-paper-btn--ghost', alt.toUpperCase());
        other.type = 'button';
        other.title = alt === 'sl' ? 'Preberi v slovenščini' : 'Read in English';
        other.addEventListener('click', () => { setLang(alt); });
        actions.append(other);

        card.append(actions);
        return card;
    }

    function renderShelf() {
        body.className = 'pen-paper-view__body pen-paper-shelf';
        body.textContent = '';

        const intro = el('div', 'pen-paper-shelf__intro');
        intro.textContent = (state.note && state.note[state.lang]) || (state.lang === 'sl'
            ? 'Zapiski z viri: vsaka trditev ima povezavo do vira, vsak članek pa tudi PDF.'
            : 'Written pieces with sources: every claim carries a link and every article a PDF.');
        body.append(intro);

        if (state.error) {
            const err = el('p', 'pen-paper-error', state.error);
            body.append(err);
            return;
        }
        if (state.loading && !state.articles.length) {
            body.append(el('p', 'pen-paper-loading', state.lang === 'sl' ? 'Nalagam …' : 'Loading …'));
            return;
        }
        for (const entry of state.articles) body.append(cardFor(entry));
    }

    function figureOf(block) {
        const figure = el('figure', 'pen-paper-figure');
        const link = el('a', 'pen-paper-figure__link');
        link.href = block.src;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        const img = el('img', 'pen-paper-figure__img');
        img.src = block.src;
        img.alt = block.alt;
        img.loading = 'lazy';
        img.decoding = 'async';
        link.append(img);
        figure.append(link);
        const caption = el('figcaption', 'pen-paper-figure__caption');
        caption.innerHTML = inline(block.caption);
        figure.append(caption);
        return figure;
    }

    function peopleOf(block) {
        const wrap = el('div', 'pen-paper-people');
        for (const person of block.items || []) {
            const card = el('article', 'pen-paper-person');
            const name = el('a', 'pen-paper-person__name');
            name.href = person.url;
            name.target = '_blank';
            name.rel = 'noopener noreferrer';
            name.textContent = person.name;
            const role = el('div', 'pen-paper-person__role');
            role.innerHTML = inline(person.role || '');
            const affairs = el('div', 'pen-paper-person__affairs');
            affairs.innerHTML = inline(person.affairs || '');
            const outcome = el('div', 'pen-paper-person__outcome');
            outcome.innerHTML = inline(person.outcome || '');
            card.append(name, role, affairs, outcome);
            wrap.append(card);
        }
        return wrap;
    }

    function sourcesOf(block) {
        const list = el('ol', 'pen-paper-sources');
        for (const source of block.items || []) {
            const item = el('li');
            const link = el('a');
            link.href = source.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = source.label;
            item.append(link);
            if (source.note) item.append(el('span', 'pen-paper-source__note', ' — ' + source.note));
            list.append(item);
        }
        return list;
    }

    function listOf(block, ordered) {
        const list = el(ordered ? 'ol' : 'ul', 'pen-paper-list');
        for (const item of block.items || []) {
            const li = el('li');
            li.innerHTML = inline(item);
            list.append(li);
        }
        return list;
    }

    function renderBlocks(blocks, ids) {
        const text = el('div', 'pen-paper-text');
        (blocks || []).forEach((block, index) => {
            switch (block.t) {
                case 'h2': {
                    const h = el('h2', 'pen-paper-h2');
                    h.id = ids[index];
                    h.innerHTML = inline(block.text);
                    text.append(h);
                    break;
                }
                case 'h3': {
                    const h = el('h3', 'pen-paper-h3');
                    h.id = ids[index];
                    h.innerHTML = inline(block.text);
                    text.append(h);
                    break;
                }
                case 'lead': {
                    const p = el('p', 'pen-paper-lead');
                    p.innerHTML = inline(block.text);
                    text.append(p);
                    break;
                }
                case 'note': {
                    const aside = el('aside', 'pen-paper-note');
                    if (block.title) aside.append(el('div', 'pen-paper-note__title', block.title));
                    const p = el('p', 'pen-paper-note__text');
                    p.innerHTML = inline(block.text);
                    aside.append(p);
                    text.append(aside);
                    break;
                }
                case 'p': {
                    const p = el('p', 'pen-paper-p');
                    p.innerHTML = inline(block.text);
                    text.append(p);
                    break;
                }
                case 'ul': text.append(listOf(block, false)); break;
                case 'ol': text.append(listOf(block, true)); break;
                case 'figure': text.append(figureOf(block)); break;
                case 'people': text.append(peopleOf(block)); break;
                case 'sources': text.append(sourcesOf(block)); break;
                case 'read': {
                    // the other half of the pair: a card that opens it in place, in the language already chosen
                    const wrap = el('aside', 'pen-paper-read');
                    if (block.note) {
                        const note = el('p', 'pen-paper-read__note');
                        note.innerHTML = inline(block.note);
                        wrap.append(note);
                    }
                    const button = el('button', 'pen-paper-read__button');
                    button.type = 'button';
                    button.textContent = block.label || (state.lang === 'sl' ? 'Preberi naprej' : 'Read on');
                    button.addEventListener('click', () => openArticle(block.article, state.lang));
                    wrap.append(button);
                    text.append(wrap);
                    break;
                }
                case 'download': {
                    const wrap = el('div', 'pen-paper-download-wrap');
                    const link = el('a', 'pen-paper-download');
                    link.href = block.href;
                    link.setAttribute('download', '');
                    link.textContent = block.label || 'PDF';
                    const open = el('a', 'pen-paper-download-open', state.lang === 'sl' ? 'odpri v novem zavihku' : 'open in a new tab');
                    open.href = block.href;
                    open.target = '_blank';
                    open.rel = 'noopener noreferrer';
                    wrap.append(link, open);
                    text.append(wrap);
                    break;
                }
                default: break;
            }
        });
        return text;
    }

    function renderReader() {
        const article = state.article;
        body.className = 'pen-paper-view__body pen-paper-reader';
        body.textContent = '';
        if (!article) return;

        const ids = headingIds(article.blocks);
        const heading = el('header', 'pen-paper-doc__head');
        const kicker = el('div', 'pen-paper-doc__kicker', state.lang === 'sl' ? 'PEN & PAPER' : 'PEN & PAPER');
        const title = el('h1', 'pen-paper-doc__title');
        title.innerHTML = inline(article.title);
        const standfirst = el('p', 'pen-paper-doc__standfirst');
        standfirst.innerHTML = inline(article.standfirst);
        const meta = el('div', 'pen-paper-doc__meta');
        const minutes = readingMinutes(article.blocks);
        meta.append(
            el('span', '', article.author || ''),
            el('span', 'pen-paper-dot', '·'),
            el('span', '', article.date),
            el('span', 'pen-paper-dot', '·'),
            el('span', '', minutesLabel(minutes, state.lang)),
        );
        heading.append(kicker, title, standfirst, meta);

        const backButton = el('button', 'pen-paper-back', state.lang === 'sl' ? '← vsi članki' : '← all articles');
        backButton.type = 'button';
        backButton.addEventListener('click', () => { state.screen = 'shelf'; state.article = null; renderShelf(); });

        const layout = el('div', 'pen-paper-doc');
        const contents = el('nav', 'pen-paper-toc');
        contents.setAttribute('aria-label', state.lang === 'sl' ? 'Kazalo' : 'Contents');
        const tocTitle = el('div', 'pen-paper-toc__title', state.lang === 'sl' ? 'KAZALO' : 'CONTENTS');
        contents.append(tocTitle);
        for (const entry of toc(article.blocks)) {
            const link = el('a', 'pen-paper-toc__link', entry.text);
            link.href = '#' + entry.id;
            link.addEventListener('click', (event) => {
                event.preventDefault();
                const target = document.getElementById(entry.id);
                if (target) target.scrollIntoView({behavior: 'smooth', block: 'start'});
            });
            contents.append(link);
        }
        const pdfHref = (state.articles.find((a) => a.id === article.id)?.pdf || {})[state.lang];
        if (pdfHref) {
            const pdf = el('a', 'pen-paper-toc__pdf', state.lang === 'sl' ? '↓ PDF' : '↓ PDF');
            pdf.href = pdfHref;
            pdf.setAttribute('download', '');
            contents.append(pdf);
        }

        layout.append(contents, renderBlocks(article.blocks, ids));
        body.append(backButton, heading, layout);
    }

    function render() {
        if (!root) return;
        buttonLangSl?.classList.toggle('is-active', state.lang === 'sl');
        buttonLangEn?.classList.toggle('is-active', state.lang === 'en');
        buttonLangSl?.setAttribute('aria-pressed', state.lang === 'sl' ? 'true' : 'false');
        buttonLangEn?.setAttribute('aria-pressed', state.lang === 'en' ? 'true' : 'false');
        if (state.screen === 'reader') renderReader(); else renderShelf();
    }

    async function loadIndex() {
        state.loading = true;
        state.error = '';
        try {
            const response = await fetch(INDEX_PATH + '?v=1', {cache: 'no-store'});
            if (!response.ok) throw new Error(String(response.status));
            const data = await response.json();
            state.articles = Array.isArray(data?.articles) ? data.articles : [];
            state.note = data?.note && typeof data.note === 'object' ? data.note : null;
        } catch (error) {
            state.articles = [];
            state.error = state.lang === 'sl'
                ? 'Kazala člankov ni bilo mogoče prebrati (' + error.message + ').'
                : 'The article index could not be read (' + error.message + ').';
        } finally {
            state.loading = false;
        }
    }

    async function openArticle(id, lang) {
        state.lang = lang;
        state.screen = 'reader';
        state.article = null;
        render();
        body.append(el('p', 'pen-paper-loading', lang === 'sl' ? 'Nalagam …' : 'Loading …'));
        try {
            const response = await fetch(articlePath(id, lang) + '?v=1', {cache: 'no-store'});
            if (!response.ok) throw new Error(String(response.status));
            const article = await response.json();
            const problems = validate(article);
            if (problems.length) throw new Error(problems.join('; '));
            state.article = article;
        } catch (error) {
            state.error = (lang === 'sl' ? 'Članka ni bilo mogoče prebrati: ' : 'The article could not be read: ') + error.message;
            state.screen = 'shelf';
            render();
            return;
        }
        render();
        body.scrollTop = 0;
    }

    function setLang(lang) {
        if (state.lang === lang) return;
        state.lang = lang;
        if (state.screen === 'reader' && state.article) {
            openArticle(state.article.id, lang);
        } else {
            render();
        }
    }

    function ensureShell() {
        container = document.getElementById('brain-container');
        if (!container) return false;
        if (root && container.contains(root)) return true;

        root = el('section', 'pen-paper-view');
        root.setAttribute('aria-label', 'PEN & PAPER — written pieces');
        root.hidden = true;
        root.innerHTML = `
            <div class="pen-paper-view__head">
                <div class="pen-paper-view__titles">
                    <div class="pen-paper-view__title">PEN &amp; PAPER</div>
                    <div class="pen-paper-view__sub">scrittura</div>
                </div>
                <div class="pen-paper-view__actions">
                    <button type="button" class="pen-paper-lang" data-lang="sl">SL</button>
                    <button type="button" class="pen-paper-lang" data-lang="en">EN</button>
                    <button type="button" class="pen-paper-view__close" aria-label="Zapri">×</button>
                </div>
            </div>
            <div class="pen-paper-view__body pen-paper-shelf"></div>`;
        container.append(root);

        body = root.querySelector('.pen-paper-view__body');
        buttonLangSl = root.querySelector('.pen-paper-lang[data-lang="sl"]');
        buttonLangEn = root.querySelector('.pen-paper-lang[data-lang="en"]');
        buttonLangSl.addEventListener('click', () => setLang('sl'));
        buttonLangEn.addEventListener('click', () => setLang('en'));
        root.querySelector('.pen-paper-view__close').addEventListener('click', () => global.goBack?.());
        return true;
    }

    function showPanel() {
        const panel = document.getElementById('info-panel');
        if (!panel) return;
        const block = el('div', 'pen-paper-panel');
        block.innerHTML = `
            <div class="pen-paper-panel__title">PEN &amp; PAPER</div>
            <p>${state.lang === 'sl'
                ? 'Napisano z viri: kdo ima slovenske medije, kje stojijo in kdo se pojavlja v odmevnih aferah. Slovensko in angleško, z povezavami do vsake trditve in s PDF.'
                : 'Written with sources: who owns Slovenian media, where each outlet stands, and who appears in the high-profile affairs. Slovene and English, with a link behind every claim and a PDF.'}</p>`;
        panel.innerHTML = '';
        panel.append(block);
        panel.hidden = false;
        panel.classList.add('active');
    }

    function open(interest) {
        if (!ensureShell()) return;
        state.interest = interest || null;
        state.open = true;

        for (const cube of container.querySelectorAll('.back-button')) {
            cube.dataset.penPaperHidden = cube.style.display || '';
            cube.style.display = 'none';
        }
        root.hidden = false;
        state.screen = 'shelf';
        state.article = null;
        render();
        if (!state.articles.length) {
            loadIndex().then(() => render());
        }
        showPanel();
    }

    function close() {
        state.open = false;
        state.screen = 'shelf';
        state.article = null;
        if (root) root.hidden = true;
        const panel = document.getElementById('info-panel');
        if (panel && panel.querySelector('.pen-paper-panel')) {
            panel.classList.remove('active');
            panel.hidden = false;
            panel.textContent = '';
        }
        for (const cube of container ? container.querySelectorAll('.back-button[data-pen-paper-hidden]') : []) {
            cube.style.display = cube.dataset.penPaperHidden || '';
            delete cube.dataset.penPaperHidden;
        }
    }

    // BACK spends itself on the reader first, then on the view: the shelf is still the cube's own screen.
    function back() {
        if (state.screen === 'reader') {
            state.screen = 'shelf';
            state.article = null;
            render();
            return true;
        }
        return false;
    }

    global.penPaperView = {open, close, back, isOpen: () => state.open};
})(window);
