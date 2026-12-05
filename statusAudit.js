// RELAY HONESTY — ask every relay for one author's NIP-38 statuses, show which of them kept a promise they
// should not have broken, and let the reader send the deletion (NIP-09) or the clear (a fresh empty kind
// 30315 at the same address) from the page.
//
// Rules this view follows:
//   * Relay data is untrusted text: it reaches the DOM through textContent, never innerHTML.
//   * No key ever enters this page. Signing happens in the reader's own signer — a NIP-07 extension, or
//     Amber over NIP-55 with the clipboard return. The unsigned template is public data; the signature comes
//     back as text and is never stored beyond the publish.
//   * Verification of the signature itself is the relay's job: this view insists on an `OK true` from at
//     least one relay before it claims anything was deleted, which is exactly the proof that the event was
//     signed by the author and accepted.

import {
    DEFAULT_RELAYS, parseRelayList, buildRequest, auditStatuses, describeAudit, buildDeletionEvent,
    buildClearEvent, variantLine, isHexKey,
} from './statusAuditModel.mjs';
import { decodeEntity } from './keytoolModel.mjs';

(function initStatusAudit(global) {
    const QUERY_TIMEOUT = 9000;
    const PUBLISH_TIMEOUT = 8000;
    const CLIPBOARD_POLL = 500;
    const CLIPBOARD_DEADLINE = 120000;

    let container = null;
    let root = null;
    let pubkeyEl = null;
    let relaysEl = null;
    let askEl = null;
    let summaryEl = null;
    let listEl = null;
    let actEl = null;
    let signerEl = null;
    let pasteEl = null;

    let state = {
        open: false,
        busy: false,
        pubkey: '',
        relays: DEFAULT_RELAYS.slice(),
        audit: null,
        answers: [],
        selected: new Set(),
        signer: 'idle',            // idle | waiting | ready | error
        message: '',
        report: '',                // what the relays answered to a write; survives the automatic re-query
        error: '',
    };

    let pending = null;            // { template, resolve, reject, sentinel, timer, poll }
    let clipboardTimer = null;

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function nowSeconds() {
        return Math.floor(Date.now() / 1000);
    }

    function shortId(id) {
        return typeof id === 'string' ? `${id.slice(0, 10)}…` : '';
    }

    function when(seconds) {
        if (!seconds) return '';
        const date = new Date(seconds * 1000);
        return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    }

    // ---- identity -----------------------------------------------------------------------------------

    function readPubkey(raw) {
        const text = String(raw || '').trim();
        if (isHexKey(text)) return text.toLowerCase();
        if (!text) throw new Error('Paste your npub, nprofile or 64-character public key first.');
        const entity = decodeEntity(text);
        const hex = entity.pubkey || (entity.hrp === 'npub' ? entity.hex : null)
            || (entity.hrp === 'nprofile' ? entity.pubkey : null);
        if (!hex || !isHexKey(hex)) throw new Error('That identifier carries no public key.');
        return hex.toLowerCase();
    }

    // ---- relay traffic ------------------------------------------------------------------------------

    function openSocket(url, onOpen, onMessage, onSettle) {
        let socket = null;
        let settled = false;
        const settle = (error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try { socket?.close(); } catch { /* already closed */ }
            onSettle(error || null);
        };
        let timer = null;
        try {
            socket = new WebSocket(url);
        } catch {
            onSettle('not a usable address');
            return;
        }
        timer = setTimeout(() => settle('no answer in time'), QUERY_TIMEOUT);
        socket.onopen = () => { try { onOpen(socket); } catch { settle('the request could not be sent'); } };
        socket.onmessage = (message) => {
            let parsed;
            try { parsed = JSON.parse(message.data); } catch { return; }
            if (parsed[0] === 'EOSE') return settle(null);
            if (parsed[0] === 'CLOSED') return settle(`relay closed the request${parsed[2] ? `: ${parsed[2]}` : ''}`);
            onMessage(parsed);
        };
        socket.onerror = () => settle('could not connect');
        socket.onclose = () => settle(null);
    }

    function askRelay(url, request) {
        return new Promise(resolve => {
            const events = [];
            openSocket(
                url,
                socket => socket.send(JSON.stringify(request)),
                message => { if (message[0] === 'EVENT' && message[2]) events.push(message[2]); },
                error => resolve({ url, events, error }),
            );
        });
    }

    function publishOne(url, event) {
        return new Promise(resolve => {
            let answered = false;
            openSocket(
                url,
                socket => socket.send(JSON.stringify(['EVENT', event])),
                message => {
                    if (message[0] === 'OK' && message[1] === event.id) {
                        answered = true;
                        resolve({ url, ok: message[2] === true, note: message[3] || '' });
                    }
                },
                error => { if (!answered) resolve({ url, ok: false, note: error || 'no answer from the relay' }); },
            );
            setTimeout(() => { if (!answered) resolve({ url, ok: false, note: 'the relay did not confirm in time' }); }, PUBLISH_TIMEOUT);
        });
    }

    // ---- signing ------------------------------------------------------------------------------------

    function signerAvailable() {
        return !!global.nostr?.signEvent;
    }

    function amberUri(template) {
        const payload = encodeURIComponent(JSON.stringify(template));
        return `nostrsigner:${payload}?type=sign_event&appName=domen.si&returnType=event&compressionType=none`;
    }

    function acceptSigned(template, text) {
        if (typeof text !== 'string' || !text.trim()) return null;
        let event;
        try { event = JSON.parse(text); } catch { return null; }
        if (!event || typeof event !== 'object') return null;
        if (!/^[0-9a-f]{128}$/i.test(String(event.sig || ''))) return null;
        if (String(event.pubkey || '').toLowerCase() !== template.pubkey.toLowerCase()) return null;
        if (Number(event.kind) !== Number(template.kind)) return null;
        if (Math.abs(Number(event.created_at) - Number(template.created_at)) > 900) return null;
        const wanted = JSON.stringify(template.tags);
        if (JSON.stringify(event.tags) !== wanted) return null;
        return event;
    }

    function finishPending(text) {
        if (!pending) return false;
        const event = acceptSigned(pending.template, text);
        if (!event) return false;
        const { resolve } = pending;
        clearPending();
        resolve(event);
        return true;
    }

    function clearPending() {
        if (pending?.timer) clearTimeout(pending.timer);
        if (clipboardTimer) clearInterval(clipboardTimer);
        clipboardTimer = null;
        pending = null;
        state.signer = 'idle';
    }

    async function readClipboard() {
        try {
            return await global.navigator?.clipboard?.readText?.();
        } catch {
            return null;
        }
    }

    async function signTemplate(template) {
        if (signerAvailable()) {
            try {
                const event = await global.nostr.signEvent(template);
                if (event?.sig) return event;
            } catch (error) {
                throw new Error(`the extension refused: ${error?.message || 'no reason given'}`);
            }
        }
        return await signWithAmber(template);
    }

    function signWithAmber(template) {
        return new Promise((resolve, reject) => {
            clearPending();
            const sentinel = `domen.si ${Math.random().toString(36).slice(2)}${Date.now()}`;
            pending = { template, resolve, reject, sentinel, timer: null, poll: null };
            state.signer = 'waiting';
            state.error = '';
            state.message = 'Waiting for the signature. Approve in the signer, then come back — or paste what it copied into the box below.';
            paint();

            // The hand-off is written before it is used, so a paste from an earlier action cannot be
            // mistaken for this answer.
            global.navigator?.clipboard?.writeText?.(sentinel).catch(() => {});

            clipboardTimer = setInterval(async () => {
                if (!pending) return;
                const text = await readClipboard();
                if (!text || text === pending.sentinel) return;
                if (finishPending(text)) paint();
            }, CLIPBOARD_POLL);

            pending.timer = setTimeout(() => {
                if (!pending) return;
                const { reject: fail } = pending;
                clearPending();
                state.signer = 'error';
                state.error = 'No signature came back. Paste what the signer copied into the box below, or press the button again.';
                paint();
                fail(new Error('signing timed out'));
            }, CLIPBOARD_DEADLINE);

            try {
                global.location.assign(amberUri(template));
            } catch {
                state.signer = 'error';
                state.error = 'The signer could not be opened. Paste a signed event into the box below instead.';
                paint();
            }
        });
    }

    // ---- actions ------------------------------------------------------------------------------------

    async function ask({ keepReport = false } = {}) {
        if (state.busy) return;
        state.busy = true;
        state.error = '';
        state.message = '';
        if (!keepReport) state.report = '';
        state.audit = null;
        state.answers = [];
        state.selected = new Set();
        try {
            state.pubkey = readPubkey(pubkeyEl?.value);
            state.relays = parseRelayList(relaysEl?.value);
            if (!state.relays.length) throw new Error('Add at least one relay address.');
            paint();
            const answers = await Promise.all(state.relays.map(url => askRelay(
                url, buildRequest(`status-${Math.random().toString(36).slice(2, 10)}`, state.pubkey))));
            state.answers = answers;
            const eventsByRelay = {};
            for (const answer of answers) eventsByRelay[answer.url] = answer.events;
            state.audit = auditStatuses(eventsByRelay, { now: nowSeconds(), pubkey: state.pubkey });
            const silent = answers.filter(answer => answer.error);
            state.message = silent.length
                ? `${answers.length - silent.length} of ${answers.length} relays answered. ${silent.map(a => `${a.url.replace(/^wss:\/\//, '')} (${a.error})`).join(', ')}`
                : '';
        } catch (error) {
            state.error = error?.message || String(error);
        } finally {
            state.busy = false;
            paint();
        }
    }

    function selectedVariants() {
        if (!state.audit) return [];
        const out = [];
        for (const group of state.audit.groups) {
            for (const variant of group.variants) {
                if (state.selected.has(variant.id)) out.push(variant);
            }
        }
        return out;
    }

    async function deletionFromSelection() {
        const variants = selectedVariants();
        if (!variants.length) {
            state.error = 'Tick at least one status to delete.';
            paint();
            return;
        }
        await sendAndReport(buildDeletionEvent({ pubkey: state.pubkey, variants, reason: 'removed from domen.si' }));
    }

    async function clearGroup(group) {
        await sendAndReport(buildClearEvent({ pubkey: state.pubkey, identifier: group.identifier }));
    }

    async function sendAndReport(template) {
        if (state.busy) return;
        state.busy = true;
        state.error = '';
        try {
            paint();
            const signed = await signTemplate(template);
            const targets = state.relays.slice();
            const results = await Promise.all(targets.map(url => publishOne(url, signed)));
            const accepted = results.filter(result => result.ok);
            const refused = results.filter(result => !result.ok);
            if (!accepted.length) {
                state.error = `No relay accepted it. ${refused.map(r => `${r.url.replace(/^wss:\/\//, '')}: ${r.note || 'refused'}`).join(' · ')}`;
            } else {
                // The relay's own OK is the proof the event was signed by this key and accepted: report it
                // as a separate line, because the automatic re-query below clears the live message.
                state.report = `Accepted by ${accepted.length} of ${targets.length} relays (${accepted.map(r => r.url.replace(/^wss:\/\//, '')).join(', ')}).`
                    + (refused.length ? ` Refused by ${refused.map(r => `${r.url.replace(/^wss:\/\//, '')}: ${r.note || 'refused'}`).join(' · ')}` : '');
            }
        } catch (error) {
            state.error = error?.message || String(error);
        } finally {
            state.busy = false;
            state.selected = new Set();
            paint();
            if (state.report) await ask({ keepReport: true });
        }
    }

    // ---- rendering ----------------------------------------------------------------------------------

    function buildShell() {
        container = document.getElementById('brain-container');
        if (!container) return false;
        // The board clears this container whenever it re-renders, which takes the shell with it. A kept
        // reference then points at a detached node, `open()` unhides something nobody can see, and the
        // cube looks dead. Same guard as every other view here: the shell counts only while the container
        // still contains it.
        if (root && container.contains(root)) return true;
        if (root) {
            root = null;
            pubkeyEl = relaysEl = askEl = summaryEl = listEl = actEl = signerEl = pasteEl = null;
        }
        root = element('div', 'statusaudit-view');
        root.hidden = true;

        const head = element('div', 'statusaudit-head');
        head.append(element('div', 'statusaudit-title', 'RELAY HONESTY'));
        head.append(element('div', 'statusaudit-lead',
            'Ask every relay what status it still serves for one key. A status is kind 30315: one address per “d” tag, newest wins, and a relay that keeps an older copy, keeps a deleted event or keeps one past its expiration tag is the relay to stop using.'));
        root.append(head);

        const fields = element('div', 'statusaudit-fields');
        pubkeyEl = element('input', 'statusaudit-input');
        pubkeyEl.type = 'text';
        pubkeyEl.spellcheck = false;
        pubkeyEl.placeholder = 'npub1… or 64 hex characters';
        const pubkeyLabel = element('label', 'statusaudit-label', 'PUBLIC KEY');
        pubkeyLabel.append(pubkeyEl);
        fields.append(pubkeyLabel);

        relaysEl = element('textarea', 'statusaudit-input statusaudit-relays');
        relaysEl.rows = 4;
        relaysEl.spellcheck = false;
        relaysEl.value = state.relays.join('\n');
        const relaysLabel = element('label', 'statusaudit-label', 'RELAYS — ONE PER LINE');
        relaysLabel.append(relaysEl);
        fields.append(relaysLabel);
        root.append(fields);

        askEl = element('button', 'statusaudit-go', 'ASK RELAYS');
        askEl.type = 'button';
        askEl.addEventListener('click', () => { ask(); });
        root.append(askEl);

        summaryEl = element('div', 'statusaudit-summary');
        root.append(summaryEl);

        listEl = element('div', 'statusaudit-list');
        root.append(listEl);

        actEl = element('div', 'statusaudit-actions');
        root.append(actEl);

        const signer = element('div', 'statusaudit-signer');
        signer.append(element('div', 'statusaudit-label', 'SIGNING'));
        signerEl = element('div', 'statusaudit-note');
        signer.append(signerEl);
        pasteEl = element('textarea', 'statusaudit-input statusaudit-paste');
        pasteEl.rows = 3;
        pasteEl.spellcheck = false;
        pasteEl.placeholder = 'Paste the signed event the signer copied, if the button does not pick it up.';
        signer.append(pasteEl);
        const pasteGo = element('button', 'statusaudit-small', 'USE PASTED EVENT');
        pasteGo.type = 'button';
        pasteGo.addEventListener('click', () => {
            const text = pasteEl?.value || '';
            if (!finishPending(text)) {
                state.error = 'That is not a signed event for this request.';
            } else {
                state.error = '';
            }
            pasteEl.value = '';
            paint();
        });
        signer.append(pasteGo);
        root.append(signer);

        root.append(element('div', 'statusaudit-foot',
            'Nothing here needs your private key: the page builds an unsigned event, your signer signs it, and the relays’ own answer is the proof it was accepted.'));

        container.append(root);
        return true;
    }

    function flag(text, kind) {
        return element('span', `statusaudit-flag statusaudit-flag--${kind}`, text);
    }

    function paintGroups() {
        if (!listEl) return;
        listEl.textContent = '';
        if (!state.audit) return;
        if (!state.audit.groups.length) {
            listEl.append(element('div', 'statusaudit-empty', 'No status came back from the relays that answered.'));
            return;
        }
        for (const group of state.audit.groups) {
            const card = element('div', 'statusaudit-card');
            const head = element('div', 'statusaudit-card-head');
            head.append(element('span', 'statusaudit-d', `d=${group.identifier || '(empty)'}`));
            const chips = element('span', 'statusaudit-chips');
            if (group.flags.expired) chips.append(flag('PAST EXPIRY', 'bad'));
            if (group.flags.deleted) chips.append(flag('DELETED, STILL SERVED', 'bad'));
            if (group.flags.skew) chips.append(flag('OLD COPY KEPT', 'bad'));
            if (group.flags.versions && !group.flags.skew) chips.append(flag('SEVERAL VERSIONS', 'warn'));
            if (group.flags.empty) chips.append(flag('EMPTY', 'calm'));
            if (!chips.childNodes.length) chips.append(flag('CLEAN', 'good'));
            head.append(chips);
            card.append(head);

            const newest = group.newest;
            const content = element('div', 'statusaudit-content', newest && newest.content.trim() ? newest.content : '(no text — this status is cleared)');
            card.append(content);

            for (const variant of group.variants) {
                const row = element('label', 'statusaudit-variant');
                const tick = element('input', 'statusaudit-tick');
                tick.type = 'checkbox';
                tick.checked = state.selected.has(variant.id);
                tick.addEventListener('change', () => {
                    if (tick.checked) state.selected.add(variant.id);
                    else state.selected.delete(variant.id);
                    paintActions();
                });
                row.append(tick);
                const body = element('span', 'statusaudit-variant-body');
                body.append(element('span', 'statusaudit-variant-id', shortId(variant.id)));
                body.append(element('span', 'statusaudit-variant-when', when(variant.created_at)));
                body.append(element('span', 'statusaudit-variant-note', variantLine(variant)));
                body.append(element('span', 'statusaudit-variant-on', variant.relays.map(url => url.replace(/^wss:\/\//, '')).join(', ')));
                row.append(body);
                card.append(row);
            }

            if (group.flags.skew && group.skewRelays.length) {
                card.append(element('div', 'statusaudit-hint',
                    `Keeps an older copy instead of the newest one: ${group.skewRelays.map(url => url.replace(/^wss:\/\//, '')).join(', ')}.`));
            }
            if (group.flags.deleted) {
                const withReceipt = group.deletionRelays.map(url => url.replace(/^wss:\/\//, '')).join(', ') || 'none';
                card.append(element('div', 'statusaudit-hint', `Deletion receipt held by: ${withReceipt}.`));
            }
            if (group.flags.expired) {
                card.append(element('div', 'statusaudit-hint',
                    `Expired ${when(group.newest.expiration)} and still served — that relay does not honour expiration.`));
            }

            const clear = element('button', 'statusaudit-small', 'CLEAR THIS STATUS');
            clear.type = 'button';
            clear.addEventListener('click', () => { clearGroup(group); });
            card.append(clear);
            listEl.append(card);
        }
    }

    function paintActions() {
        if (!actEl) return;
        actEl.textContent = '';
        if (!state.audit) return;
        const count = state.selected.size;
        const del = element('button', 'statusaudit-go statusaudit-delete', count ? `DELETE ${count} SELECTED` : 'DELETE SELECTED');
        del.type = 'button';
        del.disabled = count === 0 || state.busy;
        del.addEventListener('click', () => { deletionFromSelection(); });
        actEl.append(del);
        actEl.append(element('span', 'statusaudit-hint',
            'The deletion is a kind 5 naming the event ids and the address; the clear is a fresh empty status, which works even where deletions are ignored.'));
    }

    function paint() {
        if (!root) return;
        if (askEl) {
            askEl.disabled = state.busy;
            askEl.textContent = state.busy ? 'ASKING…' : 'ASK RELAYS';
        }
        if (summaryEl) {
            summaryEl.textContent = '';
            if (state.error) summaryEl.append(element('div', 'statusaudit-error', state.error));
            if (state.message) summaryEl.append(element('div', 'statusaudit-note', state.message));
            if (state.report) summaryEl.append(element('div', 'statusaudit-report', state.report));
            if (state.audit) summaryEl.append(element('div', 'statusaudit-count', describeAudit(state.audit)));
        }
        paintGroups();
        paintActions();
        if (signerEl) {
            signerEl.textContent = signerAvailable()
                ? 'A signing extension is present, so the button below asks it directly.'
                : 'No extension here, so signing hands over to Amber and comes back through the clipboard. Every step names itself.';
            if (state.signer === 'waiting') signerEl.textContent = 'Waiting for the signature — approve it, then return to this page.';
            if (state.signer === 'error') signerEl.textContent = 'Signing did not complete. Paste what the signer copied into the box, or try again.';
        }
        if (pubkeyEl && !pubkeyEl.value && state.pubkey) pubkeyEl.value = state.pubkey;
        if (relaysEl && !relaysEl.value) relaysEl.value = state.relays.join('\n');
    }

    function open() {
        if (!buildShell()) return;
        root.hidden = false;
        container.classList.add('has-statusaudit');
        state.open = true;
        paint();
        pubkeyEl?.focus?.();
    }

    function closeView() {
        clearPending();
        state.selected = new Set();
        if (pasteEl) pasteEl.value = '';
        container = container || document.getElementById('brain-container');
        container?.classList.remove('has-statusaudit');
        if (root) root.hidden = true;
        state.open = false;
    }

    global.statusAuditView = {
        open,
        close: closeView,
        isOpen: () => state.open,
        // for tests: feed the view what the relays would have returned, without a socket
        audit: (eventsByRelay, options = {}) => {
            state.audit = auditStatuses(eventsByRelay, { now: options.now || nowSeconds(), pubkey: options.pubkey || state.pubkey });
            paint();
            return state.audit;
        },
        state: () => ({ ...state, audit: state.audit, selected: Array.from(state.selected) }),
        acceptSigned,
        amberUri,
    };
})(window);
