# How this is put together

Five layers, and the directory listing is the map. Below `mods/` and `framework/`, one more rule
holds: a directory is a module, and its `index.js` — where it has one — is the only file of it
anything outside may import.

```
app/          config.xml · index.html · icon.png    what the .wgt is made of
framework/    the patch framework — knows YouTube, never knows a feature
  framework/registries/   the traversal/registration machinery — see the table below
  framework/runtime/      config, flags, switches, waitFor — state read while the app runs
  framework/ui/           modal, toast, the renderer builders
  framework/vendor/       tiny-sha256.js, vendored verbatim
mods/         one directory per feature, named for what it does
  mods/dev/       aliased out of a release build entirely
service/      the Node service that ships inside the widget
  service/dev/    aliased out of a release build entirely
tools/        every build, release and diagnostic script
  tools/lib/      shared by more than one script — config, paths, report, inject, bridge, the
                  rollup config
  tools/dev/      the dev server's injected page code
test/         the userscript suites, mirroring mods/ and framework/
  test/framework/   whitebox tests against the registries directly
  test/mods/        one file (or directory) per feature under test
```

A mod that is one file is that file named `index.js` (`mods/adblock/index.js`). A mod that is
several related files still gets one directory (`mods/dearrow/`, `mods/quality/`, `mods/dislike/`);
it gets an `index.js` once there's a natural single entry point to register through, same as
`mods/subtitles/` always has. Where there isn't one — `mods/settings/`, `mods/sponsorblock/`'s
siblings, `mods/player/`'s — `mods/index.js` still imports each file it needs directly, exactly as
it always has; nothing here forces a barrel where one wouldn't describe anything real.

## The rule

> `mods/` may import `framework/index.js`, and nothing deeper.
> A file inside `mods/<feature>/` may import another feature's `index.js`, and nothing deeper in it.
> `framework/` may import nothing above it.
> Nothing shipped may import `tools/`.
> `service/` reaches `service/dev/` only through `service/dev/index.js`, which a ship build swaps for `none.js`.

Held to this by `no-restricted-imports` in `eslint.config.js`, at two levels: `mods/**/*.js`
against `framework/`, and `mods/*/*.js` against every other mod's internals. Nothing lints the
imports in `service/`. Without those rules a deep relative import resolves perfectly well, and the
separation goes back to being a habit.

`framework/index.js` is the whole of the framework's public surface, regardless of how its own
internals are grouped underneath it — a mod that imports anything else under `framework/` directly
fails lint. The same now holds one level down: a mod's own directory is private beyond its
`index.js`, to any other mod. `mods/index.js` itself is exempt from that second rule — it's the
orchestrator, exactly as `framework/index.js` is framework's, and mechanically listing every
feature's entry point is its whole job.

A short, named list of files is exempt from all of this: `eslint.config.js`'s `PRIVACY_EXEMPT` and
`SIBLING_OWNED` constants, each commented with why — mostly files a live sibling branch owns, where
even a same-directory reshape would conflict on every restack, and one (`mods/shell/startup.js`)
where routing a single import through the tidy path would drag five unrelated player mods'
registration earlier than they're meant to run. See "Boot" below for why that timing matters.

Only `mods/feed/index.js` may name a feed container such as `sectionListRenderer`. Every other
mod registers with the walk instead, and `no-restricted-syntax` in `eslint.config.js` enforces it.

## What the framework is for

Each registry replaced something that had been written several times and leaked differently.
They live under `framework/registries/` now; the table names them by what they export, which is
what a mod actually sees through `framework/index.js`.

| Registry | What it replaced |
|---|---|
| `feed.js` — `onTile` / `keepTile` / `onShelf` / `keepShelf` / `onSurface` | Eight traversals of each shelf |
| `commands.js` — `onCommand` | Two files independently patching `resolveCommand`, racing to wrap each other |
| `keys.js` — `onKey` | Six capturing `document` key listeners serving two features, never removed |
| `player.js` — `whenPlayer` / `whenVideo` | Nine separate waits for the player, six of them `waitFor` polls, with three disagreeing selectors |
| `schedule.js` — `every` / `after` / `until` | A 500 ms interval that leaked, and an adoption window that stacked a new timer per navigation |
| `json.js` — `onResponse` / `onRequest` | One merged key set, so every handler ran for every response that matched any of them |
| `internals.js` — `findBySource` / `whenFound` | A full scan of a 3116-entry registry per call, and four hand-rolled retry loops |

## Boot

`mods/index.js` is the whole of it: imports register — some also start work there and then — and
`boot()` runs the phases.

```
network → settings → ui → intercept
```

