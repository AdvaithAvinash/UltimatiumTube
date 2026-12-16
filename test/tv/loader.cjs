// The app as a Samsung TV's own web engine runs it: the widget unpacked, its index.html opened with
// the TV's API (tizen) in every window and the web engine's relaxed rules for an app that may reach
// any origin, and a stand-in for www.youtube.com. It checks that the loader fetches YouTube's TV page,
// writes it into the app's window with UltimatiumTube's script on top, that the page reads as
// www.youtube.com, that YouTube writing a page of its own is caught and written again, that it waits
// and tries again while YouTube cannot be reached, and that Exit leaves the app.
//
//   node test/tv/loader.cjs release/UltimatiumTubetizen5.5.wgt
//
// Needs Playwright with Chromium, openssl, and port 443 (root).
'use strict';

const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');

const WGT = path.resolve(process.argv[2] || 'release/UltimatiumTubetizen5.5.wgt');
const AGENT = 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 5.5) AppleWebKit/537.36 (KHTML, like Gecko) 69.0.3497.106/5.5 TV Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (label, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <- ${detail || ''}`}`); results.push(!!ok); };

const youtube = { up: false, asked: [], update: 'none', updates: [] };

// The self-update channel on GitHub: a newer version that starts, or one that never does.
const UPDATE = {
    good: "window.__tubeStarted = true; window.__tubeUpdated = '99.0.0';",
    bad: "window.__tubeUpdated = 'bad';"
};
const channel = (req, res) => {
    youtube.updates.push(req.url);
    if (youtube.update === 'none') { res.writeHead(404); res.end(); return; }
    const script = UPDATE[youtube.update];
    if (/manifest\.json/.test(req.url)) {
        res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
        res.end(JSON.stringify({ name: 'UltimatiumTube', version: youtube.update === 'good' ? '99.0.0' : '98.0.0', protocol: 1,
            files: { modern: { path: 'userScript.js', length: script.length }, legacy: { path: 'userScript.legacy.js', length: script.length } } }));
        return;
    }
    res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
    res.end(script);
};

const stand = (key, cert) => new Promise((resolve, reject) => {
    const server = https.createServer({ key, cert }, (req, res) => {
        if (/raw\.githubusercontent\.com|cdn\.jsdelivr\.net/.test(String(req.headers.host))) { channel(req, res); return; }
        youtube.asked.push(req.url);
        if (!youtube.up) { req.socket.destroy(); return; }
        if (req.url.split('?')[0] === '/tv') {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'access-control-allow-origin': '*' });
            // The flags YouTube gives the TV's web browser, and not Samsung's YouTube engine.
            res.end('<!DOCTYPE html><html><head><title>YouTube</title><script>window.__ytHeadRan = location.href;'
                + 'window.__ytCfg = {"LIVING_ROOM_APP_QUALITY":"TV_APP_QUALITY_LIMITED_ANIMATION","feature_switches":{"enable_animation":false},'
                + '"is_limited_animation":true,"EXPERIMENT_FLAGS":{"enable_dynamic_import_batching":true}};</script></head><body>'
                + '<div id="yt">stand-in youtube tv</div><script>window._yttv = {}; window.__ytBodySaw = location.href;</script></body></html>');
            return;
        }
        res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
        res.end('{}');
    });
    server.on('error', reject);
    server.listen(443, '127.0.0.1', () => resolve(server));
});

// What the TV's engine gives every window of the app.
const TIZEN = `(() => {
  window.__tubeKeys = window.__tubeKeys || [];
  window.tizen = {
    tvinputdevice: { registerKey: (name) => { (window.opener && window.opener.__tubeKeys || window.__tubeKeys).push(name); } },
    ApplicationControl: function (operation) { this.operation = operation; },
    application: {
      getCurrentApplication: () => ({ appInfo: { packageId: 'U1tmTube55' }, exit: () => { window.__tubeExited = true; } }),
      launchAppControl: (control, id, ok) => { window.__tubeLaunched = (window.__tubeLaunched || []).concat([control.operation + ' ' + id]); if (ok) ok(); }
    }
  };
})();`;

