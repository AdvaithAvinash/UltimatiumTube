'use strict';

// Checks what is inside the packaged .wgt, and with --release fails on any dev-only surface in it.

const { readFileSync, existsSync } = require('fs');
const { basename, join } = require('path');
const JSZip = require('jszip');

const ui = require('./lib/report.js');
const paths = require('./lib/paths.js');
const { ROOT, load } = require('./lib/config.js');
const { assertNoTokens } = require('./lib/inject.js');

const RELEASE = process.argv.includes('--release');

// The userscript is evaluated on every launch, so a jump past this ceiling is a regression.
const MOST_BYTES = 400 * 1024;

// Patterns, not substrings, so a bundled es-errors/eval.js is not taken for the eval route.
const DEV_SURFACES = [
    { what: 'the eval endpoint', marker: /["']\/eval["']/ },
    { what: 'the dev bridge token', marker: /x-tube-token/ },
    { what: 'the dev routes', marker: /\/__tube\/dev\// },
    { what: 'the remote inspector', marker: /\/__tube\/chii\// }
];

const REQUIRED = ['config.xml', 'icon.png', 'index.html', 'loader.js', 'userScript.js', 'build.json', 'service/dist/index.js',
    'stremio/index.html', 'stremio/core.js', 'stremio/grayjay.js', 'stremio/ui.js', 'stremio/style.css', 'stremio/hls.min.js',
    'wallpapers/blue-flames.jpg'];

// AniUltimatium was taken out of the app; nothing of it may be packaged again.
const REMOVED = ['aniultimatium/'];

const unless = (ok, message) => (ok ? [] : [message]);

const tokenFailures = (code, where) => {
    try {
        assertNoTokens(code, where);
        return [];
    } catch (error) {
        return [error.message.split('\n')[0]];
    }
};

// A double hyphen inside a comment makes config.xml unparseable, and the television answers that
// with "Load archive info fail" long after every check here has passed.
const commentFailures = (config) => (config.match(/<!--[\s\S]*?-->/g) || [])
    .filter((comment) => comment.slice(4, -3).indexOf('--') !== -1)
    .map((comment) => `a comment in config.xml carries a double hyphen, which no XML parser accepts: `
        + `${comment.replace(/\s+/g, ' ').slice(0, 60)}…`);

// Tizen 5.0 and older (required_version 3.0) run in Samsung's YouTube engine, as 1.14 and 1.15 did,
// since those TVs cannot sign in in their web engine; the page comes from the service.
const isLegacy = (config) => /required_version="3\.0"/.test(config);

const containerFailures = (config, ports) => [].concat(
    unless(/metadata\/pkgid"\s+value="com\.samsung\.tv\.cobalt"/.test(config), 'the 5.0 widget claims no Cobalt package'),
    unless(/metadata\/nativeID"\s+value="com\.samsung\.tv\.cobalt-yt"/.test(config), 'the 5.0 widget names no Cobalt app'),
    unless(new RegExp(`native\\.userdata"\\s+value="--base_url=http://127\\.0\\.0\\.2:${ports.proxy}/tv `).test(config),
        `the 5.0 widget does not load its page from the service on port ${ports.proxy}`),
    unless(/--dial_name=\S+ --use_eden/.test(config), 'the 5.0 widget dropped --dial_name or --use_eden, without which the container never shows'),
    unless(!/--proxy=|force\.loadDefaultURI/.test(config), 'the 5.0 widget carries the web engine\'s or a proxy\'s settings')
);

const manifestFailures = (config, ports) => [].concat(
    commentFailures(config),
    // YouTube runs in the TV's own engine, loaded by index.html: a claimed container slot would start
    // Cobalt instead, and the app would depend on its service answering again. Not so the 5.0 widget.
    isLegacy(config) ? containerFailures(config, ports) : [],
    unless(isLegacy(config) || !/nativeID|native\.userdata/.test(config), 'config.xml claims a Cobalt container slot again'),
    unless(/<content src="index\.html"\/>/.test(config), 'config.xml does not open the loader'),
    unless(/multitasking\.support"\s+value="true"/.test(config),
        'multitasking.support is not true, so the app is killed on focus loss rather than hidden'),
    unless(!/use\.game\.mode"\s+value="true"/.test(config),
        'use.game.mode is on, which leaves the video element at networkState 0'),
    unless(isLegacy(config) || !/--proxy=|--base_url=/.test(config), 'config.xml carries Cobalt switches')
);

const audit = async (widget) => {
    const wgt = join(ROOT, widget);
    if (!existsSync(wgt)) {
        throw Object.assign(new Error(`No widget at ${widget}\n  Run: npm run package`),
            { isFriendly: true });
    }

    const zip = await JSZip.loadAsync(readFileSync(wgt));
    const named = Object.keys(zip.files).filter((name) => !zip.files[name].dir);

    const service = named.indexOf('service/dist/index.js') !== -1
        ? await zip.file('service/dist/index.js').async('string')
        : '';

    const userScript = named.find((name) => /userScript[^/]*\.js$/.test(name));
    const bundle = userScript ? await zip.file(userScript).async('string') : '';

    const config = named.indexOf('config.xml') !== -1
        ? await zip.file('config.xml').async('string')
        : null;

    const present = DEV_SURFACES.filter((surface) => surface.marker.test(service));
    const size = Buffer.byteLength(bundle);

    const failures = [].concat(
        REQUIRED.filter((name) => named.indexOf(name) === -1)
            .map((name) => `${name} is missing from the widget`),
        // Tizen resolves <content src> and <icon src> against the archive root, and cobalt.js reads
        // ../../config.xml from service/dist at runtime.
        unless(named.indexOf('app/config.xml') === -1,
            'config.xml is filed under app/ rather than at the archive root'),
        unless(!!userScript, 'no userscript asset is packaged'),
        named.filter((name) => REMOVED.some((prefix) => name.indexOf(prefix) === 0))
            .map((name) => `${name} belongs to something taken out of the app`),
        tokenFailures(service, 'the service bundle'),
        tokenFailures(bundle, 'the userscript'),
        RELEASE ? present.map((surface) => `${surface.what} is in the shipped service bundle`) : [],
        unless(size <= MOST_BYTES,
            `the userscript is ${ui.bytes(size)}, over the ${ui.bytes(MOST_BYTES)} budget`),
        config === null ? [] : manifestFailures(config, load().ports)
    );

    const notes = RELEASE ? [] : present.map((surface) => `carries ${surface.what}`);

    return { named, size, failures, notes };
};

const WIDGETS = [paths.WGT, paths.WGT_LEGACY];

const main = async () => {
    ui.heading(RELEASE ? 'audit (release)' : 'audit');

    const audited = await Promise.all(WIDGETS.map((widget) => audit(widget)
        .then((result) => Object.assign({ widget }, result))));

    const failures = audited.flatMap((result) => result.failures
        .map((message) => ({ widget: result.widget, message })));

    if (failures.length) {
        failures.forEach((failure) => ui.fail(basename(failure.widget), failure.message));
        ui.blank();
        ui.note(`${failures.length} problem${failures.length === 1 ? '' : 's'} in the widgets.`);
        process.exit(1);
    }

    audited.forEach((result) => {
        ui.ok(basename(result.widget), `${result.named.length} entries · userscript ${ui.bytes(result.size)}`);
        result.notes.forEach((note) => ui.warn(note));
    });
    ui.blank();
    ui.note(RELEASE ? 'Nothing dev-only is in them.' : 'Contents are as expected.');
};

main().catch((error) => ui.crash(error));