`network` first because it takes over `fetch` and `XHR` before anything asks the network for
anything. `intercept` last because taking over `JSON.parse` seals registration — a handler
registered afterwards warns instead of silently never firing.

## Phone settings

The settings on the TV and the page for a phone are one description. `mods/settings/settingsModel.js`
lists every row once; `phoneSchema.js` turns that list into plain data, and the TV's own rows are
built from the same list. `mods/phone/` posts that data and the current settings to the service every
few seconds and applies what comes back; `service/lib/phoneSettings.js` keeps the latest of each and
the changes the phone has made since, and serves `service/lib/phonePage.js` at `/settings`. Nothing
is stored in the service: the settings themselves live in the page's `localStorage`.

A value from the phone is applied only if the setting exists and has the same shape (a list stays a
list), in `configAccepts`. The route needs an `X-Tube` header, which a page on another site cannot
send without the service agreeing to it.

## Android

`android/` is the Android TV app: one activity, a WebView, and no framework. It fetches the TV page
itself in `shouldInterceptRequest` so `PageInjector` can put the built userscript at the top of the
page's head, where it runs before anything else. The userscript is the same file the Samsung widgets
carry. `window.__TUBE_NATIVE_PROXY_PATCHES__ = false` tells it that nothing proxies the page.
`PhoneSettings.java` and `PhoneServer.java` do for the app what `phoneSettings.js` does for the
service, and the userscript reaches them through `window.UltimatiumNative` instead of `fetch`.
`tools/build-apk.js` builds it with javac, dx, aapt, zipalign and apksigner.

## Ultimate settings and customization

`mods/settings/settingsModel.js` lists the settings once. Groups marked `ultimate` are not listed in
the category: the first row ("UltimatiumTube Ultimate Settings", marked `tubeStyle: 'ultimate'`)
opens a menu of them, each section opens as a list of its settings, and each setting opens its own
list. `settingComponents.js` puts the class `tube-ultimate` on the row YouTube draws for a marked
row, and `mods/theme/` writes the stylesheet that makes that class blue and glowing, and applies the
wallpaper, colours, font and the custom rules. All of it is rebuilt when a setting changes.

The wallpaper and the background colour are styles set on the page's own elements, not rules in a
stylesheet: they are put back to exactly what each element held, and the engine is asked afterwards
whether the picture is gone (`mods/theme/`). A TV's engine may not read a stylesheet again after it
changes, and a wallpaper that goes on but never off is what that looks like.

Keeping the service alive: an error nothing caught used to end it (`process.exit(1)`), and a TV does
not start an ended service again, so it was reinstalled to. `service/lib/postmortem.js` now writes
such an error down (`survived:`, the first five in a minute in full) and goes on. `service/lib/listener.js`
listens again if the server closes or the address it chose is no longer the set's, and keeps trying
while the port is busy; `service/lib/tend.js` runs that check every twenty seconds and on every
platform wake, writes the container's boot page again if that failed, and again when the set's address
changed.

Back at the start of the app: YouTube leaves by the command `EXIT_APP`. `mods/exitConfirm/` holds that
command back and asks; Exit sends it again, marked as answered. The page's own `window.close()` is
held the same way, since an error handler may call it.

## Dev and ship

Two build-time gates, one per side.

- **Userscript**: `framework/runtime/flags.js` folds `DEV_TOOLS` to a literal `false`, terser drops the
  `if (DEV_TOOLS) { … }` block in `mods/dev/index.js`, and its `unused` pass drops the modules.
  The shape is load bearing — an array like `FEATURES.concat(DEV_TOOLS ? [...] : [])` folds the
  array and keeps the functions. Release is ~16KB smaller than `TUBE_DEV=1`.
- **Service**: `service/vite.config.mjs` resolves `./dev/index.js` to `./dev/none.js` unless
  `TUBE_DEV=1`. An alias rather than dead-code elimination, because the service is deliberately
  built unminified so it can be read on a television when something has gone wrong. A ship build
  contains no `/eval`, no `x-tube-token`, no `/__tube/dev/` and no `cors`.

## Things that will bite

- `app/` is a *source* directory. Tizen resolves `<content src>` and `<icon src>` relative to the
  **archive** root, and `service/lib/cobaltConfig.js` reads `../../config.xml` at runtime from
  `service/dist/`. `tools/lib/paths.js` stages `app/`'s contents flat for that reason.
- The proxy port is written in three places: `tizen.config.json`, `service/lib/ports.js`, and the
  `--proxy` switch in `app/config.xml`. `npm run package` fails if `app/config.xml` disagrees with
  `tizen.config.json`, or if `service/lib/ports.js` does — a mismatch is a television that shows
  nothing and says nothing.
