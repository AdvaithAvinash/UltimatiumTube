'use strict';

const { execFileSync } = require('child_process');
const { existsSync, mkdirSync, statSync, rmSync, cpSync, readdirSync, readFileSync, writeFileSync } = require('fs');
const { join, dirname, relative, sep } = require('path');
const JSZip = require('jszip');

const ui = require('./lib/report.js');
const { load, parseUrl, ROOT } = require('./lib/config.js');
const paths = require('./lib/paths.js');
const { PROXY, DEV } = require('../service/lib/ports.js');

// Tizen 5.0 and older run YouTube inside Samsung's own YouTube engine (Cobalt), as 1.14 and 1.15 did:
// signing in works there and not in those TVs' web engine, which answers "Something went wrong" once
// the code is confirmed, and Cobalt offers "Sign in with your remote" too. Cobalt 20 cannot trust our
// CA, so the page is loaded from the service, which puts the userscript on it.
const APPS = [
    { label: 'UltimatiumTube 5.5+', output: paths.WGT, include: paths.WIDGET, requiredVersion: null, servedFrom: null, packageId: null, flavor: 'modern' },
    {
        // Tizen 5.0 and older: it installs from Tizen 3.0 (2017) up, and runs its service on the old
        // Node those sets carry. Sets before 2019 are untested.
        label: 'UltimatiumTube 5.0 and older',
        output: paths.WGT_LEGACY,
        include: paths.WIDGET_LEGACY,
        requiredVersion: '3.0',
        container: true,
        servedFrom: `http://127.0.0.2:${PROXY}/tv`,
        flavor: 'legacy',
        // The same package as the 5.5 widget: a TV runs one of the two, and a store that lists both
        // must see one app.
        packageId: null
    }
];

function friendly(message) {
    const error = new Error(message);
    error.isFriendly = true;
    return error;
}

function stageContents(staging, app) {
    app.include.forEach((entry) => {
        const from = join(ROOT, entry.from);
        if (!existsSync(from)) {
            throw friendly(
                `${entry.from} is missing, and it must be in the package.\n` +
                '  Run `npm run build` first.'
            );
        }
        const to = join(staging, entry.to);
        mkdirSync(dirname(to), { recursive: true });
        cpSync(from, to, { recursive: true });
    });
}

// use.game.mode is what makes getVideoPlaybackQuality count frames at all.
const GAME_MODE = '<tizen:metadata key="http://samsung.com/tv/metadata/use.game.mode" value="true"/>';

const wantsGameMode = () => process.env.TUBE_GAME_MODE === '1';

const xmlAttribute = (value) => String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

