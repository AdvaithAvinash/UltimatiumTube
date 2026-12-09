// Handlers run in registration order, so reordering these imports reorders them.

import { boot, interceptJson, register } from '../framework/index.js';
import { start as startNetwork } from './network/originRewrite.js';
import { start as startKeepSignIn } from './network/keepSignIn.js';
import { start as startSettings } from './settings/nativeSettings.js';
import { start as startShell } from './shell/startup.js';
import { start as startPage } from './shell/startPage.js';
import { start as startVoiceCapability } from './shell/voiceCapability.js';
import { start as startScrollSpeed } from './scroller/speed.js';
import { start as startRapidPress } from './scroller/rapidPress.js';
import { start as startSmoothNavigation } from './scroller/smoothNavigation.js';
import { start as startSpeed } from './player/speed.js';
import { start as startZoom } from './player/zoom.js';
import { start as startRemoteKeys } from './remoteKeys/index.js';
import { start as startResume } from './resume/index.js';
import { startShortsFilter } from './shorts/index.js';
import { start as startAbRepeat } from './abRepeat/index.js';
import { start as startPhone } from './phone/index.js';
import { start as startTheme } from './theme/index.js';
import { start as startExitConfirm } from './exitConfirm/index.js';
import { start as startNotice } from './notice/index.js';
import { start as startUiMode } from './uiMode/index.js';
import { start as startSmartTube } from './smartTube/index.js';
import { start as startAdvertSkipper } from './adblock/skipper.js';
import { start as startViewAs } from './viewAs/index.js';

import './feed/index.js';
import './adblock/index.js';
import './dearrow/index.js';
import './thumbnails/index.js';
import './longPressMenu/index.js';
import './hideWatched/index.js';
import './shorts/index.js';
import './shorts/reel.js';
import './signinReminder/index.js';
import './endScreen/index.js';
import './paidPromotion/index.js';
import './youThere/index.js';
import './shell/guide.js';
import './channels/index.js';
import './channelFilter/index.js';
import './smartSearch/index.js';
import './contentIntel/index.js';
import './sponsorblock/index.js';
import './subtitles/index.js';
import './quality/index.js';
import './queue/queue.js';
import './player/index.js';
import './dislike/index.js';
import './comments/hearts.js';
import './queue/shelf.js';
import './shell/whosWatching.js';

import './dev/index.js';

register('origin rewrite', 'network', startNetwork);
register('keep sign-in', 'network', startKeepSignIn);
register('native settings', 'settings', startSettings);

register('ui shell', 'ui', startShell);
register('start page', 'ui', startPage);

register('scroll speed', 'ui', startScrollSpeed);
register('rapid press', 'ui', startRapidPress);
register('smooth navigation', 'ui', startSmoothNavigation);
register('playback speed', 'ui', startSpeed);
register('video fit', 'ui', startZoom);
register('remote buttons', 'ui', startRemoteKeys);
register('smart resume', 'ui', startResume);
register('shorts filter', 'ui', startShortsFilter);
register('a-b repeat', 'ui', startAbRepeat);
register('voice capability', 'ui', startVoiceCapability);
register('phone settings', 'ui', startPhone);
register('theme', 'ui', startTheme);
register('exit confirm', 'ui', startExitConfirm);
register('startup notice', 'ui', startNotice);
register('interface mode', 'ui', startUiMode);
register('smarttube ui', 'ui', startSmartTube);
register('advert skipper', 'ui', startAdvertSkipper);
register('view as', 'ui', startViewAs);

// Taking over JSON.parse seals registration.
register('json', 'intercept', interceptJson);

// Must stay synchronous: the start page writes what kabuki's own script reads as it starts, which works only because ours is parser-inserted.
boot();

// Read by the app's loader: a script that got this far started, so an update that never does is dropped.
window.__tubeStarted = true;