- `tools/check-output.js` rejects any built-in newer than Cobalt 3.2.1 / node 12. Babel lowers
  syntax; it does not polyfill a library call.
- The container is launched directly, so it can come up before the service listens. `--base_url`
  is therefore `file:///tube/boot.html`, a dmesg-style boot screen.
  The page is the ES modules in `service/boot/`, which rollup bundles beside the
  userscript. `service/lib/bootScreen.js` writes it into the `web/` folder of our `--content` copy
  after staging, and Cobalt serves it from there.
  - Before the service answers, it logs the Cobalt, Evergreen and Starboard versions and the wait.
  - Once the service answers, it polls `/__tube/boot`, which gives the Patch stamp Settings shows,
    Tizen, the model, node, the userscript, and every service log line since the last.
  - It moves on to `https://www.youtube.com/tv` only when three things hold: the certificate is
    ready, the TV can reach YouTube, and `https://www.youtube.com/__tube/ping` answers through
    Cobalt's proxy and our certificate, the same path the page will take. It carries its own query
    string, which holds Cobalt's device authentication.
  - If that answer fails three times, it asks the service, once, to start the container again.
    That is what a certificate issued during the container's life needs.
  - Otherwise it stays on the log and says in red what it waits on.
- A container's claim window counts from when the service starts listening, not from the wake.
- A dev build with `TUBE_START_DELAY=<ms>` holds the port shut, so the race can be reproduced.
- `/__tube/log` is the journal: one continuous log from the service's start on, rotated file
  included. It holds the service's notes, the boot screen's own lines (`screen:`), and the page's
  (`page:`). The framework's `report()` and `warn()` send those through `/__tube/journal`, along
  with page errors, rejections and the userscript's boot line. Each distinct line goes once, and
  at most 100 per page load.
  - The service's side is noted too: `console.error`/`console.warn` (`error:`/`warning:`), node's
    own warnings, and errors thrown in a route (`route:`).
  - How the previous run ended (`uncaught:`, `exit:`) is shown again at the top of the next run
    as `previous:`. So a crash that restarts the service stays on the boot screen, which also
    says when the service's pid changes.
- The 5.0+ widget (`UltimatiumTubetizen5.0.wgt`) differs in two ways. Its service (`TUBE_TARGET=legacy`) is
  ES5 with core-js for node 4.4.3, and `service/legacy/` stands in for the Buffer, `mkdirSync`, http2,
  TLS-socket and `normalize` behaviour old node lacks. And Cobalt 20 keeps its trust store read-only
  with no `--content`, so instead of intercepting TLS it loads the page from the service:
  `--base_url=http://127.0.0.2:8189/tv`, which a gold build allows over loopback. The userscript is
  the same one — Cobalt 20 runs V8 6.5.
- Served that way, every media request must reach `/cors-bypass/`, because googlevideo answers CORS
  only for `https://www.youtube.com`. Two traps stood in the way, and both failed silently.
  - Cobalt 20 cannot construct `URL` (`TypeError: URL is not constructible`). So
    `mods/network/originRewrite.js` reads hosts with a regex, and the userscript must never call
    `new URL`.
  - Below node 7, node-fetch falls back to whatwg-url, whose tr46 rejects googlevideo's `rr2---sn-`
    hosts, so `service/legacy/url.js` stands in for it.
  - Cobalt 20 also has no `Worker`, and its `fetch` is a JavaScript polyfill over XHR.
  - Below node 8, streams have no `destroy`. `proxy.js` unpipes and drains a media stream the page
    drops instead, because calling it crashed the service. The smoke test drops one.
- googlevideo refused the PO token the served page minted until the page presented itself as
  YouTube. `mods/network/pageOrigin.js` makes `location` and `document.URL` read
  `https://www.youtube.com`. Cobalt 20 leaves location forgeable; a browser does not, so there it does
  nothing. Navigation still maps back to the real origin, and `realOrigin()` still builds the
  bypass. With that, kabuki fetches its integrity token first-party
  (`/api/jnn/v1/GenerateIT`), and googlevideo answers `protection ok`.
- googlevideo opens every media answer with `STREAM_PROTECTION_STATUS`, which the player shows only
  as a timeout. `service/lib/protection.js` logs it as `media: itag N: protection
  ok/pending/required`, so a set's log shows whether attestation was accepted.
- kabuki counts only `www.youtube.com` and `accounts.google.com` as production hosts, and draws a
  red `NO DEBUG ACCESS DOMAIN=` watermark on any other. The host is the one thing the 5.0+ widget
  cannot change, so the service redirects `/tv` to carry `env_hideWatermark=true`, kabuki's own
  exemption for exactly that check. Nothing else in kabuki reads the host list; debug mode is keyed
  to fishfood builds, `web-release-qa` and `expflag`, none of which apply.
