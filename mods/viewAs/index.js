import {
    buttonItem, configRead, onResponse, overlayPanelItemListRenderer, player, servicePath, showModal, showToast, video, warn,
    whenVideo
} from '../../framework/index.js';
import { lineAt, pickAnswer, songOf, wordsOf } from './lyrics.js';

// View as: the player's picture, the song's art alone (Audio), or the song's words sung along line by
// line (Lyrics), for anyone, not only YouTube Premium. The choice is a button in the player's row.
//
// What is drawn over the picture is a box of ours laid inside YouTube's player element, after the
// video, so it covers the picture and nothing else: the player's buttons, its progress bar, the title
// and the time are drawn outside that element and stay over it. The video plays on underneath.
//
// The words come from LRCLIB (lrclib.net, free and open, timed lines where it has them), asked for
// with the artist and song worked out from the video's title and channel; YouTube Music's own words
// are asked for when LRCLIB has none.

const MODES = ['video', 'audio', 'lyrics'];
const NAMES = { video: 'Video', audio: 'Audio only', lyrics: 'Lyrics' };
const LRCLIB = 'https://lrclib.net/api';
const WAIT = 12000;
// How long the song's name is waited for, from YouTube's watch answer, before "No words found".
const NAME_WAIT = 8000;

const state = {
    mode: 'video', details: null, videoId: '', words: null, asking: '', waiting: '', lastLine: -2,
    box: null, parts: null, cache: {}, cached: [], timer: 0, names: {}, named: []
};

const isMode = (mode) => MODES.indexOf(mode) !== -1;

// --- asking for the words

const within = (promise, ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
});

const getJson = (url, init) => within(window.fetch(url, init), WAIT)
    .then((response) => (response.ok ? response.json() : null));

const query = (fields) => Object.keys(fields)
    .filter((key) => fields[key])
    .map((key) => `${key}=${encodeURIComponent(fields[key])}`)
    .join('&');

// Straight from the TV, or, where the TV's browser cannot reach the site (an older TV that does not
// trust its certificate), through the app's own service, which asks for it and hands the answer back.
const viaService = (url) => getJson(servicePath('/__tube/fetch'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tube': '1' },
    body: JSON.stringify({ url, method: 'GET', headers: { Accept: 'application/json' } })
}).then((got) => {
    if (!got || got.status !== 200 || !got.body) return null;
    return JSON.parse(got.body);
});

// Any answer but a good one (refused, an error page, no answer in time) is asked for again through the service.
const lrclib = (path) => {
    const url = `${LRCLIB}${path}`;
    return getJson(url)
        .catch(() => null)
        .then((answer) => (Array.isArray(answer) || (answer && typeof answer === 'object') ? answer : viaService(url)));
};

const fromLrclib = (song) => lrclib(`/search?${query({ track_name: song.track, artist_name: song.artist })}`)
    .then((answers) => pickAnswer(answers, song))
    .then((found) => found || lrclib(`/search?${query({ q: `${song.artist} ${song.track}`.trim() })}`)
        .then((answers) => pickAnswer(answers, song)))
    .then(wordsOf);

// YouTube Music's own words: its "Lyrics" tab of the song, as the web app asks for it.
const MUSIC_CLIENT = { clientName: 'WEB_REMIX', clientVersion: '1.20251201.01.00' };

