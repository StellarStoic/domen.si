// PSWD SAFE — check a password, a string or a hash against Pwned Passwords.
//
// Two jobs, one field. Type a string and its SHA-1 shows in DIG DEEPER as you type; paste a hash and it is
// checked as itself. Only the first five characters of a hash are ever requested — the API has no
// whole-hash endpoint, so the remaining comparison happens here.

import {
    RANGE_BASE, attributionNote, failureAdvice, formatCount, hashFor, lookup, parseRange, rangeUrl,
    requestHeaders, splitHash, verdict,
} from './pswdSafeModel.mjs?v=5';

(function initPswdSafe(global) {
    const container = () => document.getElementById('brain-container');
    const state = { open: false, busy: false, hash: '' };
    let root = null;
    let field = null;
    let statusLine = null;
    let resultBox = null;
    let checkButton = null;
    let hashNode = null;
    let prefixNode = null;
    let suffixNode = null;
    let deeper = null;
    let timer = 0;

    const escape = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    function shell() {
        const section = document.createElement('section');
        section.className = 'pswdsafe-view';
        section.hidden = true;
        section.innerHTML = `
            <header class="pswdsafe__head">
                <h3 class="pswdsafe__title">PSWD SAFE</h3>
                <button type="button" class="pswdsafe__back" aria-label="Back to the board">BACK</button>
            </header>
            <div class="pswdsafe__body">
                <div class="pswdsafe__form">
                    <input id="pswdsafe-input" type="text" autocomplete="off" autocapitalize="off"
                        autocorrect="off" spellcheck="false" placeholder="Password, string or hash">
                    <button type="button" class="pswdsafe__check">CHECK</button>
                </div>
                <p class="pswdsafe__status" id="pswdsafe-status" role="status"></p>
                <div class="pswdsafe__result" id="pswdsafe-result"></div>
                <details class="pswdsafe__deeper">
                    <summary>DIG DEEPER</summary>
                    <div class="pswdsafe__hashbox">
                        <code class="pswdsafe__hash" id="pswdsafe-hash">—</code>
                        <span class="pswdsafe__hashactions">
                            <button type="button" class="pswdsafe__copy">COPY</button>
                            <button type="button" class="pswdsafe__usehash">USE HASH</button>
                        </span>
                    </div>
                    <dl class="pswdsafe__facts">
                        <dt>prefix</dt><dd id="pswdsafe-prefix">—</dd>
                        <dt>suffix</dt><dd id="pswdsafe-suffix">—</dd>
                    </dl>
                    <p class="pswdsafe__note">Paste a hash above and it is checked as it is. The API takes five
                        characters — the other thirty-five never leave this page.</p>
                    <p class="pswdsafe__note">${escape(attributionNote())}</p>
                </details>
            </div>`;
        return section;
    }

    // Every one of these runs from close(), and close() is called by renderBrain() before the board is
    // drawn — including on the first paint, when the shell does not exist yet. Touching a null node there
    // threw inside renderBrain and left the reader an empty board, so each write is guarded.
    function setStatus(text, level = '') {
        if (!statusLine) return;
        statusLine.textContent = text;
        if (level) statusLine.dataset.level = level; else delete statusLine.dataset.level;
    }

    // The hash is always on show in DIG DEEPER, computed as the reader types.
    async function refreshHash() {
        if (!field) return;
        const value = field.value;
        if (!value) {
            state.hash = '';
            if (hashNode) hashNode.textContent = '—';
            if (prefixNode) prefixNode.textContent = '—';
            if (suffixNode) suffixNode.textContent = '—';
            return;
        }
        try {
            const { hash } = await hashFor(value);
            const { prefix, suffix } = splitHash(hash);
            state.hash = hash;
            if (hashNode) hashNode.textContent = hash;
            if (prefixNode) prefixNode.textContent = prefix;
            if (suffixNode) suffixNode.textContent = suffix;
        } catch {
            state.hash = '';
            if (hashNode) hashNode.textContent = '—';
        }
    }

    function scheduleHash() {
        clearTimeout(timer);
        timer = setTimeout(refreshHash, 170);
    }

    function wipe() {
        if (field) field.value = '';
        if (resultBox) resultBox.innerHTML = '';
        if (statusLine) { statusLine.textContent = ''; delete statusLine.dataset.level; }
        state.hash = '';
        if (hashNode) hashNode.textContent = '—';
        if (prefixNode) prefixNode.textContent = '—';
        if (suffixNode) suffixNode.textContent = '—';
    }

    // One line, and never a promise this cannot keep.
    function report(result, hits, bytes) {
        const judge = verdict(result);
        setStatus(judge.label, judge.level);
        resultBox.innerHTML = result.found
            ? `<p class="pswdsafe__count"><strong>${escape(formatCount(result.count))}</strong>
                 appearances. Treat it as burned.</p>`
            : `<p class="pswdsafe__count">Not seen in a known breach. That is not a verdict on strength.</p>
               <p class="pswdsafe__small">${hits} hashes under this prefix, ${Math.round(bytes / 1024)} kB,
                 compared here.</p>`;
    }

    function blocked(prefix, online) {
        setStatus(failureAdvice({ online }), 'warn');
        resultBox.innerHTML = `<p class="pswdsafe__small">By hand:
            <a href="${escape(rangeUrl(prefix))}" target="_blank" rel="noopener noreferrer"
                referrerpolicy="no-referrer">${escape(rangeUrl(prefix))}</a></p>`;
    }

    async function check() {
        if (state.busy || !field) return;
        const value = field.value.trim();
        if (!value) { setStatus('Nothing to check.', 'warn'); return; }
        state.busy = true;
        checkButton.disabled = true;
        setStatus('Checking…');
        try {
            const { hash } = await hashFor(value);
            const { prefix, suffix } = splitHash(hash);
            state.hash = hash;
            if (hashNode) hashNode.textContent = hash;
            if (prefixNode) prefixNode.textContent = prefix;
            if (suffixNode) suffixNode.textContent = suffix;
            let response;
            try {
                response = await fetch(RANGE_BASE + prefix, { headers: requestHeaders() });
            } catch {
                // A content blocker answers with a TypeError while the console shows ERR_BLOCKED_BY_CLIENT.
                // Nothing was sent, so nothing is concluded — the prefix and the address are offered instead.
                blocked(prefix, navigator.onLine !== false);
                return;
            }
            if (!response.ok) {
                setStatus(`The service answered ${response.status}. Nothing was checked.`, 'warn');
                resultBox.innerHTML = '';
                return;
            }
            const body = await response.text();
            const hits = parseRange(body);
            report(lookup(hits, suffix), hits.size, body.length);
        } catch (error) {
            setStatus(error && error.message ? error.message : 'The check could not be completed.', 'warn');
            resultBox.innerHTML = '';
        } finally {
            state.busy = false;
            checkButton.disabled = false;
        }
    }

    async function copyHash(button) {
        if (!state.hash) return;
        try {
            await navigator.clipboard.writeText(state.hash);
            button.textContent = 'COPIED';
        } catch {
            if (hashNode) {
                const range = document.createRange();
                range.selectNodeContents(hashNode);
                const selection = global.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
            }
            button.textContent = 'SELECTED';
        }
        setTimeout(() => { button.textContent = 'COPY'; }, 2200);
    }

    function ensureShell() {
        const host = container();
        if (!host) return false;
        if (!root) {
            root = shell();
            host.appendChild(root);
            field = root.querySelector('#pswdsafe-input');
            statusLine = root.querySelector('#pswdsafe-status');
            resultBox = root.querySelector('#pswdsafe-result');
            checkButton = root.querySelector('.pswdsafe__check');
            hashNode = root.querySelector('#pswdsafe-hash');
            prefixNode = root.querySelector('#pswdsafe-prefix');
            suffixNode = root.querySelector('#pswdsafe-suffix');
            deeper = root.querySelector('.pswdsafe__deeper');
            root.querySelector('.pswdsafe__back').addEventListener('click', () => (global.goBack ? global.goBack() : close()));
            checkButton.addEventListener('click', check);
            field.addEventListener('input', scheduleHash);
            field.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); check(); } });
            deeper.addEventListener('toggle', () => { if (deeper.open) refreshHash(); });
            root.querySelector('.pswdsafe__copy').addEventListener('click', event => copyHash(event.currentTarget));
            root.querySelector('.pswdsafe__usehash').addEventListener('click', async () => {
                if (!state.hash) await refreshHash();
                if (!state.hash) return;
                field.value = state.hash;              // a pasted hash is checked as itself: no mode to pick
                await check();
            });
        }
        return true;
    }

    function open() {
        if (!ensureShell()) return;
        state.open = true;
        root.hidden = false;
        container()?.classList.add('has-pswdsafe');
        for (const cube of container().querySelectorAll('.back-button')) {
            cube.dataset.pswdsafeHidden = cube.style.display || '';
            cube.style.display = 'none';
        }
        wipe();
        field?.focus();
    }

    function close() {
        state.open = false;
        if (root) {
            wipe();                                // the string does not survive the view
            root.hidden = true;
        }
        container()?.classList.remove('has-pswdsafe');
        for (const cube of container() ? container().querySelectorAll('.back-button[data-pswdsafe-hidden]') : []) {
            cube.style.display = cube.dataset.pswdsafeHidden || '';
            delete cube.dataset.pswdsafeHidden;
        }
    }

    global.pswdSafeView = { open, close, isOpen: () => state.open, wipe };
})(window);
