// A view's close() is called by renderBrain() before the board is drawn — including on the very first
// paint, when the view's shell does not exist yet. A close() that touches a DOM node without checking
// throws inside renderBrain and leaves the reader with an empty board: exactly what PSWD SAFE did when
// it first shipped. These are static checks because that is what catches this without a browser.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

test("PSWD SAFE's status writer survives being called before the shell exists", () => {
    const file = source("pswdSafe.js");
    assert.match(file, /function setStatus\(text, level = ''\) \{\n        if \(!statusLine\) return;/,
        "setStatus must return early when there is no status element yet");
    // either shape is fine, the point is that the wipe only happens when there is a shell to wipe
    assert.match(file, /if \(root\) \{\n            wipe\(\);|if \(root\) wipe\(\);/,
        "close() must not wipe a shell it never built");
});

test("every board view guards the shell it may never have built", () => {
    for (const name of ["stringMatch.js", "pswdSafe.js"]) {
        const file = source(name);
        const start = file.indexOf("function close()");
        assert.ok(start > 0, `${name}: close() not found`);
        const body = file.slice(start, start + 700);
        assert.match(body, /if \(root\)/, `${name}: close() must check for its own root before writing to it`);
        assert.match(file, /global\.\w+View = \{ open, close, isOpen:/, `${name}: must expose open/close/isOpen`);
    }
});