const askMusic = (endpoint, body) => getJson(`/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ context: { client: Object.assign({ hl: 'en', gl: 'US' }, MUSIC_CLIENT) } }, body))
});

const textOf = (value) => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (value.simpleText) return String(value.simpleText);
    if (Array.isArray(value.runs)) return value.runs.map((run) => run.text || '').join('');
    if (value.content) return String(value.content);
    return '';
};

const find = (node, test, depth) => {
    if (!node || typeof node !== 'object' || depth > 40) return null;
    if (test(node)) return node;
    return Object.keys(node).reduce((found, key) => found || find(node[key], test, depth + 1), null);
};

// Timed lines where YouTube Music has them, its words as one text otherwise.
const musicWordsOf = (answer) => {
    const timed = find(answer, (node) => Array.isArray(node.timedLyricsData), 0);
    if (timed) {
        const synced = timed.timedLyricsData
            .map((line) => ({
                at: Number(line.cueRange && line.cueRange.startTimeMilliseconds) / 1000,
                text: String(line.lyricLine || '').trim()
            }))
            .filter((line) => !isNaN(line.at));
        if (synced.length) return { synced, text: synced.map((line) => line.text).join('\n') };
    }

    const shelf = find(answer, (node) => !!node.musicDescriptionShelfRenderer, 0);
    const text = shelf ? textOf(shelf.musicDescriptionShelfRenderer.description).trim() : '';
    return text ? { synced: [], text } : null;
};

const fromMusic = (videoId) => askMusic('next', { videoId })
    .then((answer) => {
        const tab = find(answer, (node) => typeof node.browseId === 'string' && node.browseId.indexOf('MPLY') === 0, 0);
        return tab ? askMusic('browse', { browseId: tab.browseId }) : null;
    })
    .then((answer) => (answer ? musicWordsOf(answer) : null));

const remember = (videoId, words) => {
    state.cache[videoId] = words;
    state.cached.push(videoId);
    if (state.cached.length > 30) delete state.cache[state.cached.shift()];
};

const askWords = () => {
    const details = state.details;
    const videoId = state.videoId;
    if (!details || !videoId || state.asking === videoId) return;

    if (Object.prototype.hasOwnProperty.call(state.cache, videoId)) {
        state.words = state.cache[videoId];
        draw();
        return;
    }

    const song = songOf(details);
    if (!song || !song.track) {
        // YouTube's TV app is not sent the video's title in the player's answer: it comes in the watch
        // answer, which may come later. "Looking" until then, for a while.
        if (!state.names[videoId] && state.waiting !== videoId) {
            state.waiting = videoId;
            setTimeout(() => {
                if (state.waiting !== videoId) return;
                state.waiting = '';
                draw();
            }, NAME_WAIT);
        }
        draw();
        return;
    }
    if (state.waiting === videoId) state.waiting = '';

    state.asking = videoId;
    const done = (words) => {
        if (state.asking === videoId) state.asking = '';
        remember(videoId, words || null);
        if (state.videoId !== videoId) return;
        state.words = words || null;
        state.lastLine = -2;
        draw();
    };

    fromLrclib(song)
        .catch((error) => { warn('view as', `LRCLIB: ${error && error.message}`); return null; })
        .then((words) => words || fromMusic(videoId)
            .catch((error) => { warn('view as', `YouTube Music: ${error && error.message}`); return null; }))
        .then(done, () => done(null));
};

// --- drawing

const element = (tag, style, text) => {
    const node = document.createElement(tag);
    if (style) node.style.cssText = style;
    if (text) node.textContent = text;
    return node;
};

const BOX = 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:1;overflow:hidden;pointer-events:none;'
    + 'background:#0d0d12;background-image:linear-gradient(160deg,#25202e 0%,#0d0d12 55%,#050507 100%);'
    + 'color:#fff;font-family:inherit;';

const build = () => {
    const box = element('div', BOX);
    box.className = 'tube-view-as';

    const backdrop = element('div', 'position:absolute;left:0;top:0;width:100%;height:100%;opacity:0.22;'
        + 'background-size:cover;background-position:center;');
    const art = element('div', 'position:absolute;width:520px;height:520px;left:50%;top:44%;margin:-260px 0 0 -260px;'
        + 'background-size:cover;background-position:center;border-radius:18px;'
        + 'box-shadow:0 24px 60px rgba(0,0,0,0.6);');
    const heading = element('div', 'position:absolute;left:0;right:0;top:44%;margin-top:290px;text-align:center;padding:0 120px;');
    const title = element('div', 'font-size:46px;font-weight:700;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;');
    const artist = element('div', 'font-size:32px;line-height:1.4;opacity:0.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;');
    heading.appendChild(title);
    heading.appendChild(artist);

    const lyrics = element('div', 'position:absolute;left:0;right:0;top:0;bottom:0;text-align:center;padding:0 160px;');
    const note = element('div', 'position:absolute;left:0;right:0;top:50%;margin-top:-30px;font-size:40px;opacity:0.7;text-align:center;');

    box.appendChild(backdrop);
    box.appendChild(art);
    box.appendChild(heading);
    box.appendChild(lyrics);
    box.appendChild(note);

    state.box = box;
    state.parts = { backdrop, art, heading, title, artist, lyrics, note };
    return box;
};

const pictureOf = (details) => {
    const thumbnails = details && details.thumbnail && details.thumbnail.thumbnails;
    const best = Array.isArray(thumbnails) && thumbnails.length ? thumbnails[thumbnails.length - 1].url : '';
    if (best) return best;
    return state.videoId ? `https://i.ytimg.com/vi/${state.videoId}/hqdefault.jpg` : '';
};

