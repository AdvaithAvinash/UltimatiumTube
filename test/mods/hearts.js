// Hearted comments: the website's comments read for their hearts, and the TV's comments marked with
// YouTube's own words for the heart, matched by the comment's id.

import assert from 'assert';
import { check, finish, withConfig } from '../harness.js';

const asked = [];
const answers = [];
global.window.fetch = (url, options) => {
    asked.push(JSON.parse(options.body));
    const answer = answers.shift();
    return Promise.resolve({ ok: !!answer, text: () => Promise.resolve(answer ? JSON.stringify(answer) : '') });
};
global.window.yt = { config_: { INNERTUBE_CONTEXT: { client: { hl: 'de' } } } };

const hearts = await import('../../mods/comments/hearts.js');
const { interceptJson } = await import('../../framework/registries/json.js');
interceptJson();

const settle = () => new Promise((done) => setTimeout(done, 20));

const comment = (id, key) => ({ payload: { commentEntityPayload: {
    properties: { commentId: id, toolbarStateKey: key },
    toolbar: { heartActiveTooltip: `❤ by @Channel` }
} } });
const toolbar = (key, heartState) => ({ payload: { engagementToolbarStateEntityPayload: { key, heartState } } });

const webPage = (ids, heartedIds, next) => ({
    frameworkUpdates: { entityBatchUpdate: { mutations: ids.map((id) => comment(id, `k-${id}`))
        .concat(ids.map((id) => toolbar(`k-${id}`, heartedIds.indexOf(id) !== -1 ? 'TOOLBAR_HEART_STATE_HEARTED' : 'TOOLBAR_HEART_STATE_UNHEARTED'))) } },
    // As the website sends it: the sort menu and each comment's replies carry tokens of the same kind.
    onResponseReceivedEndpoints: [
        { reloadContinuationItemsCommand: { continuationItems: [{ commentsHeaderRenderer: { sortMenu: { subMenuItems: [
            { serviceEndpoint: { continuationCommand: { token: 'sort', request: 'CONTINUATION_REQUEST_TYPE_WATCH_NEXT' } } }] } } }] } },
        { appendContinuationItemsAction: { continuationItems: [
            { commentThreadRenderer: { replies: { commentRepliesRenderer: { contents: [{ continuationItemRenderer: {
                continuationEndpoint: { continuationCommand: { token: 'replies', request: 'CONTINUATION_REQUEST_TYPE_WATCH_NEXT' } } } }] } } } }
        ].concat(next ? [{ continuationItemRenderer: {
            continuationEndpoint: { continuationCommand: { token: next, request: 'CONTINUATION_REQUEST_TYPE_WATCH_NEXT' } }
        } }] : []) } }
    ]
});

const watchPage = (token) => ({ contents: { twoColumnWatchNextResults: { results: { results: { contents: [
    { itemSectionRenderer: { targetId: 'comments-section', contents: [{ continuationItemRenderer: {
        continuationEndpoint: { continuationCommand: { token, request: 'CONTINUATION_REQUEST_TYPE_WATCH_NEXT' } }
    } }] } }
] } } } } });

const tvPage = (ids) => ({ continuationContents: { itemSectionContinuation: { contents: ids.map((id) => ({
    commentThreadRenderer: { comment: { commentRenderer: { commentId: id, authorText: { simpleText: '@someone' },
        publishedTimeText: { simpleText: '2 days ago' } } } }
})) } } });

const timeOf = (page, at) => page.continuationContents.itemSectionContinuation.contents[at]
    .commentThreadRenderer.comment.commentRenderer.publishedTimeText.simpleText;

check('the website: the first token is the one in the comments section', () => {
    assert.strictEqual(hearts.firstToken(watchPage('first')), 'first');
    assert.strictEqual(hearts.firstToken({ contents: {} }), '');
    assert.strictEqual(hearts.firstToken(null), '');
});

check('the website: every id, the hearted ones with YouTube’s words, and the next page', () => {
    const read = hearts.heartsOf(webPage(['a', 'b', 'c'], ['b'], 'second'));
    assert.deepStrictEqual(read.ids, ['a', 'b', 'c']);
    assert.deepStrictEqual(read.hearted, { b: '❤ by @Channel' });
    assert.strictEqual(read.next, 'second');
    assert.strictEqual(hearts.heartsOf(webPage(['a'], [], '')).next, '', 'a sort or replies token taken for the next page');
    assert.deepStrictEqual(hearts.heartsOf({}), { ids: [], hearted: {}, next: '' });
});

check('the TV: a hearted comment gets the heart after its time, once; the rest are left as they were', () => {
    const page = tvPage(['a', 'b']);
    assert.deepStrictEqual(hearts.mark(page, { b: '❤ by @Channel' }), ['a', 'b']);
    assert.strictEqual(timeOf(page, 0), '2 days ago');
    assert.strictEqual(timeOf(page, 1), '2 days ago · ❤ by @Channel');
    hearts.mark(page, { b: '❤ by @Channel' });
    assert.strictEqual(timeOf(page, 1), '2 days ago · ❤ by @Channel');
});

const opened = async () => {
    answers.push(watchPage('first'), webPage(['a', 'b'], ['b'], 'second'), webPage(['c', 'd'], ['d'], 'third'));
    JSON.parse(JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: 'vid1' } } }));
    await settle();
};

await opened();

check('a video opened: the website asked for it signed out in the TV’s language, two pages ahead', () => {
    assert.strictEqual(asked.length, 3);
    assert.strictEqual(asked[0].videoId, 'vid1');
    assert.strictEqual(asked[0].context.client.clientName, 'WEB');
    assert.strictEqual(asked[0].context.client.hl, 'de');
    assert.strictEqual(asked[1].continuation, 'first');
    assert.strictEqual(asked[2].continuation, 'second');
    assert.deepStrictEqual(hearts.state.hearts, { b: '❤ by @Channel', d: '❤ by @Channel' });
});

check('the TV’s comments, as kabuki reads them, carry the hearts', () => {
    const page = JSON.parse(JSON.stringify(tvPage(['a', 'b', 'd'])));
    assert.strictEqual(timeOf(page, 0), '2 days ago');
    assert.strictEqual(timeOf(page, 1), '2 days ago · ❤ by @Channel');
    assert.strictEqual(timeOf(page, 2), '2 days ago · ❤ by @Channel');
    assert.strictEqual(asked.length, 3, 'asked again while every comment was known');
});

await (async () => {
    answers.push(webPage(['e'], [], ''));
    JSON.parse(JSON.stringify(tvPage(['e', 'f'])));
    await settle();
})();

check('a TV page past what is known asks the website for its next page', () => {
    assert.strictEqual(asked.length, 4);
    assert.strictEqual(asked[3].continuation, 'third');
    assert.ok(hearts.state.seen.e);
});

check('turned off: no video is asked about', () => withConfig({ showHeartedComments: false }, () => {
    JSON.parse(JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: 'vid2' } } }));
    assert.strictEqual(hearts.state.videoId, 'vid1');
    assert.strictEqual(asked.length, 4);
}));

finish();