function addCobaltProfile(staging) {
    const baseUrl = process.env.TUBE_COBALT_BASE_URL;
    const proxyUrl = process.env.TUBE_COBALT_PROXY;
    const content = process.env.TUBE_COBALT_CONTENT;
    if (!baseUrl && !proxyUrl && !content) return;
    if (!baseUrl || !proxyUrl) {
        throw friendly('TUBE_COBALT_BASE_URL and TUBE_COBALT_PROXY must be supplied together.');
    }
    if (content && /[\s"&<>]/.test(content)) {
        throw friendly('TUBE_COBALT_CONTENT must be a path without whitespace or XML characters.');
    }
    // --content replaces the Evergreen content directory wholesale, so it names the directory that
    // directly holds fonts/, icu/, licenses/ and ssl/certs/ — not the loader root above it.
    if (content && /\/app\/cobalt$|\/app$/.test(content)) {
        throw friendly(
            'TUBE_COBALT_CONTENT names the Evergreen content directory itself, not the tree above\n' +
            `  it. ${content}/content is probably what you meant.`
        );
    }

    const checkUrl = (name, value, scheme) => {
        const parsed = parseUrl(value);

        if (!parsed) throw friendly(`${name} is not a URL: ${value}`);
        if (parsed.protocol !== scheme) throw friendly(`${name} must use ${scheme.slice(0, -1)}.`);
    };

    // Cobalt allows plain http only to loopback and private addresses, even in a gold build.
    const privateHost = /^http:\/\/(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(baseUrl);
    checkUrl('TUBE_COBALT_BASE_URL', baseUrl, privateHost ? 'http:' : 'https:');
    checkUrl('TUBE_COBALT_PROXY', proxyUrl, 'http:');

    const path = join(staging, 'config.xml');
    const xml = readFileSync(path, 'utf8');
    const metadata = 'http://samsung.com/tv/metadata/native.userdata';
    const expression = new RegExp(`(<tizen:metadata\\s+key="${metadata}"\\s+value=")([^"]*)("\\s*/>)`);
    if (!expression.test(xml)) throw friendly('config.xml has no Cobalt native.userdata metadata.');

    // Replacing the whole switch list drops --use_eden and --dial_name, without which the
    // container reports a successful launch and never appears in getAppsContext.
    const existing = expression.exec(xml)[2].split(/\s+/).filter(Boolean)
        .filter((argument) => !/^--(base_url|proxy|content)=/.test(argument));

    const args = [
        `--base_url=${baseUrl}`,
        `--proxy=${proxyUrl}`,
        content ? `--content=${content}` : null,
        ...existing
    ].filter(Boolean).join(' ');

    writeFileSync(path, xml.replace(expression, `$1${xmlAttribute(args)}$3`));
}

// A proxy port changed here but not there launches the container at a port the service is not on,
// and the television shows nothing.
function checkThePortsAgree(staging, ports) {
    const expected = ports.proxy;

    if (PROXY !== Number(expected)) {
        throw friendly(
            `service/lib/ports.js binds the proxy on ${PROXY}, but tizen.config.json says it is on\n` +
            `  ${expected}. One of the two is wrong, and the set would show nothing.`
        );
    }

    // Nothing launches against the dev port, so a mismatch here costs a debugging session rather
    // than a television.
    if (DEV !== Number(ports.dev)) {
        throw friendly(
            `service/lib/ports.js binds the dev bridge on ${DEV}, but tizen.config.json says it is\n` +
            `  on ${ports.dev}. One of the two is wrong.`
        );
    }

    const xml = readFileSync(join(staging, 'config.xml'), 'utf8');
    const named = /--proxy=http:\/\/(?:\[[^\]]+\]|[^:\s"]+):(\d+)/.exec(xml);

    // The container route carries no --proxy: the boot screen names the address at every start.
    if (!named) return;
    if (Number(named[1]) === Number(expected)) return;

    throw friendly(
        `config.xml launches the container against port ${named[1]}, but tizen.config.json says\n` +
        `  the proxy is on ${expected}. One of the two is wrong, and the set would show nothing.`
    );
}

// Tizen refuses to install a widget whose required_version is above the platform's own.
function setRequiredVersion(staging, version) {
    const path = join(staging, 'config.xml');
    const xml = readFileSync(path, 'utf8');
    const expression = /(<tizen:application\b[^>]*\brequired_version=")[^"]*(")/;

    if (!expression.test(xml)) throw friendly('config.xml has no required_version to set.');

    writeFileSync(path, xml.replace(expression, `$1${version}$2`));
}

function setPackageId(staging, id) {
    const path = join(staging, 'config.xml');
    const xml = readFileSync(path, 'utf8');
    const found = /<tizen:application\b[^>]*\bpackage="([^"]+)"/.exec(xml);

    if (!found) throw friendly('config.xml names no package to rename.');
    if (!/^[0-9A-Za-z]{10}$/.test(id)) throw friendly(`A package id is ten letters and digits, not ${id}.`);

    writeFileSync(path, xml.split(found[1]).join(id));
}

// The web engine's launch settings, which the container route does not take.
const WEB_ENGINE = [
    /\n[ \t]*<!-- YouTube runs in the TV's own web engine[\s\S]*?-->/,
    /\n[ \t]*<tizen:metadata key="http:\/\/samsung\.com\/tv\/metadata\/waitingscreen\.type"[^>]*\/>/,
    /\n[ \t]*<tizen:metadata key="http:\/\/samsung\.com\/tv\/metadata\/force\.loadDefaultURI"[^>]*\/>/,
    /\n[ \t]*<tizen:metadata key="http:\/\/samsung\.com\/tv\/metadata\/category"[^>]*\/>/,
    /\n[ \t]*<tizen:metadata key="http:\/\/samsung\.com\/tv\/metadata\/application\/watchdog\.set"[^>]*\/>/
];

const meta = (key, value) => `    <tizen:metadata key="http://samsung.com/tv/metadata/${key}" value="${xmlAttribute(value)}"/>`;

// The TV starts Samsung's Cobalt (the engine of its own YouTube app) in place of index.html: the
// launch settings 1.14 and 1.15 shipped, which Tizen 5.0 TVs sign in with.
function useContainer(staging) {
    const path = join(staging, 'config.xml');
    const xml = WEB_ENGINE.reduce((text, expression) => text.replace(expression, ''), readFileSync(path, 'utf8'));

    const floating = '    <tizen:metadata key="http://samsung.com/tv/metadata/floating.navigation"';
    const fourK = /(<tizen:metadata key="http:\/\/samsung\.com\/tv\/metadata\/html5\.4k\.support"[^>]*\/>\n)/;
    if (xml.indexOf(floating) === -1 || !fourK.test(xml)) {
        throw friendly('config.xml has changed shape; the container settings have nowhere to go.');
    }

    const container = [
        '',
        meta('pkgid', 'com.samsung.tv.cobalt'),
        meta('nativeID', 'com.samsung.tv.cobalt-yt'),
        meta('native.userdata', '--base_url=file:///ultimatiumtube/boot.html --dial_name=UltimatiumTube --use_eden')
    ].join('\n');

    writeFileSync(path, xml
        .replace(floating, `${meta('prelaunch.support', 'true')}\n${floating}`)
        .replace(fourK, `$1${container}\n`)
        .replace(/<tizen:description>[^<]*<\/tizen:description>/, '<tizen:description>The proxy and userscript injection.</tizen:description>')
        .replace(/\n\n\n+/g, '\n\n'));
}

// The page shown only on a TV that does not hand the launch over to Cobalt: YouTube is loaded there in
// the TV's web engine, as the 5.5 widget does. Started only while the page is on screen, so a TV that
// keeps it in the background behind Cobalt never loads YouTube twice.
const FALLBACK = [
    '<script>',
    '(function () {',
    '    var started = false;',
    '    function start() {',
    '        if (started || document.hidden) return;',
    '        started = true;',
    "        var script = document.createElement('script');",
    "        script.src = 'loader.js';",
    '        document.body.appendChild(script);',
    '    }',
    "    document.addEventListener('visibilitychange', function () { setTimeout(start, 1500); });",
    '    setTimeout(start, 1500);',
    '}());',
    '</script>'
].join('\n');

function loadOnlyIfShown(staging) {
    const path = join(staging, 'index.html');
    const html = readFileSync(path, 'utf8');
    const tag = '<script src="loader.js"></script>';
    if (html.indexOf(tag) === -1) throw friendly('index.html no longer loads loader.js as expected.');

    writeFileSync(path, html.replace(tag, FALLBACK));
}

// Cobalt 20 has no --content, so --base_url points at the service instead.
function servePage(staging, baseUrl) {
    const path = join(staging, 'config.xml');
    const xml = readFileSync(path, 'utf8');
    const expression = /(<tizen:metadata\s+key="http:\/\/samsung\.com\/tv\/metadata\/native\.userdata"\s+value=")([^"]*)("\s*\/>)/;

    if (!expression.test(xml)) throw friendly('config.xml has no Cobalt native.userdata metadata.');

    const kept = expression.exec(xml)[2].split(/\s+/).filter(Boolean)
        .filter((argument) => !/^--(base_url|content)=/.test(argument));

    writeFileSync(path, xml.replace(expression, `$1${xmlAttribute([`--base_url=${baseUrl}`].concat(kept).join(' '))}$3`));
}

function addGameMode(staging) {
    const path = join(staging, 'config.xml');
    const xml = readFileSync(path, 'utf8');

    if (xml.indexOf('metadata/use.game.mode"') !== -1) return;

    writeFileSync(path, xml.replace('</widget>', `    ${GAME_MODE}\n</widget>`));
}

// Zip entry names always use forward slashes, so a widget built on Windows unpacks the same.
function addTree(zip, staging, directory) {
    readdirSync(directory, { withFileTypes: true }).forEach((entry) => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) return addTree(zip, staging, path);
        zip.file(relative(staging, path).split(sep).join('/'), readFileSync(path));
    });
}

