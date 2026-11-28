// RADIO EXPLORER — the board's window on radio-browser.info, reading and writing.
//
// The rules live in radioModel.mjs and are covered by node --test. This file is the view, the network and
// the player, and it keeps four promises:
//
//   * every request is a plain GET or POST with no custom headers, because the API's preflight allows only
//     `origin, x-requested-with, content-type, user-agent` — a house header would fail the preflight and
//     look like the API was down;
//   * a write is previewed before it is sent: the exact JSON body is on screen first, and the API's own
//     words come back afterwards, refusals included;
//   * a station is connected to the directory the honest way — the click counter is posted before the
//     stream opens, so the station that got played is the station that got credited;
//   * nothing is added, edited or voted by this page on its own. Every write is a button a person pressed.

import {
    API_HOST,
    buildStationPayload,
    countryOptions,
    curatorNote,
    describeWriteResponse,
    formatRadioReport,
    normaliseStation,
    playability,
    searchUrl,
    stationRows,
    streamLabel,
    summariseStats,
} from './radioModel.mjs?v=1';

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
        countries: [],
        lastAnswer: null,
        lastRequest: null,
        submitting: false,
        problems: [],
        tab: 'station',
        apiLog: [],
        editingUuid: '',
        contributeSource: null,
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
            ['contribute', 'Contribute', 'covers, links, details'],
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
        const play = element('button', 'radio-button radio-button--small', playable.ok ? '▶ Play' : '↗ Open');
        play.type = 'button';
        play.title = playable.ok ? 'Count the click, then play here' : playable.reason;
        play.addEventListener('click', () => (playable.ok ? playStation(station) : openStream(station)));
        actions.appendChild(play);
        actions.appendChild(element('span', 'radio-row__count', station.votes ? `${station.votes.toLocaleString('en-US')} votes` : ''));
        row.appendChild(actions);
        return row;
    }

    /* ---------------------------------------------------------------- one station -------------------- */

    async function openStation(station) {
        state.selected = station;
        root.classList.add('has-station');
        state.history = [];
        state.contributeSource = null;
        state.editingUuid = '';
        setTab('station');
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
        if (state.tab === 'contribute') { renderContributePane(state.contributeSource); return; }
        renderStationPane();
    }

    function startContribution(station) {
        state.contributeSource = station || null;
        state.editingUuid = station?.uuid || '';
        setTab('contribute');
    }

    /* ---------------------------------------------------------------- the station --------------------- */

    function renderStationPane() {
        const station = state.selected;
        if (!station) {
            detailPane.appendChild(element('p', 'radio-empty',
                'Search, then open a station to read it, play it, vote for it, or contribute to its entry.'));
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
        if (!playable.ok) card.appendChild(element('p', 'radio-note', `Cannot play here: ${playable.reason}.`));

        const actions = element('div', 'radio-detail__actions');
        actions.appendChild(button(playable.ok ? '▶ Play here' : '↗ Open the stream', () => (playable.ok ? playStation(station) : openStream(station))));
        actions.appendChild(button('Copy stream URL', () => copyText(station.resolvedUrl, 'stream URL copied')));
        actions.appendChild(button('Vote for it', () => voteStation(station)));
        actions.appendChild(button('History', () => loadHistory(station), {id: 'radio-history'}));
        actions.appendChild(button('Contribute to this entry', () => startContribution(station), {tone: 'primary'}));
        actions.appendChild(button('Add a new station', () => startContribution(null)));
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
            row.appendChild(button('Restore these values', () => startContribution(normaliseStation(change)), {tone: 'ghost'}));
            box.appendChild(row);
        }
    }

    /* ---------------------------------------------------------------- player -------------------------- */

    /**
     * The click counter is the directory's way of knowing a station is alive, and it is posted before the
     * stream opens so the count belongs to the station that actually got played.
     */
    async function playStation(station) {
        playerLabel.textContent = `opening ${station.name}…`;
        const counted = await request(`${API_HOST}/json/url/${station.uuid}`, {method: 'POST'});
        const target = counted.json && counted.json.url ? counted.json.url : station.resolvedUrl;
        if (!counted.ok) setStatus(`the click counter answered ${counted.error || `HTTP ${counted.status}`} — playing the stored URL instead`, 'bad');
        player.src = target;
        try {
            await player.play();
            playerLabel.textContent = `playing ${station.name}`;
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

    /* ---------------------------------------------------------------- curation ------------------------ */

    /**
     * The contribution pane: everything the directory accepts, grouped the way a person thinks about it,
     * with the exact JSON body shown before it is sent and the API's own answer afterwards.
     *
     * Covers, links and details are all here because they are all the same POST /json/add: the directory
     * has no per-field route, so the whole station is written at once — and for an existing station that
     * means a new version, not a patch.
     */
    function renderContributePane(source) {
        const editing = Boolean(source && source.uuid);
        const value = source ? {
            name: source.raw?.name ?? source.name ?? '',
            url: source.raw?.url ?? source.url ?? '',
            homepage: source.raw?.homepage ?? source.homepage ?? '',
            favicon: source.raw?.favicon ?? source.favicon ?? '',
            countrycode: source.raw?.countrycode ?? source.countrycode ?? '',
            state: source.raw?.state ?? source.state ?? '',
            language: source.raw?.language ?? source.language ?? '',
            tags: Array.isArray(source.tags) ? source.tags.join(',') : String(source.raw?.tags ?? ''),
            geo_lat: source.raw?.geo_lat != null ? String(source.raw.geo_lat) : '',
            geo_long: source.raw?.geo_long != null ? String(source.raw.geo_long) : '',
        } : {};

        const box = element('div', 'radio-contribute');
        box.appendChild(element('h3', 'radio-contribute__title', editing ? `Update ${value.name || 'this station'}` : 'Add a station'));

        const notice = element('p', 'radio-contribute__note');
        notice.textContent = editing
            ? 'The directory has no per-field edit route. Everything posted here becomes a new version of this station, and the previous version stays in its history for 30 days — so check the fields you are not changing.'
            : 'A new entry in the directory. Covers, homepages and details all travel in the same POST, so nothing here is optional in a second step.';
        box.appendChild(notice);

        const inputs = {};
        const field = (key, label, options = {}) => {
            const wrap = element('label', `radio-field radio-field--${key}`);
            wrap.appendChild(element('span', 'radio-field__label', label));
            const input = element(options.multiline ? 'textarea' : 'input', 'radio-field__input');
            if (options.multiline) input.rows = 3;
            input.type = 'text';
            input.id = `radio-field-${key}`;
            input.value = value[key] || '';
            input.placeholder = options.placeholder || '';
            input.spellcheck = false;
            input.autocomplete = 'off';
            input.addEventListener('input', () => { preview(); if (key === 'favicon') paintCover(); });
            inputs[key] = input;
            wrap.appendChild(input);
            if (options.hint) wrap.appendChild(element('span', 'radio-field__hint', options.hint));
            return wrap;
        };

        const group = (title, hint, children) => {
            const section = element('fieldset', 'radio-group');
            section.appendChild(element('legend', 'radio-group__title', title));
            if (hint) section.appendChild(element('p', 'radio-group__hint', hint));
            const grid = element('div', 'radio-group__grid');
            for (const child of children) grid.appendChild(child);
            section.appendChild(grid);
            return section;
        };

        // --- identity
        box.appendChild(group('Station', 'The two fields the directory insists on.', [
            field('name', 'Name', {placeholder: 'Radio Student'}),
            field('url', 'Stream URL', {placeholder: 'https://stream.example.com:8000/live'}),
        ]));

        // --- links and artwork, with the cover shown rather than described
        const cover = element('div', 'radio-cover');
        const coverImage = element('img', 'radio-cover__image');
        coverImage.alt = 'cover preview';
        coverImage.addEventListener('error', () => { coverImage.removeAttribute('src'); coverImage.classList.add('is-missing'); });
        coverImage.addEventListener('load', () => coverImage.classList.remove('is-missing'));
        const coverNote = element('p', 'radio-cover__note', 'A cover is the favicon URL the directory stores. Paste one and it is shown here before anything is sent.');
        cover.appendChild(coverImage);
        cover.appendChild(coverNote);

        box.appendChild(group('Links and cover', 'The homepage a listener lands on, and the image the directory shows.', [
            field('homepage', 'Homepage', {placeholder: 'https://www.radiostudent.si/'}),
            field('favicon', 'Cover / favicon URL', {placeholder: 'https://…/logo.png', hint: 'jpg, png or webp — the directory keeps the address, not the file'}),
            cover,
        ]));

        // --- place and tags
        box.appendChild(group('Place and tags', 'Where the station is, what it speaks, how it is filed.', [
            field('countrycode', 'Country code', {placeholder: 'SI'}),
            field('state', 'State / region', {placeholder: 'Ljubljana'}),
            field('language', 'Language', {placeholder: 'slovene'}),
            field('tags', 'Tags', {placeholder: 'college, alternative, talk', hint: 'comma separated; lower case and duplicates are tidied before sending'}),
        ]));

        box.appendChild(group('On the map (optional)', 'Decimal degrees, if the station publishes a location.', [
            field('geo_lat', 'Latitude', {placeholder: '46.0569'}),
            field('geo_long', 'Longitude', {placeholder: '14.5058'}),
        ]));

        const previewBox = element('code', 'radio-code radio-contribute__payload');
        previewBox.id = 'radio-payload';
        box.appendChild(element('h4', 'radio-contribute__subtitle', 'What will be sent'));
        box.appendChild(previewBox);

        const problemsBox = element('ul', 'radio-problems');
        problemsBox.id = 'radio-problems';
        box.appendChild(problemsBox);

        const actions = element('div', 'radio-contribute__actions');
        const send = element('button', 'radio-button radio-button--primary', editing ? 'Send this update' : 'Add this station');
        send.type = 'button';
        send.id = 'radio-submit';
        send.addEventListener('click', () => submitStation(inputs, editing));
        const duplicate = element('button', 'radio-button radio-button--ghost', 'Is this stream already listed?');
        duplicate.type = 'button';
        duplicate.id = 'radio-duplicate';
        duplicate.addEventListener('click', () => checkDuplicate(inputs));
        const cancel = element('button', 'radio-button radio-button--ghost', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', () => setTab('station'));
        actions.appendChild(send);
        actions.appendChild(duplicate);
        actions.appendChild(cancel);
        box.appendChild(actions);

        const answer = element('div', 'radio-answer');
        answer.id = 'radio-answer';
        box.appendChild(answer);

        const duplicateBox = element('div', 'radio-duplicate-result');
        duplicateBox.id = 'radio-duplicate-result';
        box.appendChild(duplicateBox);

        function paintCover() {
            const address = inputs.favicon.value.trim();
            if (!address) { coverImage.removeAttribute('src'); coverImage.classList.add('is-missing'); return; }
            coverImage.src = address;
        }

        function preview() {
            const built = buildStationPayload({
                stationuuid: state.editingUuid,
                ...Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value])),
            });
            state.problems = built.problems;
            previewBox.textContent = JSON.stringify(built.payload, null, 2);
            problemsBox.textContent = '';
            for (const problem of built.problems) {
                problemsBox.appendChild(element('li', `radio-problems__item radio-problems__item--${problem.level}`,
                    `${problem.field}: ${problem.text}`));
            }
            send.disabled = !built.ok;
            send.title = built.ok ? '' : 'fix the errors above first';
            return built;
        }

        detailPane.appendChild(box);
        preview();
        paintCover();
        const first = inputs.name;
        if (first) { first.focus(); first.setSelectionRange?.(first.value.length, first.value.length); }
    }

    /** "Is this stream already listed?" — the directory can answer that itself, before a duplicate is made. */
    async function checkDuplicate(inputs) {
        const box = document.getElementById('radio-duplicate-result');
        const url = inputs.url.value.trim();
        if (!box) return;
        box.textContent = '';
        if (!url) { box.appendChild(element('p', 'radio-note', 'a stream URL is needed to look it up')); return; }
        box.appendChild(element('p', 'radio-note', 'asking the directory…'));
        const record = await request(`${API_HOST}/json/stations/byurl?url=${encodeURIComponent(url)}`);
        box.textContent = '';
        const found = Array.isArray(record.json) ? record.json : [];
        if (!found.length) {
            box.appendChild(element('p', 'radio-note', record.error
                ? `the lookup did not complete: ${record.error}`
                : 'no station in the directory carries that stream URL — a new entry would not duplicate one'));
            return;
        }
        box.appendChild(element('p', 'radio-note', `${found.length} station${found.length === 1 ? '' : 's'} already use that URL:`));
        for (const raw of found.slice(0, 5)) {
            const station = normaliseStation(raw);
            const row = element('div', 'radio-row radio-row--compact');
            const text = element('div', 'radio-row__text');
            text.appendChild(element('p', 'radio-row__name', station.name));
            text.appendChild(element('p', 'radio-row__meta', [station.country, streamLabel(station), station.uuid].filter(Boolean).join(' · ')));
            row.appendChild(text);
            const openIt = element('button', 'radio-button radio-button--small', 'Open it');
            openIt.type = 'button';
            openIt.addEventListener('click', () => { openStation(station); setTab('station'); });
            row.appendChild(openIt);
            box.appendChild(row);
        }
    }

    async function submitStation(inputs, editing) {
        if (state.submitting) return;
        const built = buildStationPayload({
            stationuuid: editing ? state.editingUuid : '',
            ...Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value])),
        });
        if (!built.ok) {
            setStatus('the form still has errors — nothing was sent', 'bad');
            return;
        }
        state.submitting = true;
        const answerBox = document.getElementById('radio-answer');
        if (answerBox) {
            answerBox.textContent = '';
            answerBox.appendChild(element('p', 'radio-answer__line radio-answer__line--meta',
                `sending as ${curatorNote(editing ? 'update' : 'new station')}…`));
        }
        const record = await request(`${API_HOST}/json/add`, {method: 'POST', body: JSON.stringify(built.payload)});
        state.submitting = false;
        const answer = describeWriteResponse(record.json || {});
        state.lastAnswer = {kind: editing ? 'update' : 'add', answer, record, payload: built.payload};
        if (!answerBox) return;
        answerBox.textContent = '';
        answerBox.appendChild(element('p', `radio-answer__line radio-answer__line--${answer.ok ? 'good' : 'bad'}`,
            record.error ? `did not complete — ${record.error}` : answer.message));
        answerBox.appendChild(element('p', 'radio-answer__line radio-answer__line--meta', networkNote(record)));
        if (answer.uuid) {
            answerBox.appendChild(element('p', 'radio-answer__line', `station id ${answer.uuid}`));
            const view = button('Open the station as the directory now has it', async () => {
                const fresh = await request(`${API_HOST}/json/stations/byuuid/${answer.uuid}`);
                if (Array.isArray(fresh.json) && fresh.json.length) { openStation(normaliseStation(fresh.json[0])); setTab('station'); }
            });
            answerBox.appendChild(view);
        }
        setStatus(answer.ok ? `the directory accepted it: ${answer.message}` : `the directory refused it: ${answer.message}`, answer.ok ? 'good' : 'bad');
        if (state.tab === 'api') renderApiPane();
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
            box.appendChild(element('p', 'radio-empty', 'Nothing yet. Search, open a station, vote, or contribute — every call lands here with its answer.'));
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
                <p class="radio-panel__lede">A window on a directory of ${'53,401'} stations that anyone can read and anyone can correct. Reading is free; writing is a decision, so every write is previewed first.</p>
                <h4 class="radio-panel__heading">Reading</h4>
                <ul class="radio-panel__list">
                    <li>Search by name, country, tag, codec and bitrate, ordered by clicks, votes, trend, name or bitrate.</li>
                    <li>The whole station record: stream and resolved stream, homepage, favicon, tags, country and region, language, codec and bitrate, votes, clicks and trend, last check, and the station id.</li>
                    <li>Every earlier version of a station from the last 30 days, so a change can be seen before it is trusted.</li>
                </ul>
                <h4 class="radio-panel__heading">Writing, as ${'domen.si — stations curator'}</h4>
                <ul class="radio-panel__list">
                    <li>Add a station: the API's own fields, with the exact JSON shown before it is sent.</li>
                    <li>Update a station: the directory has no edit route, so a station carrying its own id is written as a new version — the old one stays in the history.</li>
                    <li>Vote for a station, and count a click before playing, which is how the directory knows a station is alive.</li>
                </ul>
                <h4 class="radio-panel__heading">What it will not pretend</h4>
                <ul class="radio-panel__list">
                    <li>A plain-http stream cannot play from an https page, and an HLS stream has no route through an &lt;audio&gt; element. Both are reported with the reason and an offer to open the stream elsewhere.</li>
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
        listPane.appendChild(element('p', 'radio-empty', 'Search, then open a station to read it, play it, vote for it, or contribute to its entry.'));
        state.apiLog = [];
        state.contributeSource = null;
        state.editingUuid = '';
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
