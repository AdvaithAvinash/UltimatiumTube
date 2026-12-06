// While a video plays, YouTube's screen is as YouTube's own app draws it: no old style overrides over
// it, and no wallpaper or background colour of ours behind or around it, for the watch screen, the
// Shorts player and a video playing full screen over the home alike.

import assert from 'assert';
import { readFileSync } from 'fs';
import { check, finish } from '../harness.js';

const page = { hash: '#/', shorts: false, video: null };
global.window = { location: { get hash() { return page.hash; } }, innerWidth: 1920, innerHeight: 1080, addEventListener: () => undefined, localStorage: {} };
global.document = {
    querySelector: (selector) => (selector === 'ytlr-shorts-page' ? (page.shorts ? {} : null) : selector === 'video' ? page.video : null),
    addEventListener: () => undefined
};

const { watching, themeCss } = await import('../../mods/theme/index.js');
const video = (playing, width) => ({ paused: !playing, getBoundingClientRect: () => ({ width, height: width * 9 / 16 }) });

check('on the home, with nothing playing, the wallpaper may show', () => assert.strictEqual(watching(), false));
check('the watch screen: it steps aside', () => { page.hash = '#/watch?v=abc'; assert.ok(watching()); page.hash = '#/'; });
check('the Shorts player, which keeps the home’s address: it steps aside', () => { page.shorts = true; assert.ok(watching()); page.shorts = false; });
check('a video playing full screen over the home: it steps aside', () => { page.video = video(true, 1920); assert.ok(watching()); });
check('a small preview on the home, or a paused video: it stays', () => {
    page.video = video(true, 480);
    assert.ok(!watching());
    page.video = video(false, 1920);
    assert.ok(!watching());
    page.video = null;
});

check('no style of ours overrides YouTube’s watch screen (its shade, its progress bar, its Shorts tiles)', () => {
    const css = readFileSync(new URL('../../mods/shell/ui.css', import.meta.url), 'utf8');
    ['WatchDefault', 'idomkey="shadow"', 'ProgressBar', 'TileHeaderRendererShorts'].forEach((name) => assert.ok(css.indexOf(name) === -1, name));
});

const reading = (values) => (key) => values[key];
check('the title, the line under it and the time stand on the picture, with no black box behind them (#49)', () => {
    const css = themeCss(reading({ clearPlayerTitle: true, uiMode: 'ultimatiumtube' }));
    assert.ok(/ytlr-video-title-tray, ytlr-video-title-tray \*, ytlr-time-counter, ytlr-time-counter \* \{ background-color: transparent !important;/.test(css));
    assert.ok(/text-shadow/.test(css.split('ytlr-video-title-tray, ytlr-time-counter ')[1] || ''));
    assert.ok(!/ytlr-button|yt-button-container|ytlr-player-actions/.test(css), 'the buttons keep their background');
    assert.ok(/ytlr-video-title-tray/.test(themeCss(reading({ uiMode: 'smarttube' }))), 'on unless switched off');
});
check('switched off, or in YT Dummy (YouTube untouched), YouTube’s own boxes stay', () => {
    assert.ok(!/ytlr-video-title-tray/.test(themeCss(reading({ clearPlayerTitle: false, uiMode: 'ultimatiumtube' }))));
    assert.ok(!/ytlr-video-title-tray/.test(themeCss(reading({ clearPlayerTitle: true, uiMode: 'stock' }))));
});

finish();
