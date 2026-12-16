const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, webkit } = require("playwright");

const origin = "https://simpleshot.nheer.io";
const live = process.argv.includes("--live");
const policy = fs.readFileSync(path.join(__dirname, "public/_headers"), "utf8")
  .match(/Content-Security-Policy: (.*)/)[1];
const errors = [];

async function open(browser, options, mode) {
  const page = await browser.newPage({ reducedMotion: "reduce", ...options });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.origin !== origin || url.pathname.startsWith("/_events/")) errors.push(url.pathname);
  });
  if (live) {
    await page.route("**/_events/**", route => route.abort());
  } else {
    // All non-static requests are errors, including any real counter calls.
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || url.pathname.startsWith("/_events/")) return route.abort();
      const file = path.join(__dirname, "dist", url.pathname === "/" ? "index.html" : url.pathname);
      return route.fulfill({ path: file, headers: { "content-security-policy": policy } });
    });
  }
  if (mode) await page.addInitScript((mode) => {
    Object.defineProperties(navigator, {
      webdriver: { value: mode === "automated" },
      doNotTrack: { value: mode === "dnt" ? "1" : "0" },
      globalPrivacyControl: { value: mode === "gpc" },
    });
    if (mode === "hidden") Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    window.sent = [];
    window.fetch = (url, init) => {
      window.sent.push([url, init]);
      return Promise.reject(Error("Offline"));
    };
    document.addEventListener("click", (e) => { if (e.target.closest("a")) e.preventDefault(); });
  }, mode);
  const response = await page.goto(origin + "/#demo");
  assert.equal(response.status(), 200);
  assert.equal(response.headers()["content-security-policy"], policy);
  if (live) {
    assert.equal(response.headers()["referrer-policy"], "no-referrer");
    assert.equal(response.headers()["x-frame-options"], "DENY");
    assert.equal(response.headers()["set-cookie"], undefined);
  }
  await page.waitForSelector("#capture:enabled");
  return page;
}

async function accessibility(page) {
  await page.evaluate(fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const issues = await page.evaluate(async () =>
    (await window.axe.run()).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]));
  assert.deepEqual(issues, []);
}

async function clipboard(page, fail = false) {
  await page.evaluate((fail) => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: async text => {
        if (fail) throw Error("Blocked");
        window.lastCopy = text;
      } },
    });
  }, fail);
}

async function privacy(browser) {
  for (const mode of ["normal", "automated", "dnt", "gpc", "hidden"]) {
    const page = await open(browser, {}, mode);
    if (mode === "hidden") {
      assert.deepEqual(await page.evaluate(() => window.sent), []);
      await page.evaluate(() => {
        delete document.visibilityState;
        document.dispatchEvent(new Event("visibilitychange"));
      });
    }
    const enabled = ["normal", "hidden"].includes(mode);
    await clipboard(page, true);
    await page.click("#copy");
    assert.ok((await page.innerText("#copy")).includes("Select"));
    assert.deepEqual(await page.evaluate(() => window.sent.map(([url]) => url)),
      enabled ? ["/_events/view"] : []);
    await clipboard(page);
    for (let pass = 0; pass < 2; pass++) {
      await page.click("[data-preset=sailboat]");
      await page.click("#generate");
      await page.click("#capture");
      await page.click("#share");
      await page.click("#copy");
      await page.locator("[data-event=github]").first().click();
      await page.click("#again");
    }
    const expected = enabled ? ["view", "select", "name", "capture", "share", "copy", "github"] : [];
    assert.deepEqual(await page.evaluate(() => window.sent), expected.map((name) => ["/_events/" + name, {
      method: "POST", headers: { "X-Site-Event": "1" }, keepalive: true,
      credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    }]));
    await page.close();
  }
}