async function writeWidget(staging, outPath) {
    const zip = new JSZip();

    addTree(zip, staging, staging);

    writeFileSync(outPath, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

// What the loader reads to know which published script is its kind, and whether one is newer.
function writeBuild(staging, config, app) {
    writeFileSync(join(staging, 'build.json'), JSON.stringify({ version: config.version, flavor: app.flavor }));
}

// The self-update channel: the scripts of this version and a manifest, under updates/, committed with
// each version so the loader finds them on GitHub. A length lets the loader tell a download cut short.
const UPDATE_PROTOCOL = 1;
const UPDATE_FILES = { modern: ['dist/userScript.js', 'userScript.js'], legacy: ['dist/userScript.legacy.js', 'userScript.legacy.js'] };

function publishUpdate(config) {
    const folder = join(ROOT, 'updates');
    mkdirSync(folder, { recursive: true });

    const files = Object.keys(UPDATE_FILES).reduce((listed, flavor) => {
        const [from, name] = UPDATE_FILES[flavor];
        const text = readFileSync(join(ROOT, from), 'utf8');
        writeFileSync(join(folder, name), text);
        listed[flavor] = { path: name, length: text.length };
        return listed;
    }, {});

    writeFileSync(join(folder, 'manifest.json'), `${JSON.stringify({
        name: 'UltimatiumTube', version: config.version, protocol: UPDATE_PROTOCOL, files
    }, null, 2)}\n`);
}

async function packageApp(config, app) {
    const staging = join(ROOT, '.package');
    const outPath = join(ROOT, app.output);

    rmSync(staging, { recursive: true, force: true });
    mkdirSync(staging, { recursive: true });
    mkdirSync(join(ROOT, paths.RELEASE), { recursive: true });

    const started = Date.now();
    try {
        stageContents(staging, app);
        if (app.requiredVersion) setRequiredVersion(staging, app.requiredVersion);
        if (app.packageId) setPackageId(staging, app.packageId);
        writeBuild(staging, config, app);
        if (app.container) {
            useContainer(staging);
            loadOnlyIfShown(staging);
        }
        if (app.servedFrom) servePage(staging, app.servedFrom);
        addCobaltProfile(staging);
        checkThePortsAgree(staging, config.ports);
        if (wantsGameMode()) addGameMode(staging);
        await writeWidget(staging, outPath);
    } finally {
        rmSync(staging, { recursive: true, force: true });
    }

    return { ms: Date.now() - started, size: statSync(outPath).size, path: app.output, label: app.label };
}

async function main() {
    const config = load();

    ui.heading('package', `v${config.version}`);
    if (wantsGameMode()) ui.note(ui.style.dim('  use.game.mode is on: a package for measuring, not for watching.'));
    ui.note(ui.style.dim('  building first...'));
    execFileSync('node', [join(__dirname, 'build.js')], { cwd: ROOT, stdio: 'inherit' });

    ui.group('packaging');
    // One at a time: both stage through .package.
    const results = await APPS.reduce(
        (queue, app) => queue.then((done) => packageApp(config, app).then((result) => done.concat(result))),
        Promise.resolve([])
    );
    results.forEach((result) => ui.ok(result.label, `${ui.bytes(result.size)} · ${result.path}`, result.ms));
    publishUpdate(config);
    ui.ok('self-update channel', `updates/ at ${config.version}`);

    ui.blank();
    ui.note('Packaged, signed by nobody.');
    ui.note(ui.style.dim('Install it through Tizen Homebrew, which signs it for the television it'));
    ui.note(ui.style.dim('runs on. A TV refuses an unsigned widget over sdb.'));
    ui.blank();
}

if (require.main === module) main().catch((err) => ui.crash(err));

module.exports = { useContainer, loadOnlyIfShown, servePage, APPS };