- Three files are excluded from `tsc`, and two of them from the style rules, because live sibling
  branches own them. They come back under both when those branches land.

## Later fixes worth knowing

- **Response mods going quiet.** YouTube's later-loaded modules (player, sign-in) carry their own
  `JSON`; the framework replaces `JSON.parse` in each one it finds. It looked only for a window after
  start and after a screen change, so a module that arrived later kept the native parser and every
  response mod (ads, SponsorBlock segments, filters) stopped. It now looks every two seconds as well
  (`json adoption (ongoing)`). `mods/adblock` also sweeps advert items out of shelf and continuation
  responses as a second line.
- **Video fit** (`mods/player/zoom.js`): the TV's engine draws a video whole and in its own shape,
  centred in the `<video>` element's box, and has no `object-fit`. In Cobalt's source the video is a
  punch-through node whose rectangle, after every transform, is handed to the TV's player
  (`SbPlayerSetBounds`). So a fit is a CSS `transform: scale()` on the video element about its middle;
  the element's size and place stay as YouTube laid them out (1.8.1 to 1.10.0 rewrote them, which the
  player could fight). Every `<video>` in the page is fitted, since the first is not always the one
  playing, and a fit works even when the engine does not report the video's size (the fixed zooms
  need none). Zoom to fill and Stretch work from the video's shape, so for a 16:9 upload with bars
  inside the picture only the fixed zooms (1.15x, 1.33x, 1.5x) change anything. A MutationObserver puts
  the fit back as soon as the player changes the element. `video fit` lines in `/__tube/log` say what
  was asked and what the element became. Checked in Chromium (corners of the screen covered); a TV's
  player that clips a rectangle larger than the screen would still show no change for the zooms.
- **Stremio page** (`stremio/`): `core.js` is the protocol (manifests, catalogs, meta, streams, built
  as the addon spec says; it is what `test/stremio-core.js` runs) and `ui.js` the screens, remote
  navigation (the nearest focusable in the direction pressed) and the player. The page is drawn for
  1920x1080 and scaled to the screen; it uses flexbox, transforms and opacity only, as the TV's
  engine has no grid, gap or custom properties. Requests and pictures to other sites go by the
  service's `/cors-bypass/` on a TV (`SX.route`); the video itself is loaded directly. On a Samsung
  TV `service/lib/stremio.js` serves it; on Android `StremioActivity` shows it
  (`page=stremio`) and hands over the addon list from the settings. The list lives in the
  `stremioAddons` setting, so the phone page edits it; the page reads it from `/api/settings`.
- **Grayjay plugins** (`stremio/grayjay.js`): a plugin's script is run with the classes and packages
  it expects (`PlatformVideo`, `http`, `Type`, ...) as parameters of the function it is built into,
  with the page's own objects (`window`, `document`, `fetch`, ...) shadowed. Its `http` calls block in
  a plugin, which a page cannot do, so a call that has no answer yet stops the run (a thrown marker),
  is fetched, and the run starts again with all answers so far handed back in order; a run that
  swallowed the marker is discarded too. Requests go to `/__tube/fetch` (`service/lib/pluginFetch.js`:
  method, headers and body as sent, redirects followed, JSON back) or, on Android, to
  `AniNative.fetch` (`PluginFetch.java`), because a page may not set User-Agent or Cookie.
- **Subtitles and settings (Stremio page):** subtitle files are fetched through the same request path as
  plugins (so a file's own encoding is handled by the service: UTF-8, or Windows-1252 when that is not
  valid), parsed in `core.js` (`parseSubs`, `cueAt`) and drawn by `ui.js` into a line over the video, not
  through the engine's text tracks. Settings are kept in `localStorage` (`sx_cfg`). With no custom
  properties in the engine, the accent colour is written into the text of `style.css` (fetched, changed,
  and put back as a `<style>`), and the other look settings are rules appended to it.
- **Faults on the Stremio page:** the linked stylesheet is never removed (settings only append rules, and
  nothing is appended while every look setting is as it came); the page is scaled only when the screen
  is not 1920x1080, with `transform-origin` in the stylesheet; an error shows at the bottom of the
  screen and is sent to `/__tube/journal`, so `/__tube/log` says what failed ("stremio: ..."), including
  a line when the page starts with the screen size, and any addon, plugin or catalog that failed.
- **Speed:** the advert sweep skips parts of a feed that hold only text and pictures, and the
  search for late-loading YouTube modules runs every five seconds after the first minute.