async function desktop(browser) {
  const page = await open(browser, { viewport: { width: 1440, height: 1010 } });
  assert.equal(await page.locator("link[rel=canonical]").getAttribute("href"), origin + "/");
  for (const href of ["https://nheer.io/?v=1", "https://github.com/niklas-heer/simpleShot",
    "https://github.com/niklas-heer/simpleShot/blob/master/simpleShot.go"])
    assert.ok(await page.locator('a[href="' + href + '"]').count(), href);
  assert.match(await page.innerText("#filename"), /^[A-Za-z0-9]{6}\.jpg$/);
  assert.equal(await page.innerText("#command"), "simpleShot --select");
  assert.equal(await page.innerText("#size"), "400 × 320 px");
  await accessibility(page);
  // A real pixel comparison between the crop and a patch on the whole desktop.
  assert.ok(await page.evaluate(() => {
    const full = document.createElement("canvas");
    full.width = 960;
    full.height = 600;
    const context = full.getContext("2d");
    context.drawImage(document.querySelector("#scene"), 0, 0);
    const expected = context.getImageData(430, 80, 400, 320).data;
    const actual = document.querySelector("canvas").getContext("2d").getImageData(0, 0, 400, 320).data;
    return new Set(expected).size > 40 && expected.every((value, i) => value === actual[i]);
  }));
  const r = await page.locator("#screen").boundingBox();
  async function drag(fromX, fromY, toX, toY) {
    await page.mouse.move(r.x + r.width * fromX, r.y + r.height * fromY);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width * toX, r.y + r.height * toY, { steps: 4 });
    await page.mouse.up();
  }
  await drag(.1, .2, .4, .6);
  assert.ok(await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    return Math.abs(canvas.width - 288) <= 2 && Math.abs(canvas.height - 240) <= 2;
  }));
  const before = await page.innerText("#size");
  await drag(.2, .3, .3, .4);
  assert.equal(await page.innerText("#size"), before);
  await drag(.5, .7, .85, .95);
  assert.notEqual(await page.innerText("#size"), before);
  await page.click("[data-preset=lighthouse]");
  await page.focus("#area");
  for (const key of ["ArrowRight", "ArrowUp", "Shift+ArrowLeft", "Shift+ArrowDown"])
    await page.keyboard.press(key);
  assert.equal(await page.textContent("#position"), "392 by 328 pixels at 438, 72");
  await page.selectOption("#alphabet", "number");
  await page.selectOption("#length", "12");
  await page.selectOption("#type", "png");
  const filename = await page.innerText("#filename");
  assert.match(filename, /^\d{12}\.png$/);
  await page.focus("#area");
  await page.keyboard.press("Enter");
  assert.ok((await page.innerText("#result")).includes(filename));
  await page.keyboard.press("Space");
  assert.equal(await page.innerText("#url"), "https://shots.example/" + filename);
  const command = "simpleShot --select --name-length 12 --name-alphabet number --type png --upload";
  assert.equal(await page.innerText("#command"), command);
  await clipboard(page);
  await page.click("#copy");
  assert.equal(await page.evaluate(() => window.lastCopy), command);
  await accessibility(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await accessibility(page);
  for (const width of [320, 355, 375, 390, 430, 480, 580, 581, 620, 768, 825, 826, 995, 996, 1200, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => Array.from(document.querySelectorAll(
      "body, .intro, h1, header, .workbench, .workspace, .presets, .inspector, .options, .name, .receipt, .terminal, #history, footer"
    )).filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.id || el.className || el.nodeName));
    assert.deepEqual(overflow, [], width + " " + overflow);
  }
  await page.click("#again");
  assert.ok(await page.isVisible("#capture"));
  assert.ok(!(await page.innerText("#command")).includes("--upload"));
  assert.deepEqual(await page.context().cookies(), []);
  if (live) assert.equal((await page.request.get(origin + "/unknown-page/")).status(), 404);
  await page.close();
}

async function touch(browser) {
  const page = await open(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.tap("[data-preset=sailboat]");
  assert.equal(await page.innerText("#size"), "300 × 235 px");
  if (browser.browserType() === chromium) {
    const cd = await page.context().newCDPSession(page);
    const r = await page.locator("#screen").boundingBox();
    for (const [type,x,y] of [["touchStart",.25,.25], ["touchMove",.6,.6], ["touchEnd"]]) {
      await cd.send("Input.dispatchTouchEvent", { type, touchPoints: x ? [{ x:r.x+x*r.width, y:r.y+y*r.height }] : [] });
    }
    await page.waitForFunction(() => Math.abs(document.querySelector("canvas").width - 336) <= 3);
  }
  await page.tap("[data-preset=all]");
  assert.equal(await page.innerText("#size"), "960 × 600 px");
  await page.tap("#capture");
  await page.tap("#share");
  assert.ok(await page.isVisible("#receipt"));
  await page.tap("#again");
  await page.reload();
  await page.waitForSelector("#capture:enabled");
  assert.equal(await page.innerText("#size"), "400 × 320 px");
  await page.close();
}

(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      await desktop(browser);
      if (engine === chromium && !live) await privacy(browser);
      await touch(browser);
    } finally { await browser.close(); }
    assert.deepEqual(errors, []);
    console.log(engine.name(), live ? "live" : "local", "passed");
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
