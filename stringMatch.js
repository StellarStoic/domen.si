// STRING-M — the view. Two fields, a verdict, and the evidence for it.
//
// The judgement lives in stringMatchModel.mjs; this file owns the DOM and nothing else. Rules it follows
// as a board view: it appends one <section> to #brain-container, carries its own BACK, hides the board's
// BACK cubes while it is open (restoring them from a data attribute), writes its explanation into the
// side panel as a block inside it — never hiding the panel, which belongs to the board — and closes from
// renderBrain() like every other view.

import { DEFAULT_OPTIONS, analyze } from './stringMatchModel.mjs?v=1';

(function initStringMatch(global) {
    const container = () => document.getElementById('brain-container');
    const state = { open: false, options: { ...DEFAULT_OPTIONS } };
    let root = null;
    let originalField = null;
    let candidateField = null;
    let resultBox = null;
    let statusLine = null;
    let timer = null;

    const OPTION_LABELS = [
        ['trim', 'Trim the ends'],
        ['collapse', 'Collapse whitespace runs'],
        ['ignoreCase', 'Ignore letter case'],
        ['stripInvisible', 'Strip invisible characters'],
        ['typographic', 'Straighten quotes and dashes'],
    ];

    const escape = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    function codeLabel(side) {
        if (!side || side.code === null || side.code === undefined) return 'nothing here';
        const visible = side.char === ' ' ? 'space' : side.char === '\n' ? 'line break' : side.char;
        return `U+${side.code.toString(16).toUpperCase().padStart(4, '0')} “${visible}”${side.name ? ` (${side.name})` : ''}`;
    }

    function shell() {
        const section = document.createElement('section');
        section.className = 'stringmatch-view';
        section.hidden = true;
        section.innerHTML = `
            <header class="stringmatch__head">
                <button type="button" class="stringmatch__back" aria-label="Back to the board">BACK</button>
                <h3 class="stringmatch__title">STRING-M</h3>
            </header>
            <div class="stringmatch__body">
                <p class="stringmatch__lede">Paste the string you sent and the string you got back. The tool
                    answers two different questions: is it the <em>same string</em>, and does it <em>match</em>
                    once the chosen normalisations are applied.</p>
                <div class="stringmatch__fields">
                    <label class="stringmatch__field">
                        <span class="stringmatch__label">ORIGINAL</span>
                        <textarea id="stringmatch-original" rows="5" spellcheck="false" autocomplete="off"
                            placeholder="The string you started with"></textarea>
                    </label>
                    <label class="stringmatch__field">
                        <span class="stringmatch__label">RETURNED</span>
                        <textarea id="stringmatch-candidate" rows="5" spellcheck="false" autocomplete="off"
                            placeholder="What the model handed back"></textarea>
                    </label>
                </div>
                <fieldset class="stringmatch__options">
                    <legend>Treat as equivalent</legend>
                    ${OPTION_LABELS.map(([key, label]) => `
                        <label class="stringmatch__option">
                            <input type="checkbox" data-option="${key}">
                            <span>${label}</span>
                        </label>`).join('')}
                    <label class="stringmatch__option">
                        <span>Unicode</span>
                        <select class="stringmatch__unicode" aria-label="Unicode normalisation">
                            <option value="none">as typed</option>
                            <option value="nfc">NFC (composed)</option>
                            <option value="nfd">NFD (decomposed)</option>
                        </select>
                    </label>
                </fieldset>
                <p class="stringmatch__status" id="stringmatch-status" role="status"></p>
                <div class="stringmatch__result" id="stringmatch-result"></div>
            </div>`;
        return section;
    }

    function ensureShell() {
        const host = container();
        if (!host) return false;
        if (!root) {
            root = shell();
            host.appendChild(root);
            originalField = root.querySelector('#stringmatch-original');
            candidateField = root.querySelector('#stringmatch-candidate');
            resultBox = root.querySelector('#stringmatch-result');
            statusLine = root.querySelector('#stringmatch-status');
            root.querySelector('.stringmatch__back').addEventListener('click', () => (global.goBack ? global.goBack() : close()));
            for (const box of root.querySelectorAll('[data-option]')) {
                box.addEventListener('change', () => {
                    state.options[box.dataset.option] = box.checked;
                    render();
                });
            }
            root.querySelector('.stringmatch__unicode').addEventListener('change', event => {
                state.options.unicode = event.target.value;
                render();
            });
            for (const field of [originalField, candidateField]) {
                field.addEventListener('input', () => {
                    clearTimeout(timer);
                    timer = setTimeout(render, 90);           // typing should not analyse on every keystroke
                });
            }
        }
        return true;
    }

    function renderPanel() {
        const panel = document.getElementById('info-panel');
        if (!panel) return;
        panel.innerHTML = `
            <div class="stringmatch-panel">
                <p class="stringmatch-panel__lede">Compare what you sent with what came back. Most disagreements
                    are not spelling: they are a no-break space, a curly quote, a zero-width character, or a
                    line ending that arrived instead of the one you sent.</p>
                <h4 class="stringmatch-panel__heading">Two answers, not one</h4>
                <ul class="stringmatch-panel__list">
                    <li><strong>Same string</strong> — byte for byte, with nothing normalised.</li>
                    <li><strong>Matches</strong> — equal once you allow the normalisations you ticked. A
                        normalised match is not identity, and the tool never calls it that.</li>
                </ul>
                <h4 class="stringmatch-panel__heading">The first difference</h4>
                <ul class="stringmatch-panel__list">
                    <li>Position counted in code points, so an emoji does not shift the index.</li>
                    <li>Both characters with their code points, named when the character is invisible.</li>
                    <li>Lengths in characters, code points and UTF-8 bytes, because they disagree.</li>
                </ul>
                <h4 class="stringmatch-panel__heading">What it will not do</h4>
                <ul class="stringmatch-panel__list">
                    <li>Nothing leaves the page: no network, no storage, no logging.</li>
                    <li>A pair over 20 000 characters is flagged instead of scored — the similarity search is
                        quadratic and a phone should not wait for it.</li>
                    <li>It says two strings differ; it does not guess which one is correct.</li>
                </ul>
                <p class="stringmatch-panel__hint">Everything you paste stays in this tab and is gone when it closes.</p>
            </div>`;
        panel.hidden = false;
        panel.classList.add('active');
    }

    function clearPanel() {
        const panel = document.getElementById('info-panel');
        if (!panel) return;
        // The panel belongs to the board: drop the reveal and our own block, never the element.
        if (panel.querySelector('.stringmatch-panel')) {
            panel.classList.remove('active');
            panel.querySelector('.stringmatch-panel').remove();
        }
    }

    function render() {
        if (!root) return;
        const original = originalField.value;
        const candidate = candidateField.value;
        if (!original && !candidate) {
            statusLine.textContent = '';
            resultBox.innerHTML = '<p class="stringmatch__idle">Two fields, one answer.</p>';
            return;
        }
        const report = analyze(original, candidate, state.options);
        const verdict = {
            identical: ['IDENTICAL', 'The two strings are the same, character for character.'],
            normalised: ['MATCHES AFTER NORMALISING', `Equal once ${report.changed.length ? report.changed.join(', ') : 'the chosen rules'} applied — still not the same string.`],
            different: ['NO MATCH', 'These are two different strings. Here is where they part.'],
        }[report.verdict];
        statusLine.textContent = verdict[0];
        statusLine.dataset.verdict = report.verdict;

        const len = report.lengths;
        const lengthRow = (name, l) => `<tr><th>${name}</th><td>${l.chars}</td><td>${l.codePoints}</td><td>${l.bytes}</td></tr>`;
        const invisible = [...report.invisibles.original.map(v => ({ ...v, side: 'original' })),
            ...report.invisibles.candidate.map(v => ({ ...v, side: 'returned' }))];
        const diff = report.difference
            ? `<div class="stringmatch__diff">
                    <h4>First difference at position ${report.difference.index + 1}</h4>
                    <dl>
                        <dt>original</dt><dd>${codeLabel(report.difference.original)}</dd>
                        <dt>returned</dt><dd>${codeLabel(report.difference.candidate)}</dd>
                    </dl>
                    ${report.difference.missing ? `<p class="stringmatch__note">The ${report.difference.missing} string ends here.</p>` : ''}
               </div>`
            : '';
        const similarity = report.similarity.ratio === null
            ? '<p class="stringmatch__note">Too long to score: the similarity search is quadratic, so it is skipped above 20 000 characters.</p>'
            : `<p class="stringmatch__similarity">${(report.similarity.ratio * 100).toFixed(1)} % similar
                 <span>(${report.similarity.distance} edit${report.similarity.distance === 1 ? '' : 's'} apart)</span></p>`;
        resultBox.innerHTML = `
            <p class="stringmatch__verdict" data-verdict="${report.verdict}">${escape(verdict[1])}</p>
            ${diff}
            ${similarity}
            <table class="stringmatch__lengths">
                <thead><tr><th></th><th>characters</th><th>code points</th><th>UTF-8 bytes</th></tr></thead>
                <tbody>${lengthRow('original', len.original)}${lengthRow('returned', len.candidate)}</tbody>
            </table>
            ${invisible.length ? `<div class="stringmatch__invisible">
                <h4>Invisible characters found</h4>
                <ul>${invisible.map(v => `<li><span class="stringmatch__side">${v.side}</span>
                    position ${v.index + 1}: <code>U+${v.hex}</code> ${escape(v.name)}</li>`).join('')}</ul>
            </div>` : ''}`;
    }

    function reset() {
        if (originalField) originalField.value = '';
        if (candidateField) candidateField.value = '';
        render();
        originalField?.focus();
    }

    function open() {
        if (!ensureShell()) return;
        state.open = true;
        root.hidden = false;
        container()?.classList.add('has-stringmatch');
        renderPanel();
        for (const cube of container().querySelectorAll('.back-button')) {
            cube.dataset.stringmatchHidden = cube.style.display || '';
            cube.style.display = 'none';
        }
        render();
        originalField?.focus();
    }

    function close() {
        state.open = false;
        if (root) root.hidden = true;
        container()?.classList.remove('has-stringmatch');
        clearPanel();
        for (const cube of container() ? container().querySelectorAll('.back-button[data-stringmatch-hidden]') : []) {
            cube.style.display = cube.dataset.stringmatchHidden || '';
            delete cube.dataset.stringmatchHidden;
        }
    }

    global.stringMatchView = { open, close, isOpen: () => state.open, reset };
})(window);