const empty = (node) => Array.prototype.slice.call(node.childNodes).forEach((child) => node.removeChild(child));

const show = (node, shown) => {
    const wanted = shown ? '' : 'none';
    if (node.style.display !== wanted) node.style.display = wanted;
};

const LINE = 'font-size:44px;line-height:1.35;padding:10px 0;color:rgba(255,255,255,0.4);font-weight:600;';
const NOW = 'font-size:64px;line-height:1.3;padding:14px 0;color:#fff;font-weight:800;text-shadow:0 2px 12px rgba(0,0,0,0.5);';
const BEFORE = 2;
const AFTER = 4;

// The timed lines around the one being sung, that one large in the middle of the screen.
const drawSynced = (lines, time) => {
    const at = lineAt(lines, time + 0.3);
    if (at === state.lastLine) return;
    state.lastLine = at;

    const { lyrics } = state.parts;
    empty(lyrics);

    const column = element('div', 'position:absolute;left:160px;right:160px;top:50%;');
    const above = element('div', 'position:absolute;left:0;right:0;bottom:50px;');
    const below = element('div', 'position:absolute;left:0;right:0;top:50px;');
    const current = element('div', `position:absolute;left:0;right:0;top:-50px;${NOW}`,
        at === -1 ? '\u266a' : (lines[at].text || '\u266a'));

    const add = (into) => (line) => into.appendChild(element('div', LINE, line.text || '\u266a'));
    lines.slice(Math.max(0, at - BEFORE), Math.max(0, at)).forEach(add(above));
    lines.slice(at + 1, at + 1 + AFTER).forEach(add(below));

    column.appendChild(above);
    column.appendChild(current);
    column.appendChild(below);
    lyrics.appendChild(column);
};

// Words with no times: the whole text, moved up as the song plays.
const drawPlain = (text, time, length) => {
    const { lyrics } = state.parts;
    if (!lyrics.firstChild || lyrics.firstChild.__tubeText !== text) {
        empty(lyrics);
        const fresh = element('div', 'position:absolute;left:160px;right:160px;top:140px;font-size:40px;line-height:1.5;'
            + 'white-space:pre-line;color:rgba(255,255,255,0.85);font-weight:600;', text);
        fresh.__tubeText = text;
        lyrics.appendChild(fresh);
        state.lastLine = -2;
    }

    const column = lyrics.firstChild;

    const travel = Math.max(0, (column.offsetHeight || 0) - 700);
    const share = length > 0 ? Math.min(1, Math.max(0, time / length)) : 0;
    column.style.transform = `translateY(${-Math.round(travel * share)}px)`;
};

const clearLyrics = () => {
    empty(state.parts.lyrics);
    state.lastLine = -2;
};

function draw() {
    const holder = player();
    const v = video();

    if (state.mode === 'video' || !holder) {
        if (state.box && state.box.parentNode) state.box.parentNode.removeChild(state.box);
        return;
    }

    const box = state.box || build();
    if (box.parentNode !== holder) holder.appendChild(box);

    const parts = state.parts;
    const details = state.details || {};
    const song = songOf(details) || { artist: '', track: '' };
    const picture = pictureOf(details);
    const image = picture ? `url("${picture}")` : 'none';
    if (parts.art.__tubeImage !== image) {
        parts.art.__tubeImage = image;
        parts.art.style.backgroundImage = image;
        parts.backdrop.style.backgroundImage = image;
    }
    if (parts.title.textContent !== (song.track || details.title || '')) parts.title.textContent = song.track || details.title || '';
    if (parts.artist.textContent !== (song.artist || details.author || '')) parts.artist.textContent = song.artist || details.author || '';

    const lyricsWanted = state.mode === 'lyrics';
    const words = state.words;
    const looking = lyricsWanted && !words && (state.asking === state.videoId || state.waiting === state.videoId);
    const missing = lyricsWanted && !words && !looking;

    // Audio, or Lyrics with no words to show: the song's art and its name.
    show(parts.art, !lyricsWanted || !words);
    show(parts.heading, !lyricsWanted || !words);
    show(parts.lyrics, lyricsWanted && !!words);
    show(parts.note, looking || missing);

    if (looking || missing) {
        parts.note.style.top = '6%';
        parts.note.textContent = looking ? 'Looking for the words\u2026' : 'No words found for this song';
    }

    if (!lyricsWanted || !words) {
        if (state.parts.lyrics.firstChild) clearLyrics();
        return;
    }

    const time = v ? v.currentTime || 0 : 0;
    if (words.synced.length) drawSynced(words.synced, time);
    else drawPlain(words.text, time, (v && v.duration) || Number(details.lengthSeconds) || 0);
}

