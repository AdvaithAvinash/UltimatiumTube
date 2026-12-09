import { configRead, nativeJson, onResponse, warn } from '../../framework/index.js';

// Hearted comments: the comments the channel gave a heart, marked "❤ by @channel" beside their time, as
// YouTube's website and phone app show them. YouTube's TV app is sent no heart at all, so the hearts
// are read from the website's answer for the same video (public, asked signed out) and matched to the
// TV's comments by their id.
//
// The website's comments are asked for as soon as a video opens, a page ahead of the TV's, so they are
// there when the comments are opened; each page of comments the TV shows asks for the next one.

const WEB = { clientName: 'WEB', clientVersion: '2.20251201.01.00' };
const HEARTED = 'TOOLBAR_HEART_STATE_HEARTED';
// Two hundred comments at most, for each video.
const MOST_PAGES = 10;

const state = { videoId: '', hearts: {}, seen: {}, next: '', pages: 0, asking: false, language: 'en' };

const wanted = () => configRead('showHeartedComments') !== false;

const find = (node, test, depth) => {
    if (!node || typeof node !== 'object' || (depth || 0) > 60) return null;
    if (test(node)) return node;
    return Object.keys(node).reduce((found, key) => found || find(node[key], test, (depth || 0) + 1), null);
};

const each = (node, test, visit, depth) => {
    if (!node || typeof node !== 'object' || (depth || 0) > 60) return;
    if (test(node)) visit(node);
    Object.keys(node).forEach((key) => each(node[key], test, visit, (depth || 0) + 1));
};

// --- the website's answers, read

// The first page of comments: the token in the comments section of the website's watch answer.
const firstToken = (answer) => {
    const section = find(answer, (node) => node.targetId === 'comments-section' && !!node.contents);
    const command = find(section, (node) => !!(node.continuationCommand && node.continuationCommand.token));
    return command ? String(command.continuationCommand.token) : '';
};

// A page of the website's comments: every comment id on it, the hearted ones with YouTube's own words
// for the heart ("❤ by @channel"), and the token of the page after it.
const heartsOf = (answer) => {
    const mutations = (((answer && answer.frameworkUpdates) || {}).entityBatchUpdate || {}).mutations || [];
    const payloads = mutations.map((mutation) => (mutation && mutation.payload) || {});

    const states = payloads
        .filter((payload) => payload.engagementToolbarStateEntityPayload)
        .reduce((all, payload) => {
            const toolbar = payload.engagementToolbarStateEntityPayload;
            all[toolbar.key] = toolbar.heartState;
            return all;
        }, {});

    const comments = payloads
        .filter((payload) => payload.commentEntityPayload && payload.commentEntityPayload.properties)
        .map((payload) => payload.commentEntityPayload);

    const ids = comments.map((comment) => String(comment.properties.commentId || '')).filter(Boolean);
    const hearted = comments
        .filter((comment) => states[comment.properties.toolbarStateKey] === HEARTED)
        .reduce((all, comment) => {
            const said = comment.toolbar && comment.toolbar.heartActiveTooltip;
            all[comment.properties.commentId] = String(said || '\u2764 by the creator');
            return all;
        }, {});

    // The page after: the "more" item at the end of the page's own list of comments (the sort menu and
    // each comment's replies carry tokens of the same kind, so only that last item will do).
    const lists = (Array.isArray(answer && answer.onResponseReceivedEndpoints) ? answer.onResponseReceivedEndpoints : [])
        .map((endpoint) => (endpoint.appendContinuationItemsAction || endpoint.reloadContinuationItemsCommand || {}).continuationItems)
        .filter(Array.isArray);
    const last = lists.map((items) => items[items.length - 1]).filter((item) => item && item.continuationItemRenderer).pop();
    const more = find(last, (node) => !!(node.continuationCommand && node.continuationCommand.token));

    return { ids, hearted, next: more ? String(more.continuationCommand.token) : '' };
};

// --- the TV's answers, marked

// Each comment of the TV's that the channel hearted gets YouTube's words for it after its time.
const mark = (response, hearts) => {
    const ids = [];
    each(response, (node) => !!(node.commentRenderer && node.commentRenderer.commentId), (node) => {
        const comment = node.commentRenderer;
        ids.push(String(comment.commentId));
        const said = hearts[comment.commentId];
        if (!said) return;

        const time = comment.publishedTimeText || {};
        const before = time.simpleText || (Array.isArray(time.runs) ? time.runs.map((run) => run.text || '').join('') : '');
        if (before.indexOf(said) !== -1) return;
        comment.publishedTimeText = { simpleText: before ? `${before} \u00b7 ${said}` : said };
    });
    return ids;
};

// --- asking

const ask = (body) => window.fetch('/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ context: { client: Object.assign({ hl: state.language }, WEB) } }, body))
}).then((response) => (response.ok ? response.text() : ''))
    // Read with the page's own parser, so the website's answer is not taken for one of the TV's.
    .then((text) => (text ? nativeJson().parse(text) : null));

const take = (videoId, page) => {
    if (state.videoId !== videoId || !page) return;
    page.ids.forEach((id) => { state.seen[id] = true; });
    Object.keys(page.hearted).forEach((id) => { state.hearts[id] = page.hearted[id]; });
    state.next = page.next;
    state.pages += 1;
};

const more = (videoId, token) => {
    if (!token || state.asking || state.pages >= MOST_PAGES) return Promise.resolve();
    state.asking = true;
    return ask({ continuation: token })
        .then((answer) => take(videoId, answer ? heartsOf(answer) : null))
        .catch((error) => warn('hearted comments', `comments: ${error && error.message}`))
        .then(() => { state.asking = false; });
};

const begin = (videoId) => {
    state.videoId = videoId;
    state.hearts = {};
    state.seen = {};
    state.next = '';
    state.pages = 0;
    state.asking = false;

    ask({ videoId })
        .then((answer) => {
            if (state.videoId !== videoId || !answer) return undefined;
            // The first two pages, so the first the TV shows is covered whatever it asks for first.
            return more(videoId, firstToken(answer)).then(() => more(videoId, state.next));
        })
        .catch((error) => warn('hearted comments', `watch: ${error && error.message}`));
};

// A video opened: the TV's watch answer names it.
onResponse('hearted comments: video', ['currentVideoEndpoint'], (response) => {
    if (!wanted()) return;
    const endpoint = response.currentVideoEndpoint && response.currentVideoEndpoint.watchEndpoint;
    const videoId = endpoint && endpoint.videoId;
    if (!videoId || videoId === state.videoId) return;

    const context = window.yt && window.yt.config_ && window.yt.config_.INNERTUBE_CONTEXT;
    if (context && context.client && context.client.hl) state.language = String(context.client.hl);
    begin(String(videoId));
});

// A page of the TV's comments: marked, and the website's next page asked for when the TV has gone past
// what is known.
onResponse('hearted comments: page', ['continuationContents'], (response) => {
    if (!wanted() || !state.videoId) return;
    const ids = mark(response, state.hearts);
    if (ids.some((id) => !state.seen[id])) more(state.videoId, state.next);
});

export { firstToken, heartsOf, mark, state, begin };
