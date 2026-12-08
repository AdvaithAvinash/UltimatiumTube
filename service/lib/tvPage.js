'use strict';

// YouTube's TV page as YouTube gives it to Samsung's own YouTube app. YouTube decides from the first
// load of /tv which TV app it serves: to Samsung's YouTube engine (Cobalt) the full one, with Shorts in
// the Shorts player (a sequence of Shorts with each) and search as in the app; to a TV's web browser a
// cut-down one. The app's loader runs in that browser, which cannot say it is anything else, so it
// asks here, and this asks YouTube as Samsung's YouTube app does. Nothing else depends on it: a loader
// that gets no answer loads YouTube itself.

const { PassThrough } = require('stream');

const { send } = require('./sending.js');

const ROUTE = '/__tube/tvpage';

// Samsung's YouTube app, as YouTube sees it (a 2023 set's Cobalt 25).
const APP_AGENT = 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 8.0) AppleWebKit/537.36 (KHTML, like Gecko) 120.0.6099.5/8.0 TV Safari/537.36 '
    + 'Cobalt/25.lts.30.1034943-gold (unlike Gecko) v8/8.8.278.17-jit gles Evergreen-Full';

const pageUrl = () => process.env.TUBE_TV_PAGE_URL || 'https://www.youtube.com/tv';

const get = () => {
    const req = new PassThrough();
    req.method = 'GET';
    req.end();
    return req;
};

const looksRight = (text) => /<html/i.test(text) && /ytcfg|INNERTUBE_CONTEXT|kabuki/.test(text);

// The last page YouTube gave, handed on when YouTube is slow or failing, so a TV whose YouTube answers
// late still gets the full app and not the browser's page. Kept for half an hour; a fresh one replaces
// it whenever YouTube answers, and one ask at a time goes to YouTube however many wait on it.
const KEPT_FOR = 30 * 60 * 1000;
const waitFor = () => Number(process.env.TUBE_TV_PAGE_WAIT) || 6000;
const kept = { page: null, at: 0, asking: null };

const keptPage = () => (kept.page && Date.now() - kept.at < KEPT_FOR ? kept.page : null);

const headersFor = (language) => ({
    'user-agent': APP_AGENT,
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': String(language || 'en-US,en;q=0.9').slice(0, 200),
    'accept-encoding': 'gzip, deflate'
});

const askYouTube = (language) => {
    if (kept.asking) return kept.asking;

    const asking = send(pageUrl(), get(), headersFor(language))
        .then((response) => response.text().then((text) => ({ status: response.status, text })))
        .then((answer) => {
            if (answer.status !== 200 || !looksRight(answer.text)) throw new Error(`YouTube answered ${answer.status}`);
            kept.page = answer.text;
            kept.at = Date.now();
            return answer.text;
        });

    kept.asking = asking.then((text) => { kept.asking = null; return text; }, (error) => { kept.asking = null; throw error; });
    return kept.asking;
};

// Asked once soon after the service starts, so the first opening of the app has a page waiting; again
// a little later if YouTube could not be reached yet (a TV just switched on may have no network).
const warm = (after) => setTimeout(() => {
    askYouTube().catch(() => {
        if (after < 60000) warm(after * 4);
    });
}, after);

const attach = (app) => app.get(ROUTE, (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Cache-Control', 'no-store');

    const answered = { done: false };
    const answer = (status, type, body, kind) => {
        if (answered.done) return;
        answered.done = true;
        if (kind) res.set('X-Tube-Page', kind);
        res.status(status).type(type).send(body);
    };
    const handKept = () => {
        const page = keptPage();
        if (page) answer(200, 'text/html', page, 'kept');
        return !!page;
    };

    // YouTube slow to answer: the kept page now, while the fresh one is still kept for next time.
    const slow = setTimeout(handKept, waitFor());

    askYouTube(req.get('accept-language')).then((page) => {
        clearTimeout(slow);
        answer(200, 'text/html', page, 'fresh');
    }, (error) => {
        clearTimeout(slow);
        if (!handKept()) answer(502, 'text/plain', String((error && (error.code || error.message)) || 'no answer'));
    });
});

const forget = () => {
    kept.page = null;
    kept.at = 0;
    kept.asking = null;
};

module.exports = { attach, warm, forget, ROUTE, APP_AGENT, looksRight };