// --- the choice

const setViewAs = (mode) => {
    if (!isMode(mode)) return;

    state.mode = mode;
    state.lastLine = -2;
    if (mode === 'lyrics') askWords();
    draw();
    showToast('View as', NAMES[mode]);
};

const openViewAs = () => {
    const buttons = MODES.map((mode) => buttonItem({ title: NAMES[mode] }, null, [
        { signalAction: { signal: 'POPUP_BACK' } },
        { customAction: { action: 'SET_VIEW_AS', parameters: mode } }
    ]));

    showModal({ title: 'View as', subtitle: 'Lyrics come from LRCLIB, or YouTube Music when it has none' },
        overlayPanelItemListRenderer(buttons, MODES.indexOf(state.mode)), 'options-view-as');
};

// --- following the player

// The video's title and channel as YouTube's TV app is sent them: in the watch answer, not the
// player's (whose videoDetails carries no title or author for the TV).
const nameOf = (answer) => {
    const endpoint = answer && answer.currentVideoEndpoint && answer.currentVideoEndpoint.watchEndpoint;
    const videoId = endpoint && endpoint.videoId;
    if (!videoId) return null;

    const meta = find(answer.contents, (node) => !!(node.videoMetadataRenderer && node.videoMetadataRenderer.title), 0);
    const about = meta && meta.videoMetadataRenderer;
    const owner = about && about.owner && about.owner.videoOwnerRenderer;
    const title = about ? textOf(about.title).trim() : '';
    return title ? { videoId: String(videoId), title, author: owner ? textOf(owner.title).trim() : '' } : null;
};

// The player's details, with the title and channel filled in where the player's answer has none.
const named = (details) => {
    const name = state.names[details.videoId];
    if (!name || (details.title && details.author)) return details;
    return Object.assign({}, details, { title: details.title || name.title, author: details.author || name.author });
};

const keepName = (name) => {
    if (!state.names[name.videoId]) state.named.push(name.videoId);
    state.names[name.videoId] = name;
    if (state.named.length > 30) delete state.names[state.named.shift()];
};

onResponse('view as: name', ['currentVideoEndpoint'], (response) => {
    const name = nameOf(response);
    if (!name) return;
    keepName(name);
    if (name.videoId !== state.videoId || !state.details) return;

    state.details = named(state.details);
    if (state.mode === 'lyrics') askWords();
    if (state.mode !== 'video') draw();
});

onResponse('view as', ['videoDetails'], (response) => {
    const details = response && response.videoDetails;
    if (!details || !details.videoId) return;
    if (details.videoId === state.videoId && state.details) return;

    state.details = named(details);
    state.videoId = details.videoId;
    state.words = Object.prototype.hasOwnProperty.call(state.cache, details.videoId) ? state.cache[details.videoId] : null;
    state.lastLine = -2;
    if (state.mode === 'lyrics') askWords();
    if (state.mode !== 'video') draw();
});

const tick = () => {
    if (state.mode !== 'video') draw();
};

// Leaving the player puts the picture back for the next video.
const onPlace = () => {
    const hash = String(window.location.hash || '');
    if (state.mode !== 'video' && hash.indexOf('#/watch') !== 0) {
        state.mode = 'video';
        draw();
    }
};

const watchVideo = (v) => {
    if (!v || v.__tubeViewAsWatched) return;
    v.__tubeViewAsWatched = true;
    v.addEventListener('timeupdate', tick);
    v.addEventListener('seeked', () => { state.lastLine = -2; tick(); });
};

const start = () => {
    whenVideo('view as', watchVideo);
    window.addEventListener('hashchange', onPlace);
    // YouTube redraws its player and may drop the box of ours with it: it is put back.
    if (!state.timer) state.timer = setInterval(tick, 1000);
};

const enabled = () => configRead('enableViewAsButton') !== false;

export { openViewAs, setViewAs, start, state, draw, enabled, musicWordsOf, nameOf, MODES, NAMES };