- **AniUltimatium was taken out** (1.10.0): the bundled copy, its settings, its service routes
  (`aniultimatium.js`, `aniApi.js`, `aniShim.js`, `flattenCss.js`, `launchApp.js`) and its Android
  screen. The audit fails a widget that carries `aniultimatium/` again. The Android screen that showed
  it is now `StremioActivity`, and the page's bridge is `StremioNative`.
- **Signing in** (1.12.1): YouTube, after a sign-in or an account switch, sends the page to
  `https://www.youtube.com/tv`; loaded from there the page has no userscript (no settings, adverts
  back) until the app is opened again. Every page's policy now names only this service in
  `h5vcc-location-src`, so Cobalt refuses that navigation, reports it (`report-uri /__tube/csp`, a
  `policy:` line in the log) and fires `securitypolicyviolation`, on which the userscript loads the same
  path from the service. A redirect from YouTube to itself is rewritten to a path on the service too.
- **Video fit, again** (1.12.1): YouTube's player makes the video's box the whole screen for some
  videos and only the picture (a band) for others; a fit worked out against the box did nothing in the
  second case. The fit is now worked out against the screen: `translate()` and `scale()` with origin
  `0 0` move the picture from where it is drawn to where the fit wants it. Players smaller than most of
  the screen (previews, the mini player) are left alone.
- **1.13.0:** the Control Center is a tab of the Stremio page (`centerTab` in `stremio/ui.js`): it reads the
  TV's settings from `/api/settings` (Android: `StremioNative.config()`), YouTube's smart-resume store
  (`tube.resume`, the same origin on a Samsung TV), and each collection's channels' public feeds
  (`/feeds/videos.xml?channel_id=`, through `/__tube/fetch`). *Play all* asks the service for a
  temporary YouTube playlist (`/__tube/playlist`, from `/watch_videos?video_ids=`) and opens
  `/tv#/watch?v=...&list=...`. AniUltimatium is started through `/__tube/launch`. The welcome message and
  What's new are a panel of our own over YouTube (`mods/notice`), with its own keys while open. User
  profiles keep each person's settings in `localStorage` (`tube.profiles`) and swap them in on a switch;
  settings that belong to the TV (phone page, statistics, channel ids) stay. Content intelligence and the
  Shorts control center are tile filters and Shorts-player rules (`mods/contentIntel`, `mods/shorts`).
- **Staying signed in (1.13.1):** on Tizen 5.5+ the page is served from the TV's own address on the home
  network, and the engine keeps the page's storage (YouTube's sign-in, this app's settings) per address.
  A new address from the router, or a set on cable and Wi-Fi listing its interfaces in another order,
  opened the page with empty storage: every account signed out. Two fixes: the address the page was last
  sent to is written to the app folder (`address`) and kept while the set still has it
  (`service/lib/serviceAddress.js`); and the page posts a copy of its storage to the service every 30
  seconds (`/__tube/keep`, answered only to the TV itself and only with the `X-Tube` header, kept in
  `keep.json` in the app folder). Opened at a new address, the page puts the copy back and loads once
  more (`mods/network/keepSignIn.js`); at the same address nothing is put back, so a sign-out on purpose
  stays.
- **Starting reliably (1.13.2):** the boot screen hands over to an alternate address when the chosen one
  does not answer, but its policy allowed navigation only to the chosen one, so that handover was
  refused and the TV stayed on the boot screen; every address it may hand over to is now allowed. The
  port opens before the container's content is staged. A new address drops pooled upstream
  connections (`sending.dropAll`), which stay bound to the old one and hang. DNS answers IPv4 first, and
  the reachability check has a deadline on connecting. The sign-in copy is smaller (values up to 128KB,
  2MB in all, once a minute) and is put back at most once per copy, marked in the page's own storage.
- **Interface modes (1.14.0):** `mods/uiMode` offers three modes as one settings row (`uiMode`). SmartTube
  style and YouTube as it comes are presets over existing settings; leaving UltimatiumTube mode keeps
  those settings in `uiModeSaved`, and choosing it again writes them back. What has no setting of its own
  checks `isStock()`: the video fit player button, the long-press menu and the welcome panel are left out
  in YouTube as it comes.
- **Loading YouTube straight (1.15.0):** the Samsung widgets no longer claim Samsung's Cobalt container.
  `app/index.html` runs `app/loader.js`, which works the way youtube-dummy does: it fetches
  `https://www.youtube.com/tv` in the TV's own web engine, puts two scripts at the top of its head (a
  prelude that sets the page's address to www.youtube.com/tv, marks the page `__tubeHost = 'wrt'`, names
  the service at `http://127.0.0.1:8189` and fills in what an older engine lacks; then the userscript,
  packaged as `userScript.js`), and writes it into a window of the app. A window whose page lost the
  mark (YouTube loaded a page of its own) is written again; a closed one is the app being left. Nothing
  on the TV has to answer before YouTube shows. The service stays for the extras, which the page reaches
  through `servicePath()`; the Stremio page opens in a window of its own over YouTube and closes back to
  it with `postMessage`. The 5.0 widget's userscript is built for Chromium 47 (`dist/userScript.legacy.js`).
  `test/tv/loader.cjs` runs the unpacked widget in Chromium against a stand-in YouTube.