(async () => {
    const keys = fs.mkdtempSync(path.join(os.tmpdir(), 'loaderkeys-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(keys, 'key.pem'), '-out', path.join(keys, 'cert.pem'),
        '-days', '2', '-subj', '/CN=www.youtube.com'], { stdio: 'ignore' });
    const server = await stand(fs.readFileSync(path.join(keys, 'key.pem')), fs.readFileSync(path.join(keys, 'cert.pem')));

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loaderwgt-'));
    execFileSync('unzip', ['-q', WGT, '-d', dir]);
    const config = fs.readFileSync(path.join(dir, 'config.xml'), 'utf8');
    check('the widget says which version and which kind of script it carries, for the self-update',
        /"version":"\d+\.\d+\.\d+"/.test(fs.readFileSync(path.join(dir, 'build.json'), 'utf8')));
    // Tizen 5.0 and older run YouTube in Samsung's own YouTube engine, as 1.14 and 1.15 did, which those
    // TVs sign in with; the page is served by the app's service. The widget's own page runs nothing, as
    // 1.14's did: a TV that starts it beside Cobalt must not open YouTube in its own engine (#61).
    const legacy = /required_version="3\.0"/.test(config);
    if (legacy) {
        check('the 5.0 widget runs in Samsung\'s YouTube engine, with YouTube served by its own service, as 1.15 did',
            /metadata\/pkgid" value="com\.samsung\.tv\.cobalt"/.test(config)
            && /metadata\/nativeID" value="com\.samsung\.tv\.cobalt-yt"/.test(config)
            && /native\.userdata" value="--base_url=http:\/\/127\.0\.0\.2:8189\/tv --dial_name=UltimatiumTube --use_eden"/.test(config)
            && /prelaunch\.support" value="true"/.test(config)
            && !/force\.loadDefaultURI|waitingscreen\.type/.test(config));
        const own = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
        check('and its own page runs nothing, word for word as 1.14\u2019s', !/<script/i.test(own)
            && own === require(path.join(__dirname, '..', '..', 'tools', 'package.js')).CONTAINER_PAGE);
        // The loader below is the 5.5 widget's, run here with the 5.0 widget's script.
        fs.copyFileSync(path.join(__dirname, '..', '..', 'app', 'index.html'), path.join(dir, 'index.html'));
    } else {
        check('the widget claims no Cobalt container', !/nativeID|native\.userdata/.test(config));
    }
    check('nor holds every key back to tell a long press (keyrouter.long.press)', !/keyrouter\.long\.press/.test(config));
    check('and opens the loader', /<content src="index\.html"\/>/.test(config) && fs.existsSync(path.join(dir, 'loader.js')) && fs.existsSync(path.join(dir, 'userScript.js')));

    // Straight to the stand-in: no proxy of this machine's in between.
    const env = Object.assign({}, process.env);
    ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy'].forEach((name) => delete env[name]);
    const browser = await chromium.launch({
        env,
        args: ['--host-resolver-rules=MAP www.youtube.com 127.0.0.1, MAP raw.githubusercontent.com 127.0.0.1, MAP cdn.jsdelivr.net 127.0.0.1, MAP accounts.google.com 127.0.0.1', '--ignore-certificate-errors', '--disable-web-security',
            '--allow-file-access-from-files', '--disable-popup-blocking', '--no-proxy-server',
            '--disable-features=IsolateOrigins,site-per-process,LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights']
    });
    const context = await browser.newContext({ userAgent: AGENT, viewport: { width: 1920, height: 1080 }, ignoreHTTPSErrors: true });
    await context.addInitScript(TIZEN);
    const errors = [];
    context.on('page', (p) => p.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200))));

    const loaderPage = await context.newPage();
    loaderPage.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    const popup = context.waitForEvent('page', { timeout: 30000 }).catch(() => null);
    await loaderPage.goto('file://' + path.join(dir, 'index.html'));

    // YouTube is out of reach at first (and the app's service is not there: it is started, and waited
    // for a few seconds, first).
    const starting = await (async () => { const end = Date.now() + 4000; while (Date.now() < end) { const t = await loaderPage.evaluate(() => document.body.innerText).catch(() => ''); if (/Starting UltimatiumTube\u2019s service/.test(t)) return true; await sleep(200); } return false; })();
    check('the service not answering, the loader starts it and says so', starting);
    const waitingFor = async () => { const end = Date.now() + 40000; while (Date.now() < end) { const t = await loaderPage.evaluate(() => document.body.innerText).catch(() => ''); if (/Cannot reach YouTube/.test(t) && /Trying again/.test(t)) return t; await sleep(300); } return loaderPage.evaluate(() => document.body.innerText); };
    const waiting = await waitingFor();
    check('while YouTube cannot be reached, the loader says so and tries again', /Cannot reach YouTube/.test(waiting) && /Trying again/.test(waiting), waiting.slice(0, 120));

    youtube.up = true;
    const app = await popup;
    check('the app opens a window for YouTube', !!app);
    if (!app) throw new Error('no window');

    const until = async (test, ms) => { const end = Date.now() + ms; while (Date.now() < end) { const ok = await test().catch(() => false); if (ok) return true; await sleep(300); } return false; };
    check('YouTube\'s TV page is written into it once YouTube answers', await until(() => app.evaluate(() => /stand-in youtube tv/.test(document.body.innerText)), 15000));

    const seen = await app.evaluate(() => ({ head: window.__ytHeadRan, body: window.__ytBodySaw, host: window.__tubeHost, service: window.__tubeService,
        ours: typeof window.queuedVideos !== 'undefined' || !!document.getElementById('tube-glass') || typeof window.tubeRemote !== 'undefined', values: typeof Object.values }));
    check('the page reads as www.youtube.com/tv before YouTube\'s own scripts run', /^https:\/\/www\.youtube\.com\/tv#\//.test(seen.head || '') && /^https:\/\/www\.youtube\.com\/tv/.test(seen.body || ''), JSON.stringify(seen));
    check('it is told it runs in the TV\'s engine, and where the app\'s service is', seen.host === 'wrt' && seen.service === 'http://127.0.0.1:8189', JSON.stringify(seen));
    check('UltimatiumTube\'s script ran in it', seen.ours, JSON.stringify(seen));
    const cfg = await app.evaluate(() => window.__ytCfg);
    check('YouTube runs with full animation, as in its own TV app (the remote glides, Shorts get their player)',
        cfg.LIVING_ROOM_APP_QUALITY === 'TV_APP_QUALITY_FULL_ANIMATION' && cfg.feature_switches.enable_animation === true
        && cfg.is_limited_animation === false, JSON.stringify(cfg));
    check('and fetches its scripts as needed, not batched later (search suggestions)',
        cfg.EXPERIMENT_FLAGS.enable_dynamic_import_batching === false, JSON.stringify(cfg));
    const keysSeen = await loaderPage.evaluate(() => window.__tubeKeys);
    check('the remote\'s media and colour keys are asked for', ['MediaPlayPause', 'ColorF0Red', 'ColorF3Blue'].every((k) => keysSeen.indexOf(k) !== -1), JSON.stringify(keysSeen));

    const ourWindow = async () => {
        const pages = context.pages().filter((p) => p !== loaderPage && !p.isClosed());
        const marks = await Promise.all(pages.map((p) => p.evaluate(() => window.__tubeHost === 'wrt'
            && /stand-in youtube tv/.test(document.body.innerText)).catch(() => false)));
        return pages[marks.indexOf(true)] || null;
    };

    await loaderPage.evaluate(() => localStorage.setItem('tube.probe', 'the app\u2019s storage'));

    // YouTube loads a page of its own (after a sign-in, say): our script is not in it.
    await app.goto('https://www.youtube.com/tv?signed=in&code=4/abc#/browse?c=FEtopics').catch(() => undefined);
    check('a page YouTube loaded by itself is caught and YouTube is written again, with our script', await until(async () => !!(await ourWindow()), 15000));
    const after = await ourWindow();
    check('in a fresh window of the app, never over YouTube\u2019s own page: the app\u2019s storage, where the sign-in is kept',
        !!after && (await after.evaluate(() => localStorage.getItem('tube.probe'))) === 'the app\u2019s storage',
        after ? await after.evaluate(() => origin + ' ' + localStorage.getItem('tube.probe')) : 'none');
    await sleep(4000);
    const writes = youtube.asked.filter((url) => url.split('?')[0] === '/tv').length;
    await sleep(4000);
    check('and only once: nothing is written over and over', youtube.asked.filter((url) => url.split('?')[0] === '/tv').length === writes,
        `${youtube.asked.length} asks`);
    // Where YouTube's window went, when the TV's engine lets the app see it (desktop Chromium does not):
    // another site is left to finish, and what YouTube's own address carried is handed to YouTube.
    const seenAt = await loaderPage.evaluate(() => [whereIs({ location: { href: 'https://www.youtube.com/tv?oxrt=1&code=4/abc#/browse' } }),
        whereIs({ location: { href: 'https://accounts.google.com/o/oauth2/auth?x=1' } }), whereIs({ get location() { throw new Error('cross-origin'); } })]);
    check('the loader tells YouTube\u2019s own pages from another site\u2019s, and reads what the address carries',
        seenAt[0].youtube && seenAt[0].search === '?oxrt=1&code=4/abc' && seenAt[0].hash === '/browse' && !seenAt[1].youtube && seenAt[2] === null,
        JSON.stringify(seenAt));
    await loaderPage.evaluate(() => { loader.search = '?oxrt=1&code=4/abc'; reopen('/browse'); });
    const carried = await until(async () => { const w = await ourWindow(); return !!w && /\?oxrt=1&code=4\/abc#\/browse$/.test(await w.evaluate(() => window.__ytHeadRan)); }, 15000);
    check('and YouTube\u2019s own scripts read it, once, as the page starts (what a sign-in hands back)', carried
        && (await loaderPage.evaluate(() => loader.search)) === '');
    const shown = await ourWindow();

    const before = errors.length;
    // The page as Samsung's YouTube app gets it, from the app's service: used when the service answers.
    check('with no service answering, YouTube was loaded directly, as a TV browser', (await (await ourWindow()).evaluate(() => window.__tubeFlavour)) === 'browser');
    const launched = await loaderPage.evaluate(() => window.__tubeLaunched || []);
    check('the app starts its own service, as a Tizen app does, when it opens', launched.some((one) => one === 'http://tizen.org/appcontrol/operation/service U1tmTube55.UltimatiumTubeService'),
        JSON.stringify(launched));
    check('and, the service not starting, the page is told so (a notice says why YouTube\u2019s browser version is on)',
        (await (await ourWindow()).evaluate(() => window.__tubeServiceDown)) === true);

    // A wallpaper from the app's own files, with no service: handed to the page by the loader.
    const asset = await (await ourWindow()).evaluate(() => new Promise((resolve) => window.opener.tubeAsset('wallpapers/blue-flames.jpg', (address) => {
        if (!address) { resolve('none'); return; }
        const picture = new Image();
        picture.onload = () => resolve(`${address.slice(0, 5)} ${picture.naturalWidth}x${picture.naturalHeight}`);
        picture.onerror = () => resolve(`unloadable ${address.slice(0, 20)}`);
        picture.src = address;
    })));
    check('wallpapers come from the app\u2019s own files, with no service running', /^blob: \d+x\d+$/.test(asset) && !/^blob: 0x/.test(asset), asset);
    check('and nothing outside the wallpapers is handed out', (await (await ourWindow()).evaluate(() => new Promise((resolve) => window.opener.tubeAsset('loader.js', resolve)))) === null);
    const fakeService = { page: true };
    const service = await new Promise((resolve) => {
        const fake = require('http').createServer((req, res) => {
            // As the app's service answers: its ping with 204, the page with the page.
            if (req.url.indexOf('/__tube/ping') === 0) { res.writeHead(204, { 'access-control-allow-origin': '*' }); res.end(); return; }
            if (req.url.indexOf('/__tube/tvpage') !== 0) { res.writeHead(404); res.end(); return; }
            if (!fakeService.page) { res.writeHead(502, { 'access-control-allow-origin': '*' }); res.end('YouTube answered 500'); return; }
            res.writeHead(200, { 'content-type': 'text/html', 'access-control-allow-origin': '*' });
            res.end('<!DOCTYPE html><html><head><title>YouTube</title><script>window.__ytApp = "samsung app";</script></head><body>'
                + '<div id="yt">stand-in youtube tv</div><script>window._yttv = {};</script></body></html>');
        });
        fake.listen(8189, '127.0.0.1', () => resolve(fake));
    });
    await loaderPage.evaluate(() => window.postMessage({ tube: 'reload', hash: '/' }, '*'));
    const appPage = async () => { const win = await ourWindow(); return win ? win.evaluate(() => `${window.__ytApp || ''}|${window.__tubeFlavour}`).catch(() => '') : ''; };
    check('in UltimatiumTube mode the page is the one YouTube gives Samsung\'s YouTube app, from the service',
        await until(async () => (await appPage()) === 'samsung app|app', 15000), await appPage());
    check('and the page is not told the service failed', (await (await ourWindow()).evaluate(() => `${window.__tubeServiceDown}|${window.__tubePageMissed}`)) === 'false|false');
    fakeService.page = false;
    await loaderPage.evaluate(() => window.postMessage({ tube: 'reload', hash: '/' }, '*'));
    const missed = async () => { const win = await ourWindow(); return win ? win.evaluate(() => `${window.__tubeFlavour}|${window.__tubeServiceDown}|${window.__tubePageMissed}`).catch(() => '') : ''; };
    check('the service running but YouTube not giving it the page: YouTube directly, and not called a service that did not start',
        await until(async () => (await missed()) === 'browser|false|true', 25000), await missed());
    fakeService.page = true;
    await loaderPage.evaluate(() => {
        localStorage.setItem('tube.settings', JSON.stringify({ uiMode: 'stock' }));
        window.postMessage({ tube: 'reload', hash: '/' }, '*');
    });
    check('in YT Dummy mode YouTube is loaded directly, as youtube-dummy loads it',
        await until(async () => (await appPage()) === '|browser', 15000), await appPage());
    await new Promise((resolve) => service.close(resolve));

    // Full animations switched off in the settings: the next load leaves YouTube's choice alone.
    await loaderPage.evaluate(() => {
        localStorage.setItem('tube.settings', JSON.stringify({ fullAnimation: false }));
        window.postMessage({ tube: 'reload', hash: '/' }, '*');
    });
    const plain = async () => {
        const win = await ourWindow();
        return win ? win.evaluate(() => window.__ytCfg && window.__ytCfg.LIVING_ROOM_APP_QUALITY).catch(() => null) : null;
    };
    check('with Full animations off, YouTube keeps its own choice for the browser',
        await until(async () => (await plain()) === 'TV_APP_QUALITY_LIMITED_ANIMATION', 15000), String(await plain()));
    const again = await ourWindow();

    // The message the Exit key sends (Chromium ignores keyCode in a made-up key event).
    await (again || shown || app).evaluate(() => window.opener.postMessage({ tube: 'exit' }, '*')).catch(() => undefined);
    check('Exit leaves the app', await until(() => loaderPage.evaluate(() => window.__tubeExited === true), 5000));

    // Self-updating. The app is opened again; a newer version is on GitHub.
    youtube.update = 'good';
    await loaderPage.evaluate(() => localStorage.setItem('tube.settings', '{}'));
    const reopened = context.waitForEvent('page', { timeout: 15000 }).catch(() => null);
    await loaderPage.reload();
    await reopened;
    const kept = async () => loaderPage.evaluate(() => {
        const one = JSON.parse(localStorage.getItem('tube.update.modern') || localStorage.getItem('tube.update.legacy') || 'null');
        return one && one.version;
    }).catch(() => null);
    check('once YouTube is open, a newer UltimatiumTube on GitHub is fetched and kept for the next start', await until(async () => (await kept()) === '99.0.0', 35000),
        `${String(await kept())} after ${JSON.stringify(youtube.updates.slice(-4))}`);
    check('the version already running is not swapped under the viewer', await until(async () => !!(await ourWindow()), 3000));

    const next = context.waitForEvent('page', { timeout: 15000 }).catch(() => null);
    await loaderPage.reload();
    await next;
    const updated = async () => {
        const pages = context.pages().filter((p) => p !== loaderPage && !p.isClosed());
        const marks = await Promise.all(pages.map((p) => p.evaluate(() => window.__tubeUpdated).catch(() => null)));
        return marks.filter(Boolean)[0] || null;
    };
    check('the next time the app opens, the update is what runs', await until(async () => (await updated()) === '99.0.0', 15000), String(await updated()));

    // A kept version that never starts is dropped, and the app's own runs again.
    const flavor = JSON.parse(fs.readFileSync(path.join(dir, 'build.json'), 'utf8')).flavor;
    await loaderPage.evaluate((kind) => localStorage.setItem(`tube.update.${kind}`,
        JSON.stringify({ version: '98.0.0', protocol: 1, script: "window.__tubeUpdated = 'bad';", at: Date.now() })), flavor);
    youtube.update = 'none';
    const broken = context.waitForEvent('page', { timeout: 15000 }).catch(() => null);
    await loaderPage.reload();
    await broken;
    check('an update that does not start is dropped, and the app\u2019s own script runs again', await until(async () => {
        const back = await ourWindow();
        const dropped = await loaderPage.evaluate((kind) => !localStorage.getItem(`tube.update.${kind}`), flavor).catch(() => false);
        return !!back && dropped;
    }, 50000));
    check('no script errors on the way', errors.length === 0 && before === 0, JSON.stringify(errors.slice(0, 3)));

    await browser.close();
    server.close();
    const failed = results.filter((ok) => !ok).length;
    console.log(`\n${results.length - failed}/${results.length} checks passed.`);
    process.exit(failed ? 1 : 0);
})().catch((error) => { console.log(`FAIL  ${error.stack}`); process.exit(1); });
