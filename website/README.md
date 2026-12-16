# simpleShot website

[Open the illustrated desktop](https://simpleshot.nheer.io/#demo). Drag outside the box to draw a new selection. Drag inside it to move it or pull a corner to resize it. You can also choose Lighthouse, Sailboat or Full desktop.

With the selection focused, use the arrows to move it eight pixels at a time. Hold Shift to change its width or height. Press Enter to capture the crop and choose **Preview share link** to see a fictional URL. **Copy command** copies only the command shown.

## What the demo simulates

The original Linux tool used ImageMagick, FTP and xclip. In [version 0.2.0](../simpleShot.go), both branches of the selection flag ran the same ImageMagick command. The demo shows the explicit `--select` flag.

The page draws [the original illustration](public/desktop.svg) once at 960 × 600 pixels. Each crop samples those pixels. A 96-pixel minimum on each side keeps the selection usable on a phone. Format changes the filename extension and command. The demo never reads your screen or accesses an FTP account. It creates no files and uploads nothing.

The filename generator follows the Go function `randStr`. Each random byte selects one letter or digit by its remainder modulo the alphabet length. The default name has six characters and a `.jpg` extension. The [Bricolage Grotesque license](public/bricolage-grotesque-LICENSE.txt) travels with the local font.

## Check the website

Run from the repository root with Node.js 24 or newer. The build copies only `website/public/` into `website/dist/`. It requires no Go build, private configuration or network access.

```sh
npm install --prefix website --no-save --package-lock=false playwright@1.63.0 axe-core@4.10.3
website/node_modules/.bin/playwright install chromium webkit
node website/build.mjs
node --test website/unit.test.mjs
node website/browser.test.cjs
COUNTER_SERVICE=dry-run-counters node website/deploy.mjs --dry-run
```

The browser tests compare crop pixels and exercise the controls in Chromium and WebKit. They check narrow and wide layouts and run accessibility checks in light and dark mode. The local tests intercept all network requests.

## Publish and roll back

Publish the private counter Worker with the `SimpleShotMetrics` entrypoint first. Set `COUNTER_SERVICE` to that Worker’s name. The deploy script writes the binding to the ignored file `website/.wrangler/production.json`. Wrangler publishes the `simpleshot` Worker and attaches its custom domain.

```sh
node website/deploy.mjs
node website/browser.test.cjs --live
```

The live check blocks counter requests. To roll back, restore the previous working Worker version and repeat the live check. Keep its private entrypoint available during rollback. The original CLI and repository assets have independent paths and never ship in the website build.

## Daily totals

The site counts each of seven actions at most once per page load.

| Action | When it counts |
| --- | --- |
| `view` | The page becomes visible |
| `select` | A visitor changes the selection or chooses a preset |
| `capture` | The visitor captures the preview |
| `name` | The visitor changes a filename option or requests a new name |
| `share` | The fictional link appears |
| `copy` | The browser confirms it copied the command |
| `github` | The visitor follows a GitHub link |

The browser sends an empty same-origin POST. The receiver gets only the action name. Counts omit images, coordinates, filenames, URLs and visitor identifiers. Do Not Track, Global Privacy Control and browser automation skip counts.
