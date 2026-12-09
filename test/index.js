// json-routing takes over the process's JSON.parse, so it cannot share a process with the rest.

import { execFileSync } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const HERE = dirname(fileURLToPath(import.meta.url));

const SUITES = [
    'framework/feed.js', 'mods/feed.js', 'framework/core.js', 'framework/json-routing.js',
    'mods/settings.js', 'mods/adblock.js', 'mods/feed-mods.js', 'mods/player-mods.js',
    'mods/dearrow.js', 'mods/dislike/count.js', 'mods/dislike/puzzle.js', 'mods/dislike/vote.js',
    'mods/dislike/sync.js', 'mods/playerButtons.js', 'mods/startPage.js', 'mods/scroller.js',
    'mods/voiceCapability.js',
    'mods/subtitles.js', 'mods/sponsorblock/index.js', 'mods/sponsorblock/autoSkip.js',
    'mods/quality.js', 'framework/wait-for.js', 'dom-shims.js', 'mods/network/originRewrite.js',
    'mods/network/pageOrigin.js', 'mods/network/keepSignIn.js', 'framework/journal.js', 'mods/channels.js', 'mods/ultimate.js', 'mods/exit.js',
    'mods/zoom.js', 'mods/uiMode.js', 'mods/smartTube.js', 'mods/shortsReel.js', 'mods/smartSearch2.js', 'mods/adSkipper.js', 'mods/playbackLook.js', 'mods/viewAs.js', 'mods/hearts.js', 'framework/response-json.js', 'mods/extras.js', 'mods/notice.js', 'mods/stremio.js', 'stremio-core.js', 'grayjay.js', 'engines.js'
];

const failed = SUITES.filter((suite) => {
    try {
        execFileSync(process.execPath, [join(HERE, suite)], { stdio: 'inherit' });
        return false;
    } catch (e) {
        return true;
    }
});

process.exit(failed.length ? 1 : 0);
