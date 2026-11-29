// The Radio Explorer's metadata layer: what the card says for each kind of answer, and what the technical
// block shows. These are pure functions of the route's JSON, which is why they can be tested without a
// browser — the route itself is covered by the woopod suite (server/icyMetadata.mjs).

import assert from "node:assert/strict";
import test from "node:test";

import { ICY_ENDPOINT, describeIcy, icyQuery, icyTechnical } from "../radioModel.mjs";

test("the metadata address encodes the stream", () => {
    const query = icyQuery("https://ice1.somafm.com/groovesalad-128-mp3");
    assert.equal(query, `${ICY_ENDPOINT}?u=${encodeURIComponent("https://ice1.somafm.com/groovesalad-128-mp3")}`);
    assert.ok(query.includes("%3A%2F%2F"), "the scheme and slashes must be encoded");
});

test("a title answer becomes the card, with the split underneath", () => {
    const view = describeIcy({
        ok: true,
        title: "Kick Bong - 2 Seasons (Side Liner Remix)",
        artist: "Kick Bong",
        song: "2 Seasons (Side Liner Remix)",
        artwork: "https://somafm.com/logos/512/groovesalad512.jpg",
        icy: { name: "Groove Salad", genre: "Ambient Chill", br: "128" },
    });
    assert.equal(view.state, "title");
    assert.equal(view.headline, "Kick Bong - 2 Seasons (Side Liner Remix)");
    assert.equal(view.artist, "Kick Bong");
    assert.equal(view.song, "2 Seasons (Side Liner Remix)");
    assert.equal(view.artwork, "https://somafm.com/logos/512/groovesalad512.jpg");
    assert.equal(view.stationLine, "Groove Salad · Ambient Chill · 128 kbps");
});

test("a station with no icy-metaint is explained, not called a failure", () => {
    const view = describeIcy({ ok: false, reason: "no-icy-metadata", metaint: 0, detail: "the station did not offer icy-metaint" });
    assert.equal(view.state, "none");
    assert.match(view.headline, /no in-stream metadata/);
    assert.match(view.note, /audio only/);
});

test("a refusal and a timeout say different things", () => {
    const refused = describeIcy({ ok: false, reason: "forbidden-destination", detail: "127.0.0.1 is not a public address" });
    const slow = describeIcy({ ok: false, reason: "timeout", detail: "no metadata block within 8 seconds" });
    assert.equal(refused.state, "error");
    assert.equal(slow.state, "error");
    assert.notEqual(refused.headline, slow.headline);
    assert.match(refused.note, /public addresses/);
    assert.match(slow.headline, /did not answer/);
});

test("an unknown reason still produces something a reader can act on", () => {
    const view = describeIcy({ ok: false, reason: "something-new", detail: "a detail nobody expected" });
    assert.equal(view.state, "error");
    assert.match(view.headline, /could not be read/);
    assert.equal(view.note, "a detail nobody expected");
});

test("the pending state is its own sentence", () => {
    assert.equal(describeIcy(null).state, "pending");
    assert.equal(describeIcy({ pending: true }).state, "pending");
    assert.match(describeIcy(null).headline, /asking the station/);
});

test("the technical block keeps the station's own headers and drops the empty ones", () => {
    const rows = icyTechnical({
        ok: true,
        url: "http://mp3.rtvslo.si:8000/val202",
        status: 200,
        contentType: "audio/aac",
        server: "Icecast 2.4.4",
        metaint: 16000,
        bytesRead: 16378,
        blocksSeen: 1,
        elapsedMs: 377,
        icy: { name: "Val 202", br: "192", pub: "1" },
    });
    const labels = rows.map(([label]) => label);
    assert.deepEqual(labels, ["stream", "HTTP", "content-type", "server", "icy-metaint", "icy-name", "icy-br", "icy-pub",
        "bytes read", "blocks seen", "answered in"]);
    const map = new Map(rows);
    assert.equal(map.get("icy-metaint"), "16000");
    assert.equal(map.get("bytes read"), "16,378 bytes before the block");
    assert.equal(map.get("answered in"), "377 ms");
    assert.equal(map.has("icy-genre"), false, "a header the station did not send is not invented");
});

test("a pending or empty answer has nothing technical to show", () => {
    assert.deepEqual(icyTechnical(null), []);
    assert.deepEqual(icyTechnical({ pending: true }), []);
});
