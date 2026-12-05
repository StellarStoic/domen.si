// RELAY HONESTY — read what the relays say about the events you own, then change them.
//
// Five things are managed here, all of them replaceable or addressable, so a write is a whole-list
// replacement and the current version is read first:
//
//   STATUS   NIP-38 kind 30315 — every version of every `d` slot, which relay kept an old one, which kept
//            one past its expiration tag (NIP-40), and which kept one you deleted (NIP-09)
//   WRITE    a new status, with an optional expiry — a now-playing status wants one, a permanent one must not
//   RELAYS   NIP-65 kind 10002 — your relay list, one entry per relay with read/write markers
//   MUTE     NIP-51 kind 10000 — your mute list, rebuilt whole so nothing is unmuted by accident
//   DELETE   NIP-09 kind 5 — any event id or any address, not just statuses
//
// Signing never happens on this page. A NIP-07 extension is the path it prefers, and the extension's own key
// is offered as the public key so nothing has to be pasted. Without an extension the request hands over to
// Amber (NIP-55) and returns through the clipboard, with a paste box because Chrome grants clipboard reads
// per origin and that door can be refused. Relay data is untrusted text and reaches the DOM only through
// textContent. A write counts as done only when a relay answers `OK true` — that answer is also the proof
// the event was signed by the key.

import {
    DEFAULT_RELAYS, parseRelayList, buildRequest as buildStatusRequest, auditStatuses, describeAudit,
    buildDeletionEvent, buildClearEvent, variantLine, isHexKey,
} from './statusAuditModel.mjs';
import {
    KIND_RELAY_LIST, KIND_MUTE_LIST, auditReplaceable, describeReplaceable, parseRelayList as parseRelayEvent,
    buildRelayListEvent, parseMuteList, buildMuteListEvent, withoutMutePubkey, buildStatusEvent,
    buildDeletionFor,
} from './nostrManageModel.mjs';
import { decodeEntity } from './keytoolModel.mjs';