- **Choosing the interface:** until `uiChosen`, the app opens on a glass panel with two choices, Stock
  YouTube UI and SmartTube UI (`mods/notice`), which apply the presets of `mods/uiMode`.
- **Like YouTube's own TV app (1.15.1):** YouTube's `/tv` page for a TV browser user agent differs from
  the one for Samsung's Cobalt engine in four flags: `LIVING_ROOM_APP_QUALITY`/`appQuality`
  `TV_APP_QUALITY_LIMITED_ANIMATION`, `enable_animation: false`, `is_limited_animation: true`, and
  `enable_dynamic_import_batching: true`. The loader rewrites them to Cobalt's values before writing the
  page (`TUNES` in `app/loader.js`; the animation ones are skipped when `fullAnimation` is off).
  `keyrouter.long.press`, which holds each key back to tell a long press, is no longer in config.xml.
  The welcome panel with the two interfaces shows every time the app opens.
- **Self-updating (1.16.0):** `npm run package` writes the self-update channel to `updates/`
  (`manifest.json` with the version, `protocol: 1` and each script's length, plus `userScript.js` and
  `userScript.legacy.js`), committed with each version; each widget carries `build.json` (its version and
  `flavor`). Twenty seconds after YouTube opens the loader asks
  `raw.githubusercontent.com/AdvaithAvinash/UltimatiumTube/main/updates/manifest.json` (jsDelivr as a
  fallback); a newer version of its protocol is downloaded, its length checked, and kept in
  `localStorage` (`tube.update.<flavor>`), then used from the next start in place of the packaged script.
  The prelude clears `__tubeStarted` and `mods/index.js` sets it once it has booted: a kept script that
  has not set it 30 seconds after the page is written is dropped and the packaged one written again.
  `protocol` changes only with a loader change that needs a reinstall. Speeds go to 20x; past the video
  engine's own top the rest is made up by moving `currentTime` on four times a second (`setSpeed`).
- **Interface modes that take (1.16.1):** a change of `uiMode` reloads YouTube (`reloadPage()`; in the TV's
  engine the loader closes the window, after emptying it, since YouTube's page may refuse to unload,
  and writes YouTube into a fresh one under a new name). SmartTube style is CSS on what stays stable in
  YouTube's scrambled markup: element names and `zylon-focus` on the focus path (the focused leaf is a
  `ytlr-button` or `yt-button-container`). YouTube's own `body{background-color:#000!important}` is why the
  backdrop is now painted with `!important`. `test/tv/realyoutube.cjs` (`npm run test:real`) checks all of
  this against the real www.youtube.com/tv.
- **SmartTube UI (1.17.0):** `mods/smartTube` draws UltimatiumTube's own home screen over YouTube's home
  (only there: away from it YouTube's own screens show) while `uiMode` is `smarttube`. Each section asks
  `/youtubei/v1/browse` for its browseId as YouTube does, with the client context YouTube last sent
  (`onRequest`) and its sign-in headers (noted from its own XHR and fetch calls), so the rows are the
  account's; `data.js` reads shelves and grids of `tileRenderer` into rows of cards, with continuations
  for more rows. A card opens with its own `onSelectCommand` through YouTube's resolver. The earlier
  recolouring of YouTube's screens is gone: it left a label white on YouTube's light focused button.
  Keys are its own while it shows; the glass panel marks a key it took (`__tubeGlass`).
- **Releases:** a `stable-v*` tag runs `.github/workflows/release.yaml`, which publishes the packages
  committed under `release/` in the tagged commit (so the APK keeps its signing key).
- **Shorts and search (1.17.1):** YouTube decides from the device that first loads `/tv` whether a Short
  opens with `reelWatchEndpoint` (Cobalt) or a plain `watchEndpoint` (a TV browser); neither the request
  body's client context nor a later User-Agent changes it. The browser's page has the Shorts player
  (`ytlr-shorts-page`) all the same, so `mods/shorts/reel.js` rewrites each Short's command (lockups of
  `LOCKUP_CONTENT_TYPE_SHORT`, Shorts tiles) to a `reelWatchEndpoint` with
  `REEL_WATCH_SEQUENCE_PROVIDER_RPC` and `sequenceParams` of the video's id. The SmartTube screen steps
  aside for the Shorts player, which keeps the home's `#/`. Search was measured: UltimatiumTube adds
  under 3 ms to parsing a search answer and about 1 ms to a key press, so the SmartTube UI has a light
  search of its own (`mods/smartTube/search.js`): suggestions from `/complete/search?client=youtube-lr`
  (YouTube's TV app's own) and results from `/youtubei/v1/search`, including the newer `lockupViewModel`
  cards, which `data.js` now reads.
