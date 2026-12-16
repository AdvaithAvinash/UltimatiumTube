// View as (#46): which song a video is, its timed words and the line sung at a moment, and the
// overlay of ours laid in YouTube's player for Audio and Lyrics, gone again for Video.

import assert from 'assert';
import { check, finish } from '../harness.js';

const { songOf, parseLrc, lineAt, pickAnswer, wordsOf } = await import('../../mods/viewAs/lyrics.js');

check('a "Topic" channel: the channel is the artist, the title the song', () => {
    assert.deepStrictEqual(songOf({ title: 'Blinding Lights', author: 'The Weeknd - Topic', lengthSeconds: '200' }),
        { artist: 'The Weeknd', track: 'Blinding Lights', duration: 200 });
});

check('"Artist - Song (Official Video)": the noise is left out', () => {
    assert.deepStrictEqual(songOf({ title: 'Rick Astley - Never Gonna Give You Up (Official Music Video)', author: 'Rick Astley', lengthSeconds: '213' }),
        { artist: 'Rick Astley', track: 'Never Gonna Give You Up', duration: 213 });
    assert.deepStrictEqual(songOf({ title: 'Dua Lipa – Levitating ft. DaBaby [Lyrics] | Pop Hits', author: 'Lyrics Hub', lengthSeconds: '203' }),
        { artist: 'Dua Lipa', track: 'Levitating', duration: 203 });
});

check('a title with no dash: the channel stands for the artist, VEVO left off', () => {
    assert.deepStrictEqual(songOf({ title: 'Anti-Hero (Official Lyric Video)', author: 'TaylorSwiftVEVO', lengthSeconds: '201' }),
        { artist: 'TaylorSwift', track: 'Anti-Hero', duration: 201 });
    assert.strictEqual(songOf(null), null);
    assert.strictEqual(songOf({}), null);
});

const LRC = '[ar: Someone]\n[00:12.50]First line\n[00:15.00][01:15.00]Chorus <00:15.40>here\n[00:20.1]\n[00:18.000]Third';

check('LRC: timed lines in order, a line sung twice kept twice, tags and word times left out', () => {
    const lines = parseLrc(LRC);
    assert.deepStrictEqual(lines.map((line) => line.at), [12.5, 15, 18, 20.1, 75]);
    assert.deepStrictEqual(lines.map((line) => line.text), ['First line', 'Chorus here', 'Third', '', 'Chorus here']);
    assert.deepStrictEqual(parseLrc(''), []);
    assert.deepStrictEqual(parseLrc('no times at all'), []);
});

check('the line sung at a moment', () => {
    const lines = parseLrc(LRC);
    assert.strictEqual(lineAt(lines, 3), -1);
    assert.strictEqual(lineAt(lines, 12.5), 0);
    assert.strictEqual(lineAt(lines, 16), 1);
    assert.strictEqual(lineAt(lines, 19), 2);
    assert.strictEqual(lineAt(lines, 300), 4);
    assert.strictEqual(lineAt([], 10), -1);
});

check('of LRCLIB’s answers: timed words, near the video’s length, the song named', () => {
    const song = { artist: 'A', track: 'Song', duration: 200 };
    const answers = [
        { trackName: 'Song', duration: 400, syncedLyrics: '[00:01.00]too long' },
        { trackName: 'Song', duration: 198, plainLyrics: 'plain only' },
        { trackName: 'Song', duration: 205, syncedLyrics: '[00:01.00]timed', plainLyrics: 'timed' },
        { trackName: 'Song', duration: 200, instrumental: true },
        { trackName: 'Other', duration: 200, syncedLyrics: '[00:01.00]other song' }
    ];
    assert.strictEqual(pickAnswer(answers, song).syncedLyrics, '[00:01.00]timed');
    assert.strictEqual(pickAnswer([], song), null);
    assert.strictEqual(pickAnswer(null, song), null);
    assert.strictEqual(pickAnswer([answers[0], answers[3]], song), null);
});

check('words as the screen wants them', () => {
    assert.deepStrictEqual(wordsOf({ syncedLyrics: '[00:01.00]a\n[00:02.00]b', plainLyrics: 'a\nb' }),
        { synced: [{ at: 1, text: 'a' }, { at: 2, text: 'b' }], text: 'a\nb' });
    assert.deepStrictEqual(wordsOf({ plainLyrics: 'only words' }), { synced: [], text: 'only words' });
    assert.strictEqual(wordsOf({}), null);
    assert.strictEqual(wordsOf(null), null);
});

// --- the overlay, in a page of the fewest parts it needs.

const made = [];
const node = (tag) => {
    const one = {
        tag, style: { cssText: '' }, childNodes: [], parentNode: null, textContent: '', className: '', offsetHeight: 0,
        appendChild(child) {
            if (child.parentNode) child.parentNode.removeChild(child);
            one.childNodes.push(child);
            child.parentNode = one;
            return child;
        },
        removeChild(child) {
            one.childNodes = one.childNodes.filter((c) => c !== child);
            child.parentNode = null;
            return child;
        },
        get firstChild() { return one.childNodes[0] || null; }
    };
    made.push(one);
    return one;
};

const page = { player: node('div'), video: { currentTime: 0, duration: 200, isConnected: true, addEventListener: () => undefined } };
global.window.location = { hash: '#/watch?v=abc' };
global.window.fetch = () => new Promise(() => { });
global.document = {
    createElement: node,
    querySelector: (selector) => (selector === 'video' ? page.video : /movie_player/.test(selector) ? page.player : null),
    addEventListener: () => undefined
};
global.MutationObserver = undefined;

