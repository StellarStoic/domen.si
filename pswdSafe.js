// PSWD SAFE — the view. A masked field, one request that carries five characters, and a report.
//
// What this file must never do: keep the string after the view closes, write it anywhere, or put it in
// a URL. The digest happens in the tab with WebCrypto; only the five-character prefix is sent.

import {
    RANGE_BASE, attributionNote, describeHash, failureAdvice, formatCount, lookup, normaliseHash, parseRange,
    rangeUrl, requestHeaders, sha1Hex, splitHash, verdict, whatLeaves,
} from './pswdSafeModel.mjs?v=4';

(function initPswdSafe(global) {
    const container = () => document.getElementById('brain-container');
    const state = { open: false, busy: false, revealed: false, hashMode: false };
    let root = null;
    let field = null;
    let statusLine = null;
    let resultBox = null;
    let checkButton = null;
    let revealButton = null;
    let hashModeButton = null;
    let noteLine = null;
    let fieldLabel = null;

    const escape = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    function shell() {
        const section = document.createElement('section');
        section.className = 'pswdsafe-view';
        section.hidden = true;
        section.innerHTML = `
            <header class="pswdsafe__head">
                <button type="button" class="pswdsafe__back" aria-label="Back to the board">BACK</button>
                <h3 class="pswdsafe__title">PSWD SAFE</h3>
            </header>
            <div class="pswdsafe__body">
                <p class="pswdsafe__lede">Paste a password or any string. It is hashed here in the tab, and only
                    the first five characters of that hash are sent — to <strong>Have I Been Pwned's Pwned
                    Passwords</strong>, the dataset most password managers check against. The answer says
                    whether it has appeared in a breach, not whether it is a good password.</p>
                <div class="pswdsafe__form">
                    <label class="pswdsafe__field">
                        <span class="pswdsafe__label">PASSWORD OR STRING</span>
                        <input id="pswdsafe-input" type="password" autocomplete="off" autocapitalize="off"
                            autocorrect="off" spellcheck="false" placeholder="Never leaves this page">
                    </label>
                    <button type="button" class="pswdsafe__reveal" aria-pressed="false">SHOW</button>
                    <button type="button" class="pswdsafe__check">CHECK</button>
                </div>
                <p class="pswdsafe__status" id="pswdsafe-status" role="status"></p>
                <div class="pswdsafe__result" id="pswdsafe-result"></div>
                <details class="pswdsafe__deeper">
                    <summary>DIG DEEPER — see the whole hash, or check one you already have</summary>
                    <div class="pswdsafe__deeper-body">
                        <p>The hash below is computed in this tab and never sent whole. Turn on hash mode to
                            paste a forty-character SHA-1 instead of a string: it is checked the same way, by
                            sending five of its characters.</p>
                        <button type="button" class="pswdsafe__hashmode" aria-pressed="false">CHECK A HASH INSTEAD</button>
                        <p class="pswdsafe__note" id="pswdsafe-note"></p>
                        <p class="pswdsafe__note">Breach <em>names</em> exist for accounts, not passwords:
                            <a href="https://haveibeenpwned.com/" target="_blank" rel="noopener noreferrer"
                                referrerpolicy="no-referrer">haveibeenpwned.com</a> lists them for an email
                            address, on their own site.</p>
                    </div>
                </details>
                <p class="pswdsafe__hint">The string is wiped when you leave this view. Nothing is stored, and
                    nothing is logged.</p>
            </div>`;
        return section;
    }

    function renderPanel() {
        const panel = document.getElementById('info-panel');
        if (!panel) return;
        panel.innerHTML = `
            <div class="pswdsafe-panel">
                <p class="pswdsafe-panel__lede">One question, answered by the only public service that can
                    answer it without seeing your password: has this string appeared in a breach?</p>
                <h4 class="pswdsafe-panel__heading">Why Have I Been Pwned</h4>
                <ul class="pswdsafe-panel__list">
                    <li>The largest public corpus of breached passwords, run by Troy Hunt, and the source
                        behind the "compromised password" checks in several password managers.</li>
                    <li><strong>k-anonymity:</strong> the hash is computed here and only its first five
                        characters are sent. The service replies with every hash under that prefix —
                        thousands — and the comparison happens in this tab.</li>
                    <li>No account, no key, no tracker on the request.</li>
                </ul>
                <h4 class="pswdsafe-panel__heading">What it cannot tell you</h4>
                <ul class="pswdsafe-panel__list">
                    <li>"Not found" means not seen in a known breach — it is not a guarantee.</li>
                    <li>A password can be weak and still be absent from every breach list.</li>
                    <li>If the string is one you actually use, your password manager's own check is the
                        safer place to test it: a page can only be trusted as far as the tab it runs in.</li>
                </ul>
                <p class="pswdsafe-panel__hint">The request is made with padding, so two different lookups
                    look alike on the wire.</p>
            </div>`;
        panel.hidden = false;
        panel.classList.add('active');
    }

    function clearPanel() {
        const panel = document.getElementById('info-panel');
        if (!panel) return;
        if (panel.querySelector('.pswdsafe-panel')) {
            panel.classList.remove('active');
            panel.querySelector('.pswdsafe-panel').remove();
        }
    }

    // Every one of these runs from close(), and close() is called by renderBrain() before the board is
    // drawn — including on the very first paint, when the shell does not exist yet. Touching a null
    // statusLine there threw, and a throw inside renderBrain leaves the board empty for the reader.
    function setStatus(text, level = '') {
        if (!statusLine) return;
        statusLine.textContent = text;
        if (level) statusLine.dataset.level = level; else delete statusLine.dataset.level;
    }

    function wipe() {
        if (field) { field.value = ''; field.type = 'password'; }
        if (resultBox) resultBox.innerHTML = '';
        if (statusLine) { statusLine.textContent = ''; delete statusLine.dataset.level; }
        state.revealed = false;
        if (revealButton) { revealButton.textContent = 'SHOW'; revealButton.setAttribute('aria-pressed', 'false'); }
        if (hashModeButton) { hashModeButton.textContent = 'CHECK A HASH INSTEAD'; hashModeButton.setAttribute('aria-pressed', 'false'); }
        if (fieldLabel) fieldLabel.textContent = 'PASSWORD OR STRING';
        if (field) field.placeholder = 'Never leaves this page';
        state.hashMode = false;
    }

    async function check() {
        if (state.busy) return;
        const value = field ? field.value : '';
        if (!value) { setStatus('Nothing to check.', 'warn'); return; }
        state.busy = true;
        checkButton.disabled = true;
        setStatus('Hashing in this tab…');
        try {
            let hash;
            if (state.hashMode) {
                hash = normaliseHash(value);
                if (!hash) {
                    setStatus('That is not a forty-character SHA-1 hash.', 'warn');
                    resultBox.innerHTML = '';
                    return;
                }
            } else {
                hash = await sha1Hex(value);
            }
            const { prefix, suffix } = splitHash(hash);
            setStatus(`Asking the range API about ${prefix}…`);
            let response;
            try {
                response = await fetch(RANGE_BASE + prefix, { headers: requestHeaders() });
            } catch {
                // A content blocker answers this with a TypeError ("Failed to fetch") and the browser
                // console shows ERR_BLOCKED_BY_CLIENT. Nothing was sent, so nothing is concluded — and the
                // reader gets the prefix and the address so the check can still be done by hand.
                blocked(prefix, suffix, navigator.onLine !== false);
                return;
            }
            if (!response.ok) {
                setStatus(`The service answered ${response.status}. Nothing was concluded.`, 'warn');
                resultBox.innerHTML = '';
                return;
            }
            const body = await response.text();
            const hits = parseRange(body);
            const result = lookup(hits, suffix);
            const judge = verdict(result);
            setStatus(judge.label, judge.level);
            resultBox.innerHTML = `
                <div class="pswdsafe__report" data-level="${judge.level}">
                    ${result.found
                        ? `<p class="pswdsafe__count"><strong>${escape(formatCount(result.count))}</strong>
                             appearance${result.count === 1 ? '' : 's'} in the Pwned Passwords corpus.</p>
                           <p class="pswdsafe__advice">Treat it as burned: change it wherever it is used, and do
                             not reuse it. Attackers try these lists first.</p>`
                        : `<p class="pswdsafe__count">No appearance in the corpus. That is not a verdict on its
                             strength — only that this string has not been seen in a known breach.</p>`}
                    <dl class="pswdsafe__facts">
                        <dt>sent</dt><dd><code>${escape(prefix)}</code> — five characters, nothing else</dd>
                        <dt>answered</dt><dd>${hits.size} hashes under that prefix (${Math.round(body.length / 1024)} kB)</dd>
                        <dt>compared</dt><dd>in this tab</dd>
                        <dt>full hash</dt><dd>
                            <code class="pswdsafe__hash" data-hash="${escape(hash)}">${escape(hash)}</code>
                            <span class="pswdsafe__hashactions">
                                <button type="button" class="pswdsafe__copy" data-hash="${escape(hash)}">COPY</button>
                                <button type="button" class="pswdsafe__usehash" data-hash="${escape(hash)}">PUT IN FIELD</button>
                            </span>
                        </dd>
                    </dl>
                    <p class="pswdsafe__leaves">${escape(whatLeaves(prefix))}</p>
                </div>`;
        } catch (error) {
            setStatus(error && error.message ? error.message : 'The check could not be completed.', 'warn');
            resultBox.innerHTML = '';
        } finally {
            state.busy = false;
            checkButton.disabled = false;
        }
    }

    /** The failure state: what happened, why, and the two values needed to finish by hand. */
    function blocked(prefix, suffix, online) {
        setStatus(online ? 'Blocked before it left the browser — nothing was concluded.' : 'Offline — nothing was concluded.', 'warn');
        resultBox.innerHTML = `
            <div class="pswdsafe__report" data-level="blocked">
                <p class="pswdsafe__count">${escape(failureAdvice({ online }))}</p>
                <dl class="pswdsafe__facts">
                    <dt>prefix</dt><dd><code>${escape(prefix)}</code></dd>
                    <dt>suffix</dt><dd><code>${escape(suffix)}</code></dd>
                    <dt>address</dt><dd><a href="${escape(rangeUrl(prefix))}" rel="noopener noreferrer" target="_blank"
                        referrerpolicy="no-referrer">${escape(rangeUrl(prefix))}</a></dd>
                </dl>
                <p class="pswdsafe__leaves">Open that address in any tab and search the answer for the suffix
                    above. Those two values are the hash of what you typed, not the string itself. Normally only
                    the first five of its forty characters are ever sent; here, none were.</p>
            </div>`;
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
            revealButton = root.querySelector('.pswdsafe__reveal');
            resultBox.addEventListener('click', async event => {
                const copy = event.target.closest('.pswdsafe__copy');
                const use = event.target.closest('.pswdsafe__usehash');
                if (copy) {
                    const value = copy.dataset.hash || '';
                    try {
                        await navigator.clipboard.writeText(value);
                        copy.textContent = 'COPIED';
                    } catch {
                        // no clipboard permission: select the hash on screen so it can still be taken
                        const node = resultBox.querySelector('.pswdsafe__hash');
                        if (node) {
                            const range = document.createRange();
                            range.selectNodeContents(node);
                            const selection = global.getSelection();
                            selection.removeAllRanges();
                            selection.addRange(range);
                        }
                        copy.textContent = 'SELECTED — COPY IT';
                    }
                    setTimeout(() => { copy.textContent = 'COPY'; }, 2400);
                    return;
                }
                if (use) {
                    if (!state.hashMode) hashModeButton.click();      // read the value as a hash from now on
                    field.value = use.dataset.hash || '';
                    field.type = 'text';
                    field.focus();
                    field.setSelectionRange(0, field.value.length);   // ready to copy or replace
                }
            });
            hashModeButton = root.querySelector('.pswdsafe__hashmode');
            noteLine = root.querySelector('#pswdsafe-note');
            fieldLabel = root.querySelector('.pswdsafe__label');
            noteLine.textContent = attributionNote();
            hashModeButton.addEventListener('click', () => {
                state.hashMode = !state.hashMode;
                hashModeButton.setAttribute('aria-pressed', String(state.hashMode));
                hashModeButton.textContent = state.hashMode ? 'CHECK A STRING INSTEAD' : 'CHECK A HASH INSTEAD';
                fieldLabel.textContent = state.hashMode ? 'FORTY-CHARACTER SHA-1' : 'PASSWORD OR STRING';
                field.placeholder = state.hashMode ? 'Paste the hash' : 'Never leaves this page';
                field.type = state.hashMode ? 'text' : 'password';
                // the mode changes how the value is read, so the value stays exactly as typed
                field.focus();
                field.setSelectionRange(field.value.length, field.value.length);
            });
            root.querySelector('.pswdsafe__back').addEventListener('click', () => (global.goBack ? global.goBack() : close()));
            checkButton.addEventListener('click', check);
            field.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); check(); } });
            revealButton.addEventListener('click', () => {
                state.revealed = !state.revealed;
                field.type = state.revealed ? 'text' : 'password';
                revealButton.textContent = state.revealed ? 'HIDE' : 'SHOW';
                revealButton.setAttribute('aria-pressed', String(state.revealed));
            });
        }
        return true;
    }

    function open() {
        if (!ensureShell()) return;
        state.open = true;
        root.hidden = false;
        container()?.classList.add('has-pswdsafe');
        renderPanel();
        for (const cube of container().querySelectorAll('.back-button')) {
            cube.dataset.pswdsafeHidden = cube.style.display || '';
            cube.style.display = 'none';
        }
        wipe();
        field?.focus();
    }

    function close() {
        state.open = false;
        if (root) wipe();                         // the string does not survive the view
        if (root) root.hidden = true;
        container()?.classList.remove('has-pswdsafe');
        clearPanel();
        for (const cube of container() ? container().querySelectorAll('.back-button[data-pswdsafe-hidden]') : []) {
            cube.style.display = cube.dataset.pswdsafeHidden || '';
            delete cube.dataset.pswdsafeHidden;
        }
    }

    global.pswdSafeView = { open, close, isOpen: () => state.open, wipe };
})(window);
