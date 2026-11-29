// RADIO EXPLORER — the board's window on radio-browser.info. Reading, playing, voting.
//
// The rules live in radioModel.mjs and are covered by node --test. This file is the view, the network and
// the player, and it keeps four promises:
//
//   * every request is a plain GET or POST with no custom headers, because the API's preflight allows only
//     `origin, x-requested-with, content-type, user-agent` — a house header would fail the preflight and
//     look like the API was down;
//   * the only writes are the two the directory accepts without an account — a vote and a click count —
//     and neither happens on its own, only when a person presses the button;
//   * a station is connected to the directory the honest way — the click counter is posted before the
//     stream opens, so the station that got played is the station that got credited;
//   * adding or editing a station is not offered at all. The directory refuses anonymous submissions, so
//     the form was removed rather than left there failing every time.

import {
    API_HOST,
    countryOptions,
    describeIcy,
    describeWriteResponse,
    icyQuery,
    icyTechnical,
    formatRadioReport,
    normaliseStation,
    playability,
    searchUrl,
    stationRows,
    streamLabel,
    summariseStats,
} from './radioModel.mjs?v=2';

(function initRadioExplorer(global) {
    let container = null;
    let root = null;
    let queryField = null;
    let countrySelect = null;
    let orderSelect = null;
    let limitSelect = null;
    let statusLine = null;
    let statsLine = null;
    let listPane = null;
    let detailPane = null;
    let player = null;
    let playerLabel = null;

    const state = {
        open: false,
        busy: false,
        stations: [],
        selected: null,
        history: [],
        nowPlaying: {station: null, result: null},
        nowTimer: null,
        countries: [],
        lastAnswer: null,
        lastRequest: null,
        problems: [],
        tab: 'station',
        apiLog: [],
    };

    const element = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

    /* ---------------------------------------------------------------- shell --------------------------- */

    function ensureShell() {
        container = document.getElementById('brain-container');
        if (!container) return false;
        if (root && container.contains(root)) return true;

        root = element('section', 'radio-view');
        root.setAttribute('aria-label', 'Radio explorer');

        const head = element('div', 'radio-view__head');
        const titles = element('div', 'radio-view__titles');
        titles.appendChild(element('p', 'radio-view__eyebrow', 'radio-browser.info · read and curate'));
        titles.appendChild(element('h2', 'radio-view__title', 'RADIO EXPLORER'));
        titles.appendChild(element('p', 'radio-view__lede',
            'Search 53,000 stations by name, country, tag and codec, play what the browser can play, and curate the directory — every write previewed before it is sent, and answered in the API\'s own words.'));
        const back = element('button', 'radio-view__back', '← BACK');
        back.type = 'button';
        back.addEventListener('click', () => (global.goBack ? global.goBack() : close()));
        head.appendChild(titles);
        head.appendChild(back);

        // --- search bar
        const form = element('form', 'radio-search');
        form.addEventListener('submit', event => {
            event.preventDefault();
            search();
        });
        queryField = element('input', 'radio-search__input');
        queryField.type = 'search';
        queryField.id = 'radio-query';
        queryField.placeholder = 'station name';
        queryField.setAttribute('aria-label', 'Station name');
        countrySelect = element('select', 'radio-search__select');
        countrySelect.id = 'radio-country';
        countrySelect.setAttribute('aria-label', 'Country');
        countrySelect.appendChild(new Option('any country', ''));
        orderSelect = element('select', 'radio-search__select');
        orderSelect.id = 'radio-order';
        orderSelect.setAttribute('aria-label', 'Order results by');
        for (const [value, label] of [['clickcount', 'most clicked'], ['votes', 'most voted'], ['clicktrend', 'trending'], ['name', 'name'], ['bitrate', 'bitrate'], ['random', 'random']]) {
            orderSelect.appendChild(new Option(label, value));
        }
        limitSelect = element('select', 'radio-search__select');
        limitSelect.id = 'radio-limit';
        limitSelect.setAttribute('aria-label', 'How many stations');
        for (const count of [20, 50, 100, 200]) limitSelect.appendChild(new Option(`${count} stations`, String(count)));
        limitSelect.value = '50';

        const submit = element('button', 'radio-button', 'Search');
        submit.type = 'submit';
        const copy = element('button', 'radio-button radio-button--ghost', 'Copy status');
        copy.type = 'button';
        copy.id = 'radio-copy';
        copy.title = 'Copy everything on this screen as text';
        copy.addEventListener('click', copyStatus);
        const clear = element('button', 'radio-button radio-button--ghost', 'Clear');
        clear.type = 'button';
        clear.addEventListener('click', reset);

        form.appendChild(queryField);
        form.appendChild(countrySelect);
        form.appendChild(orderSelect);
        form.appendChild(limitSelect);
        form.appendChild(submit);
        form.appendChild(copy);
        form.appendChild(clear);

        statsLine = element('p', 'radio-stats');
        statsLine.id = 'radio-stats';
        const resultsBar = element('div', 'radio-resultsbar');
        statusLine = element('p', 'radio-status');
        statusLine.id = 'radio-status';
        statusLine.setAttribute('role', 'status');
        statusLine.setAttribute('aria-live', 'polite');
        const newSearch = element('button', 'radio-button radio-button--ghost radio-resultsbar__again', 'New search');
        newSearch.type = 'button';
        newSearch.id = 'radio-new-search';
        newSearch.addEventListener('click', () => exitResults());
        resultsBar.appendChild(statusLine);
        resultsBar.appendChild(newSearch);

        // --- body: results on the left, a tabbed column on the right
        const body = element('div', 'radio-view__body');
        listPane = element('div', 'radio-pane radio-pane--list');
        listPane.id = 'radio-list';

        const right = element('div', 'radio-right');
        const tabs = element('div', 'radio-tabs');
        tabs.setAttribute('role', 'tablist');
        for (const [id, label, hint] of [
            ['station', 'Station', 'what the directory holds'],
            ['api', 'API', 'every request and its answer'],
        ]) {
            const tab = element('button', 'radio-tab');
            tab.type = 'button';
            tab.dataset.tab = id;
            tab.setAttribute('role', 'tab');
            tab.title = hint;
            tab.appendChild(element('span', 'radio-tab__label', label));
            tab.addEventListener('click', () => setTab(id));
            tabs.appendChild(tab);
        }
        detailPane = element('div', 'radio-pane radio-pane--detail');
        detailPane.id = 'radio-detail';
        right.appendChild(tabs);
        right.appendChild(detailPane);
        body.appendChild(listPane);
        body.appendChild(right);

        // --- player
        const bar = element('div', 'radio-player');
        playerLabel = element('span', 'radio-player__label', 'nothing playing');
        player = element('audio', 'radio-player__audio');
        player.controls = true;
        player.preload = 'none';
        bar.appendChild(playerLabel);
        bar.appendChild(player);
        player.addEventListener('error', () => {
            const code = player.error ? player.error.code : 0;
            playerLabel.textContent = code ? `the stream did not play (browser error ${code}) — open it in a player instead` : 'the stream did not play';
        });
        player.addEventListener('playing', () => {
            if (state.selected) playerLabel.textContent = `playing ${state.selected.name}`;
        });

        root.appendChild(head);
        root.appendChild(form);
        root.appendChild(statsLine);
        root.appendChild(resultsBar);
        root.appendChild(body);
        root.appendChild(bar);
        container.appendChild(root);

        loadCountries();
        loadStats();
        return true;
    }

    /* ---------------------------------------------------------------- network ------------------------- */

    async function request(url, options = {}) {
        const started = performance.now();
        const method = options.method || (options.body ? 'POST' : 'GET');
        const record = {url, method, status: 0, ms: 0, ok: false, body: '', json: null,
            requestBody: options.body ? String(options.body) : '', at: new Date().toISOString()};
        try {
            // the method is set explicitly: /json/vote and /json/url are POST endpoints that carry no body,
            // and inferring GET from a missing body made the record claim a POST that never happened
            const init = {method};
            if (options.body) {
                init.body = options.body;
                init.headers = {'Content-Type': 'application/json'};
            }
            const response = await fetch(url, init);
            record.status = response.status;
            record.body = await response.text();
            record.ms = Math.round(performance.now() - started);
            record.ok = response.ok;
            try {
                record.json = JSON.parse(record.body);
            } catch {
                record.json = null;
            }
        } catch (error) {
            record.ms = Math.round(performance.now() - started);
            record.body = String(error && error.message || error);
            record.error = record.body;
        }
        state.lastRequest = record;
        // the log is the point of the API tab: what was asked, what came back, and how long it took
        state.apiLog.unshift(record);
        state.apiLog.length = Math.min(state.apiLog.length, 40);
        if (state.tab === 'api') renderApiPane();
        return record;
    }

    function networkNote(record) {
        if (!record) return 'no request yet';
        if (record.error) {
            return `${record.method} ${record.url} — did not complete after ${record.ms} ms: ${record.error} (a blocker, an offline machine, or the API is down; no CORS header would read the same from inside a page)`;
        }
        return `${record.method} ${record.url} — HTTP ${record.status} in ${record.ms} ms`;
    }

    async function loadStats() {
        const record = await request(`${API_HOST}/json/stats`);
        if (!record.json) {
            statsLine.textContent = `directory stats could not be read: ${record.error || `HTTP ${record.status}`}`;
            return;
        }
        statsLine.textContent = summariseStats(record.json)
            .map(([label, value]) => `${label}: ${typeof value === 'number' ? value.toLocaleString('en-US') : value}`)
            .join('  ·  ');
    }

    async function loadCountries() {
        const record = await request(`${API_HOST}/json/countries`);
        if (!Array.isArray(record.json)) return;
        state.countries = countryOptions(record.json);
        const previous = countrySelect.value;
        for (const country of state.countries) countrySelect.appendChild(new Option(`${country.name} (${country.stations.toLocaleString('en-US')})`, country.code));
        countrySelect.value = previous;
    }

    /* ---------------------------------------------------------------- search -------------------------- */

    /**
     * Results mode. Once a search has answered, the page stops being a search form: the headings, the
     * fields and the directory totals go away, and the cell holds the count and the stations. BACK stays
     * where it is — it is the way out of the cell, not part of the search.
     */
    function enterResults() {
        state.mode = 'results';
        root.classList.add('is-results');
        document.getElementById('radio-new-search')?.focus({preventScroll: true});
    }

    function exitResults() {
        state.mode = 'search';
        root.classList.remove('is-results', 'has-station');
        state.selected = null;
        renderPane();
        queryField?.focus();
    }

    function setStatus(text, tone) {
        if (!statusLine) return;
        statusLine.textContent = text || '';
        statusLine.dataset.tone = tone || '';
    }

    async function search(more = false) {
        if (state.busy) return;
        state.busy = true;
        const offset = more ? state.stations.length : 0;
        const url = searchUrl({
            name: queryField.value,
            countrycode: countrySelect.value,
            order: orderSelect.value,
            limit: limitSelect.value,
            offset,
        });
        setStatus(more ? 'loading more stations…' : 'searching…');
        const record = await request(url);
        state.busy = false;
        if (!Array.isArray(record.json)) {
            listPane.textContent = '';
            listPane.appendChild(element('p', 'radio-empty',
                `The search could not be read: ${record.error ? networkNote(record) : `HTTP ${record.status} ${record.body.slice(0, 200)}`}`));
            setStatus('nothing came back', 'bad');
            return;
        }
        const batch = record.json.map(normaliseStation);
        state.stations = more ? state.stations.concat(batch) : batch;
        if (!more && batch.length) enterResults();
        renderList(more);
        setStatus(batch.length
            ? `${state.stations.length} station${state.stations.length === 1 ? '' : 's'} · ${record.ms} ms · sorted by ${orderSelect.options[orderSelect.selectedIndex].text}`
            : 'no station matched, which is an answer rather than a failure', batch.length ? 'good' : '');
    }

    function renderList(appended = false) {
        if (!appended) listPane.textContent = '';
        for (const station of state.stations.slice(listPane.querySelectorAll('.radio-row').length)) {
            listPane.appendChild(stationRow(station));
        }
        if (!state.stations.length) {
            listPane.appendChild(element('p', 'radio-empty', 'No station matched.'));
            return;
        }
        const more = element('button', 'radio-button radio-button--ghost radio-more', `Load ${limitSelect.value} more`);
        more.type = 'button';
        more.addEventListener('click', () => {
            more.remove();
            search(true);
        });
        listPane.appendChild(more);
    }

    /**
     * A station that cannot play here is something to put in a player, not something to read about, and a
     * row has no room for a sentence: the action is a headphones icon with the reason as its tooltip.
     */
    function headphonesButton(handler, label) {
        const node = element('button', 'radio-button radio-button--ghost radio-button--icon');
        node.type = 'button';
        node.title = label;
        node.setAttribute('aria-label', label);
        node.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">'
            + '<path fill="currentColor" d="M12 3a8 8 0 0 0-8 8v5a3 3 0 0 0 3 3h1.2a1.3 1.3 0 0 0 1.3-1.3v-4.4a1.3 1.3 0 0 0-1.3-1.3H6v-1a6 6 0 1 1 12 0v1h-2.2a1.3 1.3 0 0 0-1.3 1.3v4.4a1.3 1.3 0 0 0 1.3 1.3H18a3 3 0 0 0 3-3v-5a8 8 0 0 0-8-8z"/></svg>';
        node.addEventListener('click', handler);
        return node;
    }

    function stationRow(station) {
        const row = element('article', 'radio-row');
        if (station.favicon) {
            const icon = element('img', 'radio-row__icon');
            icon.src = station.favicon;
            icon.alt = '';
            icon.loading = 'lazy';
            icon.addEventListener('error', () => icon.remove());
            row.appendChild(icon);
        }
        const text = element('div', 'radio-row__text');
        const title = element('button', 'radio-row__name', station.name);
        title.type = 'button';
        title.addEventListener('click', () => openStation(station));
        text.appendChild(title);
        const bits = [station.country, streamLabel(station)].filter(Boolean).join(' · ');
        if (bits) text.appendChild(element('p', 'radio-row__meta', bits));
        row.appendChild(text);

        const actions = element('div', 'radio-row__actions');
        const playable = playability(station.resolvedUrl, {hls: station.hls});
        if (playable.ok) {
            const play = element('button', 'radio-button radio-button--small', '▶ Play');
            play.type = 'button';
            play.title = 'Count the click, then play here';
            play.addEventListener('click', () => playStation(station));
            actions.appendChild(play);
        } else {
            actions.appendChild(headphonesButton(() => openStream(station),
                `Open ${station.name} in a new tab — ${playable.reason}`));
        }
        actions.appendChild(element('span', 'radio-row__count', station.votes ? `${station.votes.toLocaleString('en-US')} votes` : ''));
        row.appendChild(actions);
        return row;
    }

    /* ---------------------------------------------------------------- one station -------------------- */

    async function openStation(station) {
        state.selected = station;
        root.classList.add('has-station');
        state.history = [];
        setTab('station');
        // a look for every station opened; the polling starts only when it is actually playing
        loadNowPlaying(station);
    }

    /* ---------------------------------------------------------------- tabs ---------------------------- */

    function setTab(tab) {
        state.tab = tab;
        for (const chip of root.querySelectorAll('.radio-tab')) {
            const active = chip.dataset.tab === tab;
            chip.classList.toggle('is-active', active);
            chip.setAttribute('aria-selected', String(active));
        }
        renderPane();
    }

    function renderPane() {
        if (!detailPane) return;
        detailPane.textContent = '';
        if (state.tab === 'api') { renderApiPane(); return; }
        renderStationPane();
    }

    /* ---------------------------------------------------------------- the station --------------------- */

    function renderStationPane() {
        const station = state.selected;
        if (!station) {
            detailPane.appendChild(element('p', 'radio-empty',
                'Search, then open a station to read it, play it, or vote for it.'));
            return;
        }

        const card = element('div', 'radio-detail');
        const head = element('div', 'radio-detail__head');
        if (station.favicon) {
            const icon = element('img', 'radio-detail__icon');
            icon.src = station.favicon;
            icon.alt = '';
            icon.addEventListener('error', () => icon.remove());
            head.appendChild(icon);
        }
        const titles = element('div', 'radio-detail__titles');
        titles.appendChild(element('h3', 'radio-detail__title', station.name));
        const sub = [station.country, streamLabel(station), station.lastcheckok ? 'reachable' : 'not reachable at the last check'].filter(Boolean).join(' · ');
        if (sub) titles.appendChild(element('p', 'radio-detail__meta', sub));
        head.appendChild(titles);
        card.appendChild(head);

        const now = element('div', 'radio-now');
        now.id = 'radio-now';
        card.appendChild(now);
        renderNowPlaying(station);

        const table = element('dl', 'radio-rows');
        for (const [label, value] of stationRows(station)) {
            table.appendChild(element('dt', 'radio-rows__key', label));
            const dd = element('dd', 'radio-rows__value');
            if (label === 'Homepage') {
                const link = element('a', '', value);
                link.href = value;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                dd.appendChild(link);
            } else {
                dd.textContent = value;
            }
            table.appendChild(dd);
        }
        card.appendChild(table);

        const playable = playability(station.resolvedUrl, {hls: station.hls});
        const insecure = /^http:\/\//i.test(String(station.resolvedUrl || ''));
        if (insecure) {
            // the plain-http case gets its own sentence: it is the one failure a person can neither fix nor
            // guess, and "cannot play here" alone reads like the station is broken rather than the browser
            card.appendChild(element('p', 'radio-note radio-note--warn',
                'This station streams over plain http. Modern browsers block insecure audio on an https page, '
                + 'so it usually will not play here — use the headphones button to open the stream in a player.'));
        } else if (!playable.ok) {
            card.appendChild(element('p', 'radio-note', `Cannot play here: ${playable.reason}.`));
        }

        const actions = element('div', 'radio-detail__actions');
        if (playable.ok) {
            actions.appendChild(button('▶ Play here', () => playStation(station)));
        } else {
            actions.appendChild(headphonesButton(() => openStream(station),
                `Open the stream in a new tab — ${playable.reason}`));
        }
        actions.appendChild(button('Copy stream URL', () => copyText(station.resolvedUrl, 'stream URL copied')));
        actions.appendChild(button('Vote for it', () => voteStation(station)));
        actions.appendChild(button('History', () => loadHistory(station), {id: 'radio-history'}));
        card.appendChild(actions);

        const historyBox = element('div', 'radio-history');
        historyBox.id = 'radio-history-box';
        card.appendChild(historyBox);

        const raw = element('details', 'radio-raw');
        raw.appendChild(element('summary', '', 'the record as the API returned it'));
        const pre = element('code', 'radio-code');
        pre.textContent = JSON.stringify(station.raw, null, 2);
        raw.appendChild(pre);
        card.appendChild(raw);

        detailPane.appendChild(card);
        if (state.history.length) renderHistory();
    }

    /* ---------------------------------------------------------------- now playing -------------------- */

    /**
     * Ask the metadata route what this station is playing.
     *
     * The route reads the station's own interleaved metadata block; the work is not done here because a page
     * is not allowed to read those bytes (no CORS header on any station) and an <audio> element throws the
     * text away. Every answer, including the refusals, goes into the API tab.
     */
    async function loadNowPlaying(station, {quiet = false} = {}) {
        if (!station) return;
        const streamUrl = station.resolvedUrl || station.url;
        if (!streamUrl) return;
        if (!quiet) {
            state.nowPlaying = {station: station.uuid, result: {pending: true}};
            renderNowPlaying(station);
        }
        const record = await request(icyQuery(streamUrl));
        if (state.selected?.uuid !== station.uuid) return;      // a different station took the pane
        state.nowPlaying = {station: station.uuid, result: record.json || {ok: false, reason: 'unreachable', detail: record.error || `HTTP ${record.status}`}};
        renderNowPlaying(station);
    }

    /** Refresh while audio is playing: a song lasts minutes, so twenty seconds is often enough and cheap. */
    function watchNowPlaying() {
        stopWatchingNowPlaying();
        state.nowTimer = global.setInterval(() => {
            if (!state.open || !state.selected) { stopWatchingNowPlaying(); return; }
            if (!player || player.paused) { stopWatchingNowPlaying(); return; }
            loadNowPlaying(state.selected, {quiet: true});
        }, 20000);
    }

    function stopWatchingNowPlaying() {
        if (state.nowTimer) {
            global.clearInterval(state.nowTimer);
            state.nowTimer = null;
        }
    }

    function renderNowPlaying(station) {
        const box = document.getElementById('radio-now');
        if (!box || !station) return;
        box.textContent = '';
        const snapshot = state.nowPlaying;
        const result = snapshot.station === station.uuid ? snapshot.result : {pending: true};
        const view = describeIcy(result);

        if (view.state === 'pending') {
            box.appendChild(element('p', 'radio-now__state', view.headline));
            return;
        }

        if (view.state === 'title') {
            const card = element('div', 'radio-now__card');
            if (view.artwork) {
                const art = element('img', 'radio-now__art');
                art.src = view.artwork;
                art.alt = '';
                art.loading = 'lazy';
                art.addEventListener('error', () => art.remove());
                card.appendChild(art);
            }
            const body = element('div', 'radio-now__body');
            body.appendChild(element('p', 'radio-now__eyebrow', 'now playing'));
            // the station's own string first: the split underneath is a guess about a dash
            body.appendChild(element('p', 'radio-now__title', view.headline));
            if (view.artist || view.song) {
                const line = element('p', 'radio-now__split');
                if (view.artist) line.appendChild(element('span', 'radio-now__artist', view.artist));
                if (view.artist && view.song) line.appendChild(element('span', 'radio-now__dash', ' — '));
                if (view.song) line.appendChild(element('span', 'radio-now__song', view.song));
                body.appendChild(line);
            }
            if (view.stationLine) body.appendChild(element('p', 'radio-now__station', view.stationLine));
            // the timestamp belongs to the text, not to the row: as a sibling of the artwork it was
            // squeezed into a column of its own beside the title
            body.appendChild(element('p', 'radio-now__stamp',
                `read from the stream ${new Date().toLocaleTimeString('en-GB', {hour12: false})}`));
            card.appendChild(body);
            box.appendChild(card);
        } else {
            box.appendChild(element('p', `radio-now__state radio-now__state--${view.state === 'none' ? 'quiet' : 'bad'}`, view.headline));
            if (view.note) box.appendChild(element('p', 'radio-now__note', view.note));
        }

        // the technical layer: the answer exactly as it arrived, for anyone who wants to see it
        const technical = icyTechnical(result);
        if (technical.length) {
            const details = element('details', 'radio-now__raw');
            details.appendChild(element('summary', '', 'what the stream said'));
            const list = element('dl', 'radio-rows radio-rows--tight');
            for (const [label, value] of technical) {
                list.appendChild(element('dt', 'radio-rows__key', label));
                list.appendChild(element('dd', 'radio-rows__value', value));
            }
            details.appendChild(list);
            if (result.raw) {
                details.appendChild(element('p', 'radio-now__rawlabel', 'the metadata block, verbatim'));
                const pre = element('code', 'radio-code');
                pre.textContent = JSON.stringify(result.raw);
                details.appendChild(pre);
            }
            if (result.fields && Object.keys(result.fields).length) {
                details.appendChild(element('p', 'radio-now__rawlabel', 'the fields parsed out of it'));
                const parsed = element('code', 'radio-code');
                parsed.textContent = JSON.stringify(result.fields, null, 2);
                details.appendChild(parsed);
            }
            box.appendChild(details);
        }

        const again = button('Ask again', () => loadNowPlaying(station));
        again.classList.add('radio-now__again');
        box.appendChild(again);
    }

    function button(label, handler, options = {}) {
        const node = element('button', `radio-button${options.tone === 'primary' ? ' radio-button--primary' : ' radio-button--ghost'}`, label);
        node.type = 'button';
        if (options.id) node.id = options.id;
        node.addEventListener('click', handler);
        return node;
    }

    async function loadHistory(station) {
        const record = await request(`${API_HOST}/json/stations/changed/${station.uuid}?limit=20`);
        if (!Array.isArray(record.json)) {
            setStatus(`history could not be read: ${record.error || `HTTP ${record.status}`}`, 'bad');
            return;
        }
        state.history = record.json;
        renderHistory();
        setStatus(`${state.history.length} earlier version${state.history.length === 1 ? '' : 's'} of ${station.name}`, 'good');
    }

    function renderHistory() {
        const box = document.getElementById('radio-history-box');
        if (!box) return;
        box.textContent = '';
        if (!state.history.length) return;
        box.appendChild(element('h4', 'radio-history__title', `Earlier versions (${state.history.length})`));
        for (const change of state.history) {
            const row = element('div', 'radio-history__row');
            const when = String(change.lastchangetime_iso8601 || change.lastchangetime || '').replace('T', ' ').replace('Z', ' UTC');
            row.appendChild(element('span', 'radio-history__when', when));
            const diff = [];
            if (state.selected && change.name !== state.selected.raw.name) diff.push(`name ${change.name}`);
            if (state.selected && change.url !== state.selected.raw.url) diff.push(`url ${change.url}`);
            if (state.selected && change.tags !== state.selected.raw.tags) diff.push(`tags ${change.tags}`);
            row.appendChild(element('span', 'radio-history__what', diff.length ? diff.join(' · ') : 'same name, url and tags as now'));
            box.appendChild(row);
        }
    }

    /* ---------------------------------------------------------------- player -------------------------- */

    /**
     * The click counter is the directory's way of knowing a station is alive, and it is posted before the
     * stream opens so the count belongs to the station that actually got played.
     */
    async function playStation(station) {
        if (/^http:\/\//i.test(String(station.resolvedUrl || '')) && global.location.protocol === 'https:') {
            // the headphones button is the route, and saying why is kinder than a silent failure
            setStatus(`${station.name} streams over plain http, which modern browsers block on an https page — use the headphones button`, 'bad');
            return;
        }
        playerLabel.textContent = `opening ${station.name}…`;
        const counted = await request(`${API_HOST}/json/url/${station.uuid}`, {method: 'POST'});
        const target = counted.json && counted.json.url ? counted.json.url : station.resolvedUrl;
        if (!counted.ok) setStatus(`the click counter answered ${counted.error || `HTTP ${counted.status}`} — playing the stored URL instead`, 'bad');
        player.src = target;
        try {
            await player.play();
            playerLabel.textContent = `playing ${station.name}`;
            loadNowPlaying(station, {quiet: true});
            watchNowPlaying();
        } catch {
            playerLabel.textContent = `${station.name} did not start — the browser refused it (mixed content or an unsupported codec); open it in a player`;
        }
    }

    function openStream(station) {
        request(`${API_HOST}/json/url/${station.uuid}`, {method: 'POST'}).then(counted => {
            const target = counted.json && counted.json.url ? counted.json.url : station.resolvedUrl;
            if (target) global.open(target, '_blank', 'noopener,noreferrer');
        });
    }

    async function voteStation(station) {
        const record = await request(`${API_HOST}/json/vote/${station.uuid}`, {method: 'POST'});
        const answer = describeWriteResponse(record.json || {});
        setStatus(`${station.name}: ${record.error ? `did not complete — ${record.error}` : answer.message}`, answer.ok ? 'good' : 'bad');
        state.lastAnswer = {kind: 'vote', station: station.name, answer, record};
    }

    /* ---------------------------------------------------------------- the API tab --------------------- */

    /**
     * Every request this tool made, newest first, with what was sent and what came back.
     *
     * This is the answer to "I want to see the API response": not a summary of it, the body, exactly as the
     * directory wrote it — because the interesting failures are the ones a summary smooths over.
     */
    function renderApiPane() {
        if (!detailPane) return;
        detailPane.textContent = '';
        const box = element('div', 'radio-api');
        const head = element('div', 'radio-api__head');
        head.appendChild(element('h3', 'radio-api__title', `API calls (${state.apiLog.length})`));
        const copy = button('Copy log', () => copyText(apiLogText(), 'the log is on the clipboard'));
        const clear = button('Clear', () => { state.apiLog = []; renderApiPane(); });
        head.appendChild(copy);
        head.appendChild(clear);
        box.appendChild(head);

        if (!state.apiLog.length) {
            box.appendChild(element('p', 'radio-empty', 'Nothing yet. Search, open a station, or vote — every call lands here with its answer.'));
            detailPane.appendChild(box);
            return;
        }

        for (const record of state.apiLog) {
            const row = element('details', 'radio-api__row');
            const summary = element('summary', 'radio-api__summary');
            summary.appendChild(element('span', `radio-api__status radio-api__status--${record.error ? 'bad' : record.ok ? 'good' : 'warn'}`,
                record.error ? 'ERR' : String(record.status)));
            summary.appendChild(element('span', 'radio-api__method', record.method));
            summary.appendChild(element('span', 'radio-api__path', `${record.url.replace(API_HOST, '').split('?')[0]}`));
            summary.appendChild(element('span', 'radio-api__ms', `${record.ms} ms`));
            row.appendChild(summary);

            const body = element('div', 'radio-api__body');
            body.appendChild(element('p', 'radio-api__line', record.url));
            if (record.requestBody) {
                body.appendChild(element('h5', 'radio-api__subtitle', 'sent'));
                const sent = element('code', 'radio-code');
                sent.textContent = pretty(record.requestBody);
                body.appendChild(sent);
            }
            body.appendChild(element('h5', 'radio-api__subtitle', 'received'));
            const received = element('code', 'radio-code');
            received.textContent = record.error ? record.error : pretty(record.body);
            body.appendChild(received);
            row.appendChild(body);
            box.appendChild(row);
        }
        detailPane.appendChild(box);
    }

    function pretty(text) {
        try {
            return JSON.stringify(JSON.parse(text), null, 2);
        } catch {
            return String(text || '');
        }
    }

    function apiLogText() {
        const lines = [`RADIO EXPLORER — API log — ${nowIso()}`, ''];
        for (const record of state.apiLog) {
            lines.push(`${record.method} ${record.url}`);
            lines.push(`  → ${record.error ? `did not complete: ${record.error}` : `${record.status} in ${record.ms} ms`}`);
            if (record.requestBody) lines.push('  sent:', pretty(record.requestBody).split('\n').map(l => `    ${l}`).join('\n'));
            lines.push('  received:', pretty(record.error || record.body).split('\n').map(l => `    ${l}`).join('\n'));
            lines.push('');
        }
        return lines.join('\n');
    }

    /* ---------------------------------------------------------------- clipboard ------------------------ */

    async function copyText(text, message) {
        if (!text) {
            setStatus('there is nothing to copy there', 'bad');
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            setStatus(message || 'copied', 'good');
        } catch {
            setStatus(`could not reach the clipboard — select this: ${text.slice(0, 120)}`, 'bad');
        }
    }

    function currentReport() {
        const blocks = [];
        if (state.stations.length) {
            blocks.push({title: `Results (${state.stations.length})`, lines: state.stations.map(station =>
                `${station.name} · ${[station.country, streamLabel(station)].filter(Boolean).join(' · ')} · votes ${station.votes} · clicks ${station.clickcount} · ${station.uuid}`)});
        }
        if (state.selected) {
            blocks.push({title: state.selected.name, lines: stationRows(state.selected).map(([label, value]) => `${label}: ${value}`)});
        }
        if (state.history.length) {
            blocks.push({title: 'Earlier versions', lines: state.history.map(change =>
                `${change.lastchangetime_iso8601 || change.lastchangetime} · ${change.name} · ${change.url} · ${change.tags}`)});
        }
        if (state.lastAnswer) {
            blocks.push({
                title: `Last write (${state.lastAnswer.kind})`,
                lines: [state.lastAnswer.answer.message, state.lastAnswer.record.error ? `did not complete: ${state.lastAnswer.record.error}` : networkNote(state.lastAnswer.record)],
                code: state.lastAnswer.payload ? JSON.stringify(state.lastAnswer.payload, null, 2) : (state.lastAnswer.record.json ? JSON.stringify(state.lastAnswer.record.json, null, 2) : ''),
            });
        }
        if (state.lastRequest) blocks.push({title: 'Last request', lines: [networkNote(state.lastRequest)]});
        return formatRadioReport({
            input: [queryField.value, countrySelect.value, orderSelect.value].filter(Boolean).join(' · '),
            status: statusLine.textContent,
            when: nowIso(),
            blocks,
        });
    }

    async function copyStatus() {
        const text = currentReport();
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            const note = element('div', 'radio-copy-fallback');
            note.id = 'radio-copy-fallback';
            document.getElementById('radio-copy-fallback')?.remove();
            const pre = element('pre', 'radio-code');
            pre.textContent = text;
            note.appendChild(element('p', 'radio-note', 'The clipboard could not be reached here. Select the text below and copy it by hand.'));
            note.appendChild(pre);
            root.appendChild(note);
            setStatus('copied nowhere — the report is at the bottom of the view to select by hand', 'bad');
            return;
        }
        setStatus(`copied the whole screen as text (${text.length} characters)`, 'good');
    }

    /* ---------------------------------------------------------------- panel --------------------------- */

    function renderPanel() {
        const panel = document.getElementById('info-panel');
        if (!panel) return;
        panel.innerHTML = `
            <div class="radio-panel">
                <p class="radio-panel__eyebrow">radio-browser.info</p>
                <h3 class="radio-panel__title">RADIO EXPLORER</h3>
                <p class="radio-panel__lede">A window on a directory of ${'53,401'} stations, read straight from the API and played wherever the browser allows it.</p>
                <h4 class="radio-panel__heading">Reading</h4>
                <ul class="radio-panel__list">
                    <li>Search by name, country, tag, codec and bitrate, ordered by clicks, votes, trend, name or bitrate.</li>
                    <li>The whole station record: stream and resolved stream, homepage, favicon, tags, country and region, language, codec and bitrate, votes, clicks and trend, last check, and the station id.</li>
                    <li>Every earlier version of a station from the last 30 days, so a change can be seen before it is trusted.</li>
                    <li>What the station is playing right now: Icecast and Shoutcast interleave a title into the audio stream, and this page reads it through the metadata route, with the raw block and every icy header a click away.</li>
                </ul>
                <h4 class="radio-panel__heading">Voting and counting</h4>
                <ul class="radio-panel__list">
                    <li>Vote for a station, and count a click before playing, which is how the directory knows a station is alive.</li>
                    <li>Those two are the only writes here. Adding and editing a station are not offered, because the directory refuses submissions that come without an account — the form was removed instead of being left to fail.</li>
                </ul>
                <h4 class="radio-panel__heading">What it will not pretend</h4>
                <ul class="radio-panel__list">
                    <li>A station that streams over plain http usually will not play here: modern browsers block insecure audio on an https page. An HLS stream has no route through an &lt;audio&gt; element either. Both are reported with the reason and a headphones button that opens the stream in a player.</li>
                    <li>A vote and a click are counted once per call; the directory also weighs them by address, so a page cannot inflate them and this one does not try.</li>
                    <li>A failed request is reported as unreadable here — a blocker, an offline machine and a missing header look identical from inside a page.</li>
                </ul>
                <p class="radio-panel__hint">Copy status takes the whole screen as text: results, the open station, its history, the last write and the API's own words.</p>
            </div>`;
        panel.hidden = false;
        // the board's panel is hidden by default and only `active` reveals it; setting innerHTML alone
        // left the description rendered but invisible
        panel.classList.add('active');
    }

    /* ---------------------------------------------------------------- lifecycle ------------------------ */

    function reset() {
        queryField.value = '';
        countrySelect.value = '';
        orderSelect.value = 'clickcount';
        state.stations = [];
        state.selected = null;
        state.history = [];
        state.lastAnswer = null;
        listPane.textContent = '';
        listPane.appendChild(element('p', 'radio-empty', 'Search, then open a station to read it, play it, or vote for it.'));
        state.apiLog = [];
        stopWatchingNowPlaying();
        state.nowPlaying = {station: null, result: null};
        root.classList.remove('is-results', 'has-station');
        state.mode = 'search';
        setTab('station');
        setStatus('');
        player.pause();
        player.removeAttribute('src');
        playerLabel.textContent = 'nothing playing';
        document.getElementById('radio-copy-fallback')?.remove();
        queryField.focus();
    }

    function open() {
        if (!ensureShell()) return;
        state.open = true;
        root.hidden = false;
        renderPanel();
        for (const cube of container.querySelectorAll('.back-button')) {
            cube.dataset.radioHidden = cube.style.display || '';
            cube.style.display = 'none';
        }
        queryField.focus();
    }

    function close() {
        state.open = false;
        stopWatchingNowPlaying();
        state.nowPlaying = {station: null, result: null};
        if (root) { root.hidden = true; root.classList.remove('is-results', 'has-station'); }
        state.mode = 'search';
        container?.classList.remove('has-radio');
        // only take the panel away if it is still showing this tool's description
        const panel = document.getElementById('info-panel');
        if (panel && panel.querySelector('.radio-panel')) {
            panel.classList.remove('active');
            panel.hidden = false;
            panel.textContent = '';
        }
        for (const cube of container ? container.querySelectorAll('.back-button[data-radio-hidden]') : []) {
            cube.style.display = cube.dataset.radioHidden || '';
            delete cube.dataset.radioHidden;
        }
    }

    global.radioView = {open, close, isOpen: () => state.open};
})(window);
