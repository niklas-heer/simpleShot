import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import worker from "./worker.mjs";
const at = (path) => fileURLToPath(new URL(path, import.meta.url));

test("only fixed, empty, same-origin POSTs reach the private counters", async () => {
  const origin = "https://simpleshot.nheer.io";
  const calls = [];
  const limits = [];
  const env = {
    COUNTERS: { record: async (action) => calls.push(action) > 0 },
    EVENT_LIMIT: { limit: async ({ key }) => ({ success: limits.push(key) > 0 }) },
  };
  const send = async (action, headers = {}, options = {}) =>
    (
      await worker.fetch(
        new Request((options.origin ?? origin) + "/_events/" + action, {
          method: "POST",
          headers: { Origin: origin, "Sec-Fetch-Site": "same-origin", "X-Site-Event": "1", ...headers },
          ...options,
        }),
        env,
      )
    ).status;
  for (const headers of [
    { DNT: "1" },
    { "Sec-GPC": "1" },
    { Origin: "https://example.org" },
    { "Sec-Fetch-Site": "same-site" },
    { "User-Agent": "HeadlessChrome" },
    { "User-Agent": "Googlebot/2.1" },
    { "X-Site-Event": "0" },
  ])
    assert.equal(await send("view", headers), 204);
  assert.equal(await send("select", {}, { body: "private text" }), 204);
  assert.equal(await send("view", {}, { origin: "https://simpleshot.example.workers.dev" }), 204);
  assert.equal(await send("view?task=test"), 404);
  for (const action of ["other", "edit/1", "", "constructor"]) assert.equal(await send(action), 404);
  assert.equal(await send("view", {}, { method: "GET" }), 405);
  assert.deepEqual([calls, limits], [[], []]);
  const actions = ["view", "select", "capture", "name", "share", "copy", "github"];
  for (const action of actions) assert.equal(await send(action), 204);
  assert.deepEqual([calls, limits], [actions, actions]);
  env.EVENT_LIMIT.limit = async () => ({ success: false });
  assert.equal(await send("view"), 204);
  assert.deepEqual(calls, actions);
  env.EVENT_LIMIT.limit = async () => {
    throw Error("unavailable");
  };
  assert.equal(await send("view"), 503);
});

test("the production configuration needs a Worker name and keeps it out of Git", () => {
  const file = at(".wrangler/production.json");
  const kept = existsSync(file) ? readFileSync(file) : null;
  const configure = (name) => spawnSync(process.execPath, [at("config.mjs")], { env: { ...process.env, COUNTER_SERVICE: name } }).status;
  try {
    assert.notEqual(configure(""), 0);
    assert.notEqual(configure("https://example.org"), 0);
    assert.equal(configure("example-counters"), 0);
    const config = JSON.parse(readFileSync(file, "utf8"));
    assert.deepEqual(config.services, [{ binding: "COUNTERS", service: "example-counters", entrypoint: "SimpleShotMetrics" }]);
    assert.equal(config.name, "simpleshot");
    assert.equal(config.main, "../worker.mjs");
    assert.equal(config.assets.directory, "../dist");
    assert.deepEqual(config.ratelimits, [{ name: "EVENT_LIMIT", namespace_id: "16122112", simple: { limit: 120, period: 60 } }]);
    assert.deepEqual([config.workers_dev, config.preview_urls], [false, false]);
    assert.deepEqual(config.routes, [{ pattern: "simpleshot.nheer.io", custom_domain: true }]);
    assert.equal(spawnSync("git", ["check-ignore", "-q", file], { cwd: at("..") }).status, 0);
  } finally {
    if (kept) writeFileSync(file, kept, { mode: 0o600 });
    else rmSync(file, { force: true });
  }
});

import { alphabets, command, desktop, draw, move, presets, resize, stem } from "./public/model.mjs";

test("the public build contains only the demo and preserves the 960 × 600 coordinate system", () => {
  const page = readFileSync(at("dist/index.html"), "utf8");
  const svg = readFileSync(at("dist/desktop.svg"), "utf8");
  assert.ok(page.includes('width="960" height="600"'));
  assert.ok(svg.includes('viewBox="0 0 960 600"'));
  for (const file of ["simpleShot", "simpleShot.go", "simpleShot-sample.gcfg", "Godeps", "config.mjs", ".wrangler"])
    assert.equal(existsSync(at("dist/" + file)), false);
});

test("names use each dictionary and byte modulo from simpleShot 0.2.0", () => {
  const code = readFileSync(at("../simpleShot.go"), "utf8");
  for (const [alphabet, chars] of Object.entries(alphabets)) {
    assert.ok(code.includes('dictionary = "' + chars + '"'));
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    assert.equal(stem({ length: bytes.length, alphabet }, bytes), chars.repeat(26).slice(0, 256));
    for (const length of [4, 6, 8, 10, 12]) {
      const file = stem({ length, alphabet });
      assert.equal(file.length, length);
      assert.ok([...file].every(c => chars.includes(c)));
    }
  }
  assert.equal(stem({ length: 6, alphabet: "alphanum" }, [0, 10, 35, 36, 61, 255]), "0AZaz7");
});

test("only explicit options and a simulated share add flags", () => {
  const defaults = { alphabet: "alphanum", length: 6, type: "jpg" };
  assert.equal(command(defaults, false), "simpleShot --select");
  assert.equal(command(defaults, true), "simpleShot --select --upload");
  assert.equal(command({ length: 12, alphabet: "number", type: "png" }, true),
    "simpleShot --select --name-length 12 --name-alphabet number --type png --upload");
});

test("drawing in any direction, moving and resizing never escape the artwork", () => {
  const a = { x: 15, y: 80 };
  const b = { x: 530, y: 453 };
  assert.deepEqual(draw(a, b), draw(b, a));
  assert.deepEqual(draw(a, b), { x: 15, y: 80, w: 515, h: 373 });
  assert.deepEqual(move(presets.all, 100, -90), desktop);
  assert.deepEqual(resize(presets.lighthouse, 1000, -900), { x: 430, y: 80, w: 530, h: 96 });
  for (const x of [0, 1, 80, 391, 904, 960]) {
    for (const y of [0, 74, 222, 590, 600]) {
      for (const d of [-1000, -44, 0, 56, 999]) {
        const box = draw({ x, y }, { x: x + d, y: y + d });
        for (const crop of [box, move(box, d, d), resize(box, d, d)]) {
          assert.ok(crop.w >= 96 && crop.h >= 96);
          assert.ok(crop.x >= 0 && crop.y >= 0);
          assert.ok(crop.x + crop.w <= 960 && crop.y + crop.h <= 600);
        }
      }
    }
  }
});