const viewAs = await import('../../mods/viewAs/index.js');
const { interceptJson } = await import('../../framework/registries/json.js');
const { whenVideo } = await import('../../framework/registries/player.js');
interceptJson();
whenVideo('test', () => undefined);

const textsIn = (root) => [root.textContent].concat(root.childNodes.map(textsIn)).join(' ');

check('Audio and Lyrics lay a box over the picture inside the player; Video takes it away', () => {
    JSON.parse(JSON.stringify({ videoDetails: { videoId: 'abc', title: 'Artist - Song (Official Video)', author: 'Artist', lengthSeconds: '200' } }));
    viewAs.setViewAs('audio');
    assert.strictEqual(page.player.childNodes.length, 1, 'no box in the player');
    const box = page.player.childNodes[0];
    assert.ok(/Song/.test(textsIn(box)) && /Artist/.test(textsIn(box)), textsIn(box));

    viewAs.state.asking = '';
    viewAs.state.words = { synced: parseLrc('[00:01.00]one\n[00:05.00]two\n[00:09.00]three'), text: 'one\ntwo\nthree' };
    viewAs.state.cache.abc = viewAs.state.words;
    viewAs.setViewAs('lyrics');
    page.video.currentTime = 5.5;
    viewAs.draw();
    assert.ok(/two/.test(textsIn(box)) && /three/.test(textsIn(box)), textsIn(box));

    viewAs.setViewAs('video');
    assert.strictEqual(page.player.childNodes.length, 0, 'the box stayed');
});

check('a choice that is not one of the three changes nothing', () => {
    viewAs.setViewAs('nonsense');
    assert.strictEqual(viewAs.state.mode, 'video');
});

check('YouTube Music’s words, timed or plain', () => {
    const timed = { contents: { x: { timedLyricsData: [
        { lyricLine: 'hello', cueRange: { startTimeMilliseconds: '1500' } },
        { lyricLine: 'world', cueRange: { startTimeMilliseconds: '3000' } }] } } };
    assert.deepStrictEqual(viewAs.musicWordsOf(timed).synced, [{ at: 1.5, text: 'hello' }, { at: 3, text: 'world' }]);
    const plainWords = { contents: [{ musicDescriptionShelfRenderer: { description: { runs: [{ text: 'line one\nline two' }] } } }] };
    assert.deepStrictEqual(viewAs.musicWordsOf(plainWords), { synced: [], text: 'line one\nline two' });
    assert.strictEqual(viewAs.musicWordsOf({ contents: {} }), null);
});

// YouTube's TV app is sent no title or author in the player's videoDetails (#58): they come in the
// watch answer, and the words are asked for once they have.
const watchAnswer = (videoId, title, author) => ({
    currentVideoEndpoint: { watchEndpoint: { videoId } },
    contents: { singleColumnWatchNextResults: { results: { results: { contents: [{ itemSectionRenderer: { contents: [
        { videoMetadataRenderer: { title: { runs: [{ text: title }] }, owner: { videoOwnerRenderer: { title: { simpleText: author } } } } }
    ] } }] } } } }
});

check('the song\u2019s name, from the TV\u2019s watch answer', () => {
    assert.deepStrictEqual(viewAs.nameOf(watchAnswer('w1', 'The Weeknd - Blinding Lights (Official Video)', 'The Weeknd')),
        { videoId: 'w1', title: 'The Weeknd - Blinding Lights (Official Video)', author: 'The Weeknd' });
    assert.strictEqual(viewAs.nameOf({ currentVideoEndpoint: { watchEndpoint: { videoId: 'w1' } }, contents: {} }), null);
    assert.strictEqual(viewAs.nameOf({}), null);
});

check('player details with no title: "Looking", then the words asked for once the watch answer names the song', () => {
    const asked = [];
    global.window.fetch = (url) => { asked.push(String(url)); return new Promise(() => { }); };
    JSON.parse(JSON.stringify({ videoDetails: { videoId: 'tv1', lengthSeconds: '263', channelId: 'UC1' } }));
    viewAs.setViewAs('lyrics');
    const box = page.player.childNodes[0];
    assert.ok(/Looking/.test(textsIn(box)), textsIn(box));
    assert.strictEqual(asked.length, 0);

    JSON.parse(JSON.stringify(watchAnswer('tv1', 'The Weeknd - Blinding Lights (Official Video)', 'TheWeekndVEVO')));
    assert.strictEqual(viewAs.state.details.title, 'The Weeknd - Blinding Lights (Official Video)');
    assert.strictEqual(viewAs.state.asking, 'tv1');
    assert.ok(asked.some((url) => /lrclib\.net\/api\/search\?track_name=Blinding%20Lights&artist_name=The%20Weeknd/.test(url)), asked.join(' '));
    viewAs.setViewAs('video');
});

check('the watch answer before the player\u2019s: the name is kept for it', () => {
    global.window.fetch = () => new Promise(() => { });
    JSON.parse(JSON.stringify(watchAnswer('tv2', 'Rick Astley - Never Gonna Give You Up', 'Rick Astley')));
    JSON.parse(JSON.stringify({ videoDetails: { videoId: 'tv2', lengthSeconds: '213' } }));
    assert.strictEqual(viewAs.state.details.title, 'Rick Astley - Never Gonna Give You Up');
    assert.strictEqual(viewAs.state.details.author, 'Rick Astley');
});

finish();