(function initStatusAudit(global) {
    const QUERY_TIMEOUT = 9000;
    const PUBLISH_TIMEOUT = 8000;
    const CLIPBOARD_POLL = 500;
    const CLIPBOARD_DEADLINE = 120000;

    const TABS = [
        ['status', 'STATUS'],
        ['write', 'WRITE STATUS'],
        ['relays', 'RELAY LIST'],
        ['mute', 'MUTE LIST'],
        ['delete', 'DELETE'],
    ];

    let container = null;
    let root = null;
    let pubkeyEl = null;
    let relaysEl = null;
    let askEl = null;
    let summaryEl = null;
    let tabBarEl = null;
    let bodyEl = null;
    let signerEl = null;
    let pasteEl = null;

    let state = {
        open: false,
        busy: false,
        tab: 'status',
        pubkey: '',
        relays: DEFAULT_RELAYS.slice(),
        answers: [],
        audit: null,                 // NIP-38 statuses
        relayAudit: null,            // kind 10002
        muteAudit: null,             // kind 10000
        selected: new Set(),
        drafts: {
            statusText: '',
            statusSlot: 'general',
            statusExpiry: 0,
            relayEntries: [],
            mute: null,
            newRelay: '',
            newMute: '',
            deleteText: '',
            deleteReason: '',
        },
        signer: { mode: 'unknown', note: '' },
        message: '',
        report: '',                  // the relays' answer to a write; survives the automatic re-read
        error: '',
    };

    let pending = null;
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

    function when(seconds) {
        if (!seconds) return '';
        return new Date(seconds * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    }

    function shortId(id) {
        return typeof id === 'string' ? `${id.slice(0, 10)}…` : '';
    }

    function bare(url) {
        return String(url || '').replace(/^wss?:\/\//, '');
    }

    // ---- identity and signer -------------------------------------------------------------------------

    function readPubkey(raw) {
        const text = String(raw || '').trim();
        if (isHexKey(text)) return text.toLowerCase();
        if (!text) throw new Error('Paste an npub, or press the button that reads the key from your signer.');
        const entity = decodeEntity(text);
        const hex = entity.pubkey || (entity.hrp === 'npub' ? entity.hex : null);
        if (!hex || !isHexKey(hex)) throw new Error('That identifier carries no public key.');
        return hex.toLowerCase();
    }

    function signerAvailable() {
        return !!global.nostr?.signEvent;
    }

    async function askSignerForPubkey() {
        if (!signerAvailable()) {
            state.signer = { mode: 'amber', note: 'No extension in this browser, so signing hands over to Amber.' };
            paint();
            return;
        }
        try {
            const key = await global.nostr.getPublicKey?.();
            if (key && isHexKey(key)) {
                state.signer = { mode: 'extension', note: 'The extension answered with its public key.' };
                state.pubkey = String(key).toLowerCase();
                if (pubkeyEl) pubkeyEl.value = state.pubkey;
            } else {
                state.signer = { mode: 'extension', note: 'The extension returned no public key — paste it instead.' };
            }
        } catch (error) {
            state.signer = { mode: 'extension', note: `The extension refused: ${error?.message || 'no reason given'}` };
        }
        paint();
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
        if (String(event.pubkey || '').toLowerCase() !== String(template.pubkey).toLowerCase()) return null;
        if (Number(event.kind) !== Number(template.kind)) return null;
        if (Math.abs(Number(event.created_at) - Number(template.created_at)) > 900) return null;
        if (JSON.stringify(event.tags) !== JSON.stringify(template.tags)) return null;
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
        state.signer = { mode: signerAvailable() ? 'extension' : 'amber', note: state.signer.note };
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
                throw new Error('the extension returned no signature');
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
            pending = { template, resolve, reject, sentinel, timer: null };
            state.signer = { mode: 'waiting', note: 'Waiting for the signature — approve it, then return to this page.' };
            state.message = 'Or paste what the signer copied into the box at the bottom.';
            paint();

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
                state.signer = { mode: 'amber', note: 'No signature came back.' };
                state.error = 'No signature came back. Paste what the signer copied into the box at the bottom, or press again.';
                paint();
                fail(new Error('signing timed out'));
            }, CLIPBOARD_DEADLINE);

            try {
                global.location.assign(amberUri(template));
            } catch {
                state.signer = { mode: 'amber', note: 'The signer could not be opened.' };
                state.error = 'The signer could not be opened. Paste a signed event into the box at the bottom instead.';
                paint();
            }
        });
    }

    // ---- relay traffic -------------------------------------------------------------------------------

    function openSocket(url, onOpen, onMessage, onSettle) {
        let socket = null;
        let settled = false;
        let timer = null;
        const settle = (error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try { socket?.close(); } catch { /* already closed */ }
            onSettle(error || null);
        };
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

    /**
     * One subscription carrying every filter: statuses, deletions, the relay list and the mute list. Two REQ
     * messages sharing one id would settle on the first EOSE and the later filters would never arrive.
     */
    function buildRequest(subId, pubkey) {
        return [
            'REQ', subId,
            ...buildStatusRequest(subId, pubkey).slice(2),
            { kinds: [KIND_RELAY_LIST], authors: [pubkey], limit: 20 },
            { kinds: [KIND_MUTE_LIST], authors: [pubkey], limit: 20 },
        ];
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

    // ---- reading -------------------------------------------------------------------------------------

    function applyEvents(eventsByRelay, now) {
        state.audit = auditStatuses(eventsByRelay, { now, pubkey: state.pubkey });
        state.relayAudit = auditReplaceable(eventsByRelay, KIND_RELAY_LIST, { now, pubkey: state.pubkey });
        state.muteAudit = auditReplaceable(eventsByRelay, KIND_MUTE_LIST, { now, pubkey: state.pubkey });
        // Drafts start from what the relays hold, so a rebuild cannot silently drop an entry.
        if (state.relayAudit.newest) {
            state.drafts.relayEntries = parseRelayEvent(state.relayAudit.newest.raw).entries.map(entry => ({ ...entry }));
        }
        if (state.muteAudit.newest) {
            state.drafts.mute = parseMuteList(state.muteAudit.newest.raw);
        }
    }

    /**
     * A public key, from the field or from the signer. Pressing READ before the extension has answered must
     * not fail: the signer's own key is the intended default, so ask it once and then read.
     */
    async function ensurePubkey() {
        const typed = String(pubkeyEl?.value || state.pubkey || '').trim();
        if (typed) return readPubkey(typed);
        if (signerAvailable()) {
            await askSignerForPubkey();
            const fromSigner = String(pubkeyEl?.value || state.pubkey || '').trim();
            if (fromSigner) return readPubkey(fromSigner);
        }
        throw new Error('Paste an npub, or press “use my signer’s key” first.');
    }

    async function ask({ keepReport = false } = {}) {
        if (state.busy) return;
        state.busy = true;
        state.error = '';
        state.message = '';
        if (!keepReport) state.report = '';
        state.selected = new Set();
        try {
            state.pubkey = await ensurePubkey();
            state.relays = parseRelayList(relaysEl?.value);
            if (!state.relays.length) throw new Error('Add at least one relay address.');
            paint();
            const request = buildRequest(`manage-${Math.random().toString(36).slice(2, 10)}`, state.pubkey);
            const answers = await Promise.all(state.relays.map(url => askRelay(url, request)));
            state.answers = answers;
            const eventsByRelay = {};
            for (const answer of answers) eventsByRelay[answer.url] = answer.events;
            applyEvents(eventsByRelay, nowSeconds());

            const silent = answers.filter(answer => answer.error);
            state.message = silent.length
                ? `${answers.length - silent.length} of ${answers.length} relays answered. ${silent.map(a => `${bare(a.url)} (${a.error})`).join(', ')}`
                : '';
        } catch (error) {
            state.error = error?.message || String(error);
        } finally {
            state.busy = false;
            paint();
        }
    }

    // ---- writing -------------------------------------------------------------------------------------

    async function sendAndReport(template, { refresh = true } = {}) {
        if (state.busy) return;
        if (!state.pubkey || !isHexKey(state.pubkey)) {
            state.error = 'A public key is needed before anything can be signed.';
            paint();
            return;
        }
        state.busy = true;
        state.error = '';
        try {
            paint();
            const signed = await signTemplate({ ...template, pubkey: state.pubkey });
            const targets = state.relays.slice();
            const results = await Promise.all(targets.map(url => publishOne(url, signed)));
            const accepted = results.filter(result => result.ok);
            const refused = results.filter(result => !result.ok);
            if (!accepted.length) {
                state.error = `No relay accepted it. ${refused.map(r => `${bare(r.url)}: ${r.note || 'refused'}`).join(' · ')}`;
            } else {
                // The relay's own OK is the proof the event was signed by this key and accepted, and it is
                // reported separately because the automatic re-read below clears the live message.
                state.report = `Accepted by ${accepted.length} of ${targets.length} relays (${accepted.map(r => bare(r.url)).join(', ')}).`
                    + (refused.length ? ` Refused by ${refused.map(r => `${bare(r.url)}: ${r.note || 'refused'}`).join(' · ')}` : '');
            }
        } catch (error) {
            state.error = error?.message || String(error);
        } finally {
            state.busy = false;
            state.selected = new Set();
            paint();
            if (state.report && refresh) await ask({ keepReport: true });
        }
    }

    function selectedVariants() {
        if (!state.audit) return [];
        return state.audit.groups.flatMap(group => group.variants).filter(variant => state.selected.has(variant.id));
    }

    async function deleteSelectedStatuses() {
        const variants = selectedVariants();
        if (!variants.length) {
            state.error = 'Tick at least one status first.';
            paint();
            return;
        }
        await sendAndReport(buildDeletionEvent({ pubkey: state.pubkey, variants, reason: 'removed from domen.si', now: nowSeconds() }));
    }

    async function clearGroup(group) {
        await sendAndReport(buildClearEvent({ pubkey: state.pubkey, identifier: group.identifier, now: nowSeconds() }));
    }

    async function writeStatus() {
        const text = state.drafts.statusText.trim();
        if (!text) {
            state.error = 'A status with no text is a clear, which the STATUS tab already does. Write something first.';
            paint();
            return;
        }
        await sendAndReport(buildStatusEvent({
            pubkey: state.pubkey,
            identifier: state.drafts.statusSlot.trim() || 'general',
            content: text,
            expirationMinutes: Number(state.drafts.statusExpiry) || 0,
            now: nowSeconds(),
        }));
        state.drafts.statusText = '';
    }

    async function publishRelayList() {
        await sendAndReport(buildRelayListEvent({
            pubkey: state.pubkey, entries: state.drafts.relayEntries, now: nowSeconds(),
        }));
    }

    async function publishMuteList() {
        if (!state.drafts.mute) {
            state.error = 'No mute list was read yet, so there is nothing to rebuild.';
            paint();
            return;
        }
        await sendAndReport(buildMuteListEvent({ pubkey: state.pubkey, mute: state.drafts.mute, now: nowSeconds() }));
    }

    async function deleteTyped() {
        const pieces = state.drafts.deleteText.split(/[\s,]+/).map(piece => piece.trim()).filter(Boolean);
        const ids = pieces.filter(value => /^[0-9a-f]{64}$/i.test(value));
        const addresses = pieces.filter(value => /^\d+:[0-9a-f]{64}:/i.test(value));
        try {
            const template = buildDeletionFor({
                pubkey: state.pubkey, ids, addresses, reason: state.drafts.deleteReason, now: nowSeconds(),
            });
            await sendAndReport(template);
            state.drafts.deleteText = '';
        } catch (error) {
            state.error = error?.message || String(error);
            paint();
        }
    }

    // ---- rendering -----------------------------------------------------------------------------------

    function buildShell() {
        container = document.getElementById('brain-container');
        if (!container) return false;
        // The board clears this container whenever it re-renders, which takes the shell with it; a kept
        // reference then points at a detached node and the cube looks dead. Same guard as every view here.
        if (root && container.contains(root)) return true;
        if (root) {
            root = null;
            pubkeyEl = relaysEl = askEl = summaryEl = tabBarEl = bodyEl = signerEl = pasteEl = null;
        }

        root = element('div', 'statusaudit-view');
        root.hidden = true;

        const head = element('div', 'statusaudit-head');
        head.append(element('div', 'statusaudit-title', 'RELAY HONESTY'));
        head.append(element('div', 'statusaudit-lead',
            'Read what the relays hold for your own key, see which relay kept something you replaced, deleted or let expire, and change it: a status, your relay list, your mute list, or a deletion. Nothing here needs your private key — the page builds an unsigned event and your own signer signs it.'));
        root.append(head);

        const signerRow = element('div', 'statusaudit-signer-row');
        const signerKeyEl = element('button', 'statusaudit-small', 'USE MY SIGNER\'S KEY');
        signerKeyEl.type = 'button';
        signerKeyEl.addEventListener('click', () => { askSignerForPubkey(); });
        signerRow.append(signerKeyEl);
        signerEl = element('span', 'statusaudit-note');
        signerRow.append(signerEl);
        root.append(signerRow);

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

        askEl = element('button', 'statusaudit-go', 'READ RELAYS');
        askEl.type = 'button';
        askEl.addEventListener('click', () => { ask(); });
        root.append(askEl);

        summaryEl = element('div', 'statusaudit-summary');
        root.append(summaryEl);

        tabBarEl = element('div', 'statusaudit-tabs');
        root.append(tabBarEl);

        bodyEl = element('div', 'statusaudit-body');
        root.append(bodyEl);

        const signing = element('div', 'statusaudit-signer');
        signing.append(element('div', 'statusaudit-label', 'IF THE SIGNER COPIES INSTEAD OF RETURNING'));
        pasteEl = element('textarea', 'statusaudit-input statusaudit-paste');
        pasteEl.rows = 3;
        pasteEl.spellcheck = false;
        pasteEl.placeholder = 'Paste the signed event the signer copied.';
        signing.append(pasteEl);
        const pasteGo = element('button', 'statusaudit-small', 'USE PASTED EVENT');
        pasteGo.type = 'button';
        pasteGo.addEventListener('click', () => {
            const text = pasteEl?.value || '';
            if (finishPending(text)) state.error = '';
            else state.error = 'That is not a signed event for this request.';
            pasteEl.value = '';
            paint();
        });
        signing.append(pasteGo);
        root.append(signing);

        root.append(element('div', 'statusaudit-foot',
            'A write counts as done only when a relay answers OK: that answer is also the proof the event was signed by your key.'));

        container.append(root);
        return true;
    }

    function flag(text, kind) {
        return element('span', `statusaudit-flag statusaudit-flag--${kind}`, text);
    }

    function tabButton(id, label) {
        const button = element('button', `statusaudit-tab${state.tab === id ? ' is-active' : ''}`, label);
        button.type = 'button';
        button.addEventListener('click', () => {
            state.tab = id;
            state.error = '';
            paint();
        });
        return button;
    }

    function section(title, note) {
        const wrap = element('div', 'statusaudit-section');
        wrap.append(element('div', 'statusaudit-section-title', title));
        if (note) wrap.append(element('div', 'statusaudit-hint', note));
        return wrap;
    }

    function labelled(text, node) {
        const label = element('label', 'statusaudit-label', text);
        label.append(node);
        return label;
    }

    function actionButton(text, extra, handler, disabled) {
        const button = element('button', `statusaudit-go${extra ? ` ${extra}` : ''}`, text);
        button.type = 'button';
        button.disabled = !!disabled || state.busy;
        button.addEventListener('click', handler);
        return button;
    }

    function statusTab() {
        const wrap = element('div', 'statusaudit-list');
        const audit = state.audit;
        if (!audit || !audit.groups.length) {
            wrap.append(element('div', 'statusaudit-empty', 'No status came back from the relays that answered.'));
            return wrap;
        }
        for (const group of audit.groups) {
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

            card.append(element('div', 'statusaudit-content',
                group.newest && group.newest.content.trim() ? group.newest.content : '(no text — this status is cleared)'));

            for (const variant of group.variants) {
                const row = element('label', 'statusaudit-variant');
                const tick = element('input', 'statusaudit-tick');
                tick.type = 'checkbox';
                tick.checked = state.selected.has(variant.id);
                tick.addEventListener('change', () => {
                    if (tick.checked) state.selected.add(variant.id);
                    else state.selected.delete(variant.id);
                    paint();
                });
                row.append(tick);
                const body = element('span', 'statusaudit-variant-body');
                body.append(element('span', 'statusaudit-variant-id', shortId(variant.id)));
                body.append(element('span', 'statusaudit-variant-when', when(variant.created_at)));
                body.append(element('span', 'statusaudit-variant-note', variantLine(variant)));
                body.append(element('span', 'statusaudit-variant-on', variant.relays.map(bare).join(', ')));
                row.append(body);
                card.append(row);
            }

            if (group.flags.skew && group.skewRelays.length) {
                card.append(element('div', 'statusaudit-hint',
                    `Keeps an older copy instead of the newest one: ${group.skewRelays.map(bare).join(', ')}.`));
            }
            if (group.flags.deleted) {
                card.append(element('div', 'statusaudit-hint',
                    `Deletion receipt held by: ${group.deletionRelays.map(bare).join(', ') || 'none'}.`));
            }
            if (group.flags.expired) {
                card.append(element('div', 'statusaudit-hint',
                    `Expired ${when(group.newest.expiration)} and still served — that relay does not honour expiration.`));
            }

            card.append(actionButton('CLEAR THIS STATUS', 'statusaudit-small', () => { clearGroup(group); }));
            wrap.append(card);
        }

        const actions = element('div', 'statusaudit-actions');
        actions.append(actionButton(
            state.selected.size ? `DELETE ${state.selected.size} SELECTED` : 'DELETE SELECTED',
            'statusaudit-delete', () => { deleteSelectedStatuses(); }, state.selected.size === 0,
        ));
        actions.append(element('span', 'statusaudit-hint',
            'A deletion is a kind 5 naming the event ids and the address; a clear is a fresh empty status, which works even where deletions are ignored.'));
        wrap.append(actions);
        return wrap;
    }

    function writeTab() {
        const wrap = section('WRITE A STATUS', 'One address per slot: writing “general” replaces what is there, and a slot is what the STATUS tab lists.');
        const slot = element('input', 'statusaudit-input');
        slot.type = 'text';
        slot.value = state.drafts.statusSlot;
        slot.placeholder = 'general';
        slot.addEventListener('input', () => { state.drafts.statusSlot = slot.value; });
        wrap.append(labelled('SLOT (“d” TAG)', slot));

        const text = element('textarea', 'statusaudit-input');
        text.rows = 3;
        text.value = state.drafts.statusText;
        text.placeholder = 'What are you doing?';
        text.addEventListener('input', () => { state.drafts.statusText = text.value; });
        wrap.append(labelled('TEXT', text));

        const expiry = element('input', 'statusaudit-input');
        expiry.type = 'number';
        expiry.min = '0';
        expiry.value = String(state.drafts.statusExpiry);
        expiry.addEventListener('input', () => { state.drafts.statusExpiry = Number(expiry.value) || 0; });
        wrap.append(labelled('EXPIRES IN MINUTES (0 = NEVER)', expiry));
        wrap.append(element('div', 'statusaudit-hint',
            'An expiry is a NIP-40 tag: relays should stop serving the event after that time, and the STATUS tab names the ones that do not.'));

        wrap.append(actionButton('SIGN AND PUBLISH', '', () => { writeStatus(); }));
        return wrap;
    }

    function replaceableFlags(audit) {
        const chips = element('span', 'statusaudit-chips');
        if (!audit) return chips;
        if (audit.flags.missing) chips.append(flag('NOT PUBLISHED', 'calm'));
        else {
            if (audit.flags.skew) chips.append(flag('OLD COPY KEPT', 'bad'));
            if (audit.flags.versions) chips.append(flag('SEVERAL VERSIONS', 'warn'));
            if (audit.flags.expired) chips.append(flag('PAST EXPIRY', 'bad'));
            if (audit.flags.deleted) chips.append(flag('DELETED, STILL SERVED', 'bad'));
            if (!chips.childNodes.length) chips.append(flag('CLEAN', 'good'));
        }
        return chips;
    }

    function relaysTab() {
        const wrap = section('RELAY LIST — NIP-65, KIND 10002',
            'Where other people can find you and where you read. A relay with no marker is read and write.');
        const head = element('div', 'statusaudit-card-head');
        head.append(replaceableFlags(state.relayAudit));
        wrap.append(head);
        if (state.relayAudit) wrap.append(element('div', 'statusaudit-hint', describeReplaceable(state.relayAudit, 'Relay list')));

        if (!state.drafts.relayEntries.length) {
            wrap.append(element('div', 'statusaudit-empty', 'Nothing read yet — press READ RELAYS, or add the first relay below.'));
        }
        for (const entry of state.drafts.relayEntries) {
            const row = element('div', 'statusaudit-row');
            row.append(element('span', 'statusaudit-row-url', bare(entry.url)));
            for (const side of ['read', 'write']) {
                const flagLabel = element('label', 'statusaudit-row-flag');
                const box = element('input', 'statusaudit-tick');
                box.type = 'checkbox';
                box.checked = !!entry[side];
                box.addEventListener('change', () => { entry[side] = box.checked; });
                flagLabel.append(box);
                flagLabel.append(element('span', 'statusaudit-row-flag-text', side));
                row.append(flagLabel);
            }
            row.append(actionButton('REMOVE', 'statusaudit-small', () => {
                state.drafts.relayEntries = state.drafts.relayEntries.filter(other => other !== entry);
                paint();
            }));
            wrap.append(row);
        }

        const addRow = element('div', 'statusaudit-row');
        const addEl = element('input', 'statusaudit-input statusaudit-row-input');
        addEl.type = 'text';
        addEl.placeholder = 'wss://relay.example';
        addEl.value = state.drafts.newRelay;
        addEl.addEventListener('input', () => { state.drafts.newRelay = addEl.value; });
        addRow.append(addEl);
        addRow.append(actionButton('ADD', 'statusaudit-small', () => {
            const url = state.drafts.newRelay.trim();
            if (!url) return;
            const normalised = /^wss?:\/\//i.test(url) ? url.replace(/^ws:\/\//i, 'wss://') : `wss://${url}`;
            if (!state.drafts.relayEntries.some(entry => entry.url === normalised)) {
                state.drafts.relayEntries.push({ url: normalised, read: true, write: true, marked: false });
            }
            state.drafts.newRelay = '';
            paint();
        }));
        wrap.append(addRow);

        wrap.append(actionButton('SIGN AND REPLACE THE RELAY LIST', '', () => { publishRelayList(); }, !state.pubkey));
        return wrap;
    }

    function muteTab() {
        const wrap = section('MUTE LIST — NIP-51, KIND 10000',
            'Rebuilt whole on every change, and every category is carried over: a rebuild that dropped the hashtags or the words would silently unmute them.');
        const head = element('div', 'statusaudit-card-head');
        head.append(replaceableFlags(state.muteAudit));
        wrap.append(head);
        if (state.muteAudit) wrap.append(element('div', 'statusaudit-hint', describeReplaceable(state.muteAudit, 'Mute list')));

        const mute = state.drafts.mute;
        if (!mute) {
            wrap.append(element('div', 'statusaudit-empty', 'Nothing read yet — press READ RELAYS to see the current list.'));
            return wrap;
        }
        wrap.append(element('div', 'statusaudit-hint',
            `${mute.pubkeys.length} keys · ${mute.hashtags.length} hashtags · ${mute.words.length} words · ${mute.threads.length} threads · ${mute.events.length} events · ${mute.relays.length} relays`));

        for (const key of mute.pubkeys) {
            const row = element('div', 'statusaudit-row');
            row.append(element('span', 'statusaudit-row-url', key));
            row.append(actionButton('UNMUTE', 'statusaudit-small', () => {
                state.drafts.mute = withoutMutePubkey(state.drafts.mute, key);
                paint();
            }));
            wrap.append(row);
        }

        const addRow = element('div', 'statusaudit-row');
        const addEl = element('input', 'statusaudit-input statusaudit-row-input');
        addEl.type = 'text';
        addEl.placeholder = 'npub1… or 64 hex characters to mute';
        addEl.value = state.drafts.newMute;
        addEl.addEventListener('input', () => { state.drafts.newMute = addEl.value; });
        addRow.append(addEl);
        addRow.append(actionButton('MUTE', 'statusaudit-small', () => {
            const raw = state.drafts.newMute.trim();
            if (!raw) return;
            let hex = null;
            if (isHexKey(raw)) hex = raw.toLowerCase();
            else {
                try { hex = readPubkey(raw); } catch { hex = null; }
            }
            if (!hex) {
                state.error = 'That does not carry a public key.';
                paint();
                return;
            }
            if (!state.drafts.mute.pubkeys.includes(hex)) state.drafts.mute.pubkeys.push(hex);
            state.drafts.newMute = '';
            paint();
        }));
        wrap.append(addRow);

        wrap.append(actionButton('SIGN AND REPLACE THE MUTE LIST', '', () => { publishMuteList(); }, !state.pubkey));
        return wrap;
    }

    function deleteTab() {
        const wrap = section('DELETE ANY EVENT — NIP-09, KIND 5',
            'One event id or one kind:pubkey:d address per line. A relay honours a deletion of its own accord, so this is a request, not a guarantee.');
        const text = element('textarea', 'statusaudit-input');
        text.rows = 4;
        text.value = state.drafts.deleteText;
        text.placeholder = '64 hex characters, or 30315:<pubkey>:music';
        text.addEventListener('input', () => { state.drafts.deleteText = text.value; });
        wrap.append(labelled('EVENT IDS AND ADDRESSES', text));

        const reason = element('input', 'statusaudit-input');
        reason.type = 'text';
        reason.value = state.drafts.deleteReason;
        reason.placeholder = 'why (optional, public)';
        reason.addEventListener('input', () => { state.drafts.deleteReason = reason.value; });
        wrap.append(labelled('REASON', reason));

        wrap.append(actionButton('SIGN AND PUBLISH THE DELETION', 'statusaudit-delete', () => { deleteTyped(); }, !state.pubkey));
        return wrap;
    }

    function paintBody() {
        if (!bodyEl) return;
        bodyEl.textContent = '';
        if (state.tab === 'status') bodyEl.append(statusTab());
        else if (state.tab === 'write') bodyEl.append(writeTab());
        else if (state.tab === 'relays') bodyEl.append(relaysTab());
        else if (state.tab === 'mute') bodyEl.append(muteTab());
        else bodyEl.append(deleteTab());
    }

    function paint() {
        if (!root) return;
        if (askEl) {
            askEl.disabled = state.busy;
            askEl.textContent = state.busy ? 'READING…' : 'READ RELAYS';
        }
        if (summaryEl) {
            summaryEl.textContent = '';
            if (state.error) summaryEl.append(element('div', 'statusaudit-error', state.error));
            if (state.message) summaryEl.append(element('div', 'statusaudit-note', state.message));
            if (state.report) summaryEl.append(element('div', 'statusaudit-report', state.report));
            if (state.audit) summaryEl.append(element('div', 'statusaudit-count', describeAudit(state.audit)));
        }
        if (signerEl) {
            signerEl.textContent = state.signer.note || (signerAvailable()
                ? 'A signing extension is present and will be asked directly.'
                : 'No extension here, so signing hands over to Amber and returns through the clipboard.');
        }
        if (pubkeyEl && !pubkeyEl.value && state.pubkey) pubkeyEl.value = state.pubkey;
        if (tabBarEl) {
            tabBarEl.textContent = '';
            for (const [id, label] of TABS) tabBarEl.append(tabButton(id, label));
        }
        paintBody();
    }

    function open() {
        if (!buildShell()) return;
        root.hidden = false;
        container.classList.add('has-statusaudit');
        state.open = true;
        paint();
        askSignerForPubkey();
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
        // for tests and browser probes: draw from events the caller supplies instead of a socket
        audit: (eventsByRelay, options = {}) => {
            state.pubkey = options.pubkey || state.pubkey;
            applyEvents(eventsByRelay, options.now || nowSeconds());
            paint();
            return { statuses: state.audit, relays: state.relayAudit, mute: state.muteAudit };
        },
        tab: id => { state.tab = id; paint(); return state.tab; },
        drafts: () => state.drafts,
        setDrafts: patch => { Object.assign(state.drafts, patch); paint(); },
        state: () => ({ ...state, audit: state.audit, selected: Array.from(state.selected) }),
        acceptSigned,
        amberUri,
    };
})(window);
