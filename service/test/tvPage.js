'use strict';

// The TV page as YouTube gives it to Samsung's YouTube app: asked with that app's user agent, handed
// back to the loader as it came; anything that is not the page is not handed back. The last good page is
// kept and handed on when YouTube is slow or failing, so a slow YouTube does not leave the TV on the
// browser's page.

const http = require('http');
const express = require('express');

const results = [];
const check = (label, ok, detail) => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok || !detail ? '' : `  <- ${detail}`}`);
    results.push(!!ok);
};

const upstream = { asked: [], answer: 'page', delay: 0, page: 'the app' };
const pageOf = (body) => `<!DOCTYPE html><html><head><script>ytcfg.set({"INNERTUBE_CONTEXT":{}});</script></head><body>${body}</body></html>`;

const youtube = http.createServer((req, res) => {
    upstream.asked.push({ url: req.url, agent: req.headers['user-agent'], language: req.headers['accept-language'] });
    setTimeout(() => {
        if (upstream.answer === 'page') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(pageOf(upstream.page)); return; }
        if (upstream.answer === 'consent') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><body>Before you continue</body></html>'); return; }
        res.writeHead(500); res.end('broken');
    }, upstream.delay);
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

youtube.listen(0, '127.0.0.1', () => {
    process.env.TUBE_TV_PAGE_URL = `http://127.0.0.1:${youtube.address().port}/tv`;
    process.env.TUBE_TV_PAGE_WAIT = '300';
    const { attach, forget, APP_AGENT } = require('../lib/tvPage.js');
    const app = express();
    attach(app);
    const server = app.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        const ask = () => new Promise((resolve, reject) => {
            http.get({ host: '127.0.0.1', port, path: '/__tube/tvpage', headers: { 'Accept-Language': 'de-DE' } }, (res) => {
                const parts = [];
                res.on('data', (c) => parts.push(c));
                res.on('end', () => resolve({
                    status: res.statusCode, cors: res.headers['access-control-allow-origin'],
                    kind: res.headers['x-tube-page'], body: Buffer.concat(parts).toString()
                }));
            }).on('error', reject);
        });

        (async () => {
            const page = await ask();
            check('the TV page comes back as YouTube gave it', page.status === 200 && page.body === pageOf('the app') && page.kind === 'fresh', `${page.status} ${page.body.slice(0, 60)}`);
            check('asked as Samsung\'s YouTube app (Cobalt)', /Cobalt\//.test(upstream.asked[0].agent) && upstream.asked[0].agent === APP_AGENT, upstream.asked[0].agent);
            check('in the TV\'s language', upstream.asked[0].language === 'de-DE', upstream.asked[0].language);
            check('readable by the app\'s loader, from wherever it runs', page.cors === '*', page.cors);

            upstream.answer = 'consent';
            const other = await ask();
            check('a page that is not the TV app is never handed back: the last good one is', other.status === 200 && other.body === pageOf('the app') && other.kind === 'kept', `${other.status} ${other.kind}`);

            upstream.answer = 'broken';
            const broken = await ask();
            check('nor a failure: the last good page stands in', broken.status === 200 && broken.kind === 'kept', `${broken.status} ${broken.kind}`);

            forget();
            const none = await ask();
            check('with no good page kept, a failure is answered as one', none.status === 502, none.status);

            upstream.answer = 'page';
            upstream.page = 'first';
            await ask();
            upstream.page = 'second';
            upstream.delay = 1500;
            const before = Date.now();
            const slow = await ask();
            check('YouTube slow to answer: the kept page is handed on at once, not waited for',
                slow.status === 200 && slow.body === pageOf('first') && slow.kind === 'kept' && Date.now() - before < 1200, `${slow.kind} ${Date.now() - before}ms`);
            await wait(1500);
            upstream.delay = 0;
            upstream.answer = 'broken';
            const after = await ask();
            check('and the page it was still fetching is kept for next time', after.body === pageOf('second'), after.body.slice(-40));

            forget();
            upstream.answer = 'page';
            upstream.delay = 400;
            const asked = upstream.asked.length;
            const both = await Promise.all([ask(), ask(), ask()]);
            check('many asks at once go to YouTube as one', upstream.asked.length === asked + 1 && both.every((one) => one.status === 200), `${upstream.asked.length - asked} asks`);

            server.close();
            youtube.close();
            const failed = results.filter((ok) => !ok).length;
            console.log(`\n${results.length - failed}/${results.length} checks passed.`);
            process.exit(failed ? 1 : 0);
        })().catch((error) => { console.log(`FAIL  ${error.stack}`); process.exit(1); });
    });
});