- **The YouTube app's page (1.18.0):** in UltimatiumTube and SmartTube UI modes the loader asks the
  service for `/__tube/tvpage` first (`service/lib/tvPage.js`), which fetches `/tv` with a Samsung Cobalt
  user agent: YouTube then serves the full TV app (Shorts with `reelWatchEndpoint` and a server-made
  sequence, 128 of 128 in a search; the app's search). This holds whether or not the browser has
  YouTube's cookies from that fetch (checked). The loader waits for it at most four seconds and otherwise
  loads `/tv` directly; YT Dummy always loads directly. The prelude sets `__tubeFlavour` (`app` or
  `browser`) and `__tubeFirstLoad`; the welcome shows on the first page of each opening only, not when
  YouTube reloads itself after a sign-in or a mode loads afresh.
  Tests with Chromium 158: request interception in the browser stops pages written with document.write
  from loading their scripts, and Local Network Access blocks a file page asking 127.0.0.1, so
  `realyoutube.cjs` runs a real stand-in service (curl) and turns that check off; TV engines (up to
  Chromium 120) have neither.
- **Ads, wallpapers, the service (1.18.2):** YouTube's TV app reads some answers with `Response.json()`,
  which never reached the readers (hooked on `JSON.parse`); `framework/registries/json.js` routes it
  through `JSON.parse`. Server-stitched adverts (player answers with `adBreakHeartbeatParams` and no
  `adPlacements`) cannot be taken out of any answer, so `mods/adblock/skipper.js` watches the player
  (`ad-showing`/`ad-interrupting`, `getAdState()`, an advert's label or Skip on the screen) and mutes,
  plays at 16x and presses Skip, restoring sound and speed after. Wallpapers come from the package:
  the loader's `window.tubeAsset()` reads `wallpapers/*.jpg` as a blob and hands the page an address of
  the same origin. The loader starts the app's own service at every opening
  (`launchAppControl(.../operation/service, <package>.UltimatiumTubeService)`); when the page Samsung's
  app gets is not there, it waits up to eight seconds for the service (once per opening) before loading
  YouTube directly, and the page shows a notice (`__tubeServiceDown`). Smart search rewrites only
  requests and questions.
- **Playback as in YouTube's own app (1.18.3):** `mods/shell/ui.css` dropped its Cobalt-era overrides of
  YouTube's watch screen (a shade forced on over the video at all times, the progress bar's layers, the
  Shorts tiles' header); what is left styles only the panels and buttons UltimatiumTube adds. The
  wallpaper or background colour steps aside not only on `#/watch` but also for the Shorts player and
  any video playing full screen (both keep the home's `#/`), looked at every second.
- **Sign-in on Tizen 5.0 and older (1.19.0):** after a sign-in YouTube navigates its window to
  `https://www.youtube.com/tv`. Up to 1.18 the loader wrote YouTube back over that navigated page, which
  then belonged to www.youtube.com, not the widget: its storage was not the app's, so the account the
  sign-in had just stored was not there and older engines answered "Something went wrong". `watch()` in
  `app/loader.js` now always reopens YouTube in a fresh window of the app's own (`reopen()`), carries the
  navigated page's query string over (`loader.search`, read once) and its hash, looks every 750 ms, and
  waits up to ten minutes while the window is on a page that is not YouTube's (Google's own sign-in).
- **Clear title over the video (1.19.0, #49):** `clearPlayerTitle` (on, off in YT Dummy) makes
  `ytlr-video-title-tray` and `ytlr-time-counter` transparent with a text shadow; the buttons keep their
  backgrounds (`mods/theme/index.js`).
- **View as (1.19.0, #46):** `mods/viewAs/` adds a "View as" button to the player's settings row
  (`enableViewAsButton`, off in YT Dummy) with Video, Audio only and Lyrics. Audio and Lyrics lay a box of
  ours inside YouTube's player element after the video, so the player's own controls stay over it.
  Lyrics come from LRCLIB's search (straight from the TV, or through the service's `/__tube/fetch`
  where the TV cannot reach it), the artist and song worked out from the title and channel
  (`lyrics.js`), timed lines drawn by `video.currentTime`; YouTube Music's own Lyrics tab (WEB_REMIX
  `next`, then `browse` of its `MPLY` id) when LRCLIB has none. Leaving the watch screen goes back to
  Video.
- **Tizen 5.0 and under in Samsung's YouTube engine again (1.19.1):** signing in still failed on Tizen 5.0
  in 1.19.0, in the TV's web engine, while 1.14 and 1.15 (the Cobalt container route) signed in. So
  `tools/package.js` gives the 5.0 widget the launch settings 1.15 shipped (`useContainer`): `pkgid`
  `com.samsung.tv.cobalt`, `nativeID` `com.samsung.tv.cobalt-yt`, `prelaunch.support`, and
  `native.userdata` `--base_url=http://127.0.0.2:8189/tv --dial_name=UltimatiumTube --use_eden`, with the
  web engine's launch settings taken out. The service, unchanged since 1.14 apart from `/__tube/tvpage`,
  serves `/tv` with the userscript on it (`pageHost()` is `'service'`), and Cobalt offers *Sign in with
  your remote* again. The widget's `index.html` starts `loader.js` only when the page is on screen
  (`loadOnlyIfShown`, removed again in 1.19.4), for a TV that does not hand the launch over. That widget does not self-update:
  the loader does not run in Cobalt.
- **A steadier start for the service (1.19.2):** "UltimatiumTube's service did not start" was shown
  whenever `/__tube/tvpage` did not answer within 4 s, then 6 s, though the service was running and only
  YouTube (fetched by the service on a slow TV) was late; and a service still starting after 8 s was
  given up on for the whole opening. `app/loader.js` now pings first (`/__tube/ping`); a service that is
  not running is woken, woken again after 7 s, and waited for up to 20 s on the first load of an opening
  (3 s on later loads, and asked again at each); the page is asked for twice, 15 s each. A running
  service whose page did not come sets `__tubePageMissed`, a notice of its own, instead of
  `__tubeServiceDown`. `service/lib/tvPage.js` keeps the last good page for 30 minutes and hands it on
  when YouTube has not answered in 6 s or fails (`X-Tube-Page: kept`), sends one ask to YouTube however
  many wait, and on a TV fetches the page once 4 s after the service starts (`warm`).
- **Hearted comments (1.19.3):** YouTube's TV app is sent no heart for a comment (its
  `commentRenderer` has no heart field at all). `mods/comments/hearts.js` asks the website (WEB client,
  signed out, in the TV's language) for the same video when the TV's watch answer names it
  (`currentVideoEndpoint`): the watch answer's `comments-section` token, then up to ten pages of 20
  comments. The hearts are read from `frameworkUpdates.entityBatchUpdate.mutations`
  (`commentEntityPayload.properties.toolbarStateKey` against the
  `engagementToolbarStateEntityPayload` whose `heartState` is `TOOLBAR_HEART_STATE_HEARTED`, and
  YouTube's own words, `toolbar.heartActiveTooltip`). Each page of the TV's comments
  (`continuationContents`) is matched by `commentId`, and a hearted comment's `publishedTimeText`, which
  the TV's comment tile draws after the author, gets " · ❤ by @channel". A TV page holding an id
  not yet seen asks the website for its next page. The website's answers are parsed with `nativeJson()`
  so the hooks do not take them for the TV's. `showHeartedComments` (on; off in YT Dummy).
- **Lyrics found again (1.19.4, #58):** the TV's player answer now carries `videoDetails` with no
  `title` or `author` (only the id, length, channel id and thumbnail), so `songOf()` had nothing and
  every song read "No words found" without LRCLIB ever being asked. `mods/viewAs/index.js` reads the
  title and channel from the watch answer (`currentVideoEndpoint`, then
  `videoMetadataRenderer.title` and its `owner.videoOwnerRenderer.title`), keeps them per video
  (`nameOf`, `named`), fills them into the player's details whichever answer comes first, and shows
  "Looking for the words" for up to 8 s while the name is awaited. LRCLIB answers that are not JSON
  (an error page, a refusal) are asked for again through the service, as a failed request was.
- **The 5.0 widget's page is 1.14's again (1.19.4, #61):** 1.19.1 gave the 5.0 widget's `index.html` a
  fallback that started `loader.js` 1.5 s after launch if the page reported itself shown. A TV that
  starts that page beside Cobalt then opened YouTube in its web engine, where Tizen 5.0 fails to sign
  in, exactly as 1.18 did. `tools/package.js` now writes 1.14's page word for word
  (`CONTAINER_PAGE`, `containerPage`), with no script: the 5.0 widget's config.xml and page are 1.14's
  apart from the version. The TV tests drive the 5.0 widget's script through the 5.5 loader page.

