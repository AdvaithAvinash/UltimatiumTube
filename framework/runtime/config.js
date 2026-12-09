import { DEV_TOOLS } from './flags.js';

const CONFIG_KEY = 'tube.settings';

// Out of the box the TV looks and behaves like the stock YouTube app; only ads and sponsor
// segments go. Everything else is opt-in under Settings > UltimatiumTube.
const defaultConfig = {
  // The interface mode: 'ultimatiumtube', 'smarttube' (SmartTube's look and habits) or 'stock' (YouTube
  // as it comes); and your own setup of what a mode changes, kept while another mode is on.
  uiMode: 'ultimatiumtube',
  uiModeSaved: {},
  // Whether the interface was chosen at the start (Stock YouTube or SmartTube); until then it is asked.
  uiChosen: false,

  enableAdBlock: true,

  enableSponsorBlock: true,
  enableSponsorBlockToasts: false,
  enableSponsorBlockSponsor: true,
  enableSponsorBlockIntro: true,
  enableSponsorBlockOutro: true,
  enableSponsorBlockInteraction: true,
  enableSponsorBlockSelfPromo: true,
  enableSponsorBlockPreview: true,
  enableSponsorBlockMusicOfftopic: true,
  enableSponsorBlockExclusiveAccess: false,
  enableSponsorBlockFiller: false,
  enableSponsorBlockHighlight: true,
  sponsorBlockManualSkips: ['intro', 'outro', 'filler'],
  // Seconds; a segment shorter than this is left alone.
  sponsorBlockMinDuration: 0,
  // Playback intelligence: intros, outros and recaps found from a video's own chapters when SponsorBlock
  // has none, and whether those (and SponsorBlock's) are skipped on their own instead of offered.
  enableChapterSkips: true,
  autoSkipIntros: false,
  // Categories that go quiet for the length of the segment instead of being jumped over.
  sponsorBlockMuteSegments: [],
  // Channel names SponsorBlock stays out of, so a creator's own sponsor reads still play.
  sponsorBlockExemptChannels: [],
  sponsorBlockSkipCount: 0,
  sponsorBlockSavedSeconds: 0,
  // Ultimate statistics: adverts taken out, and videos asked for without adverts.
  adsBlockedCount: 0,
  adRequestsBlocked: 0,

  enableDeArrow: false,
  enableDeArrowThumbnails: false,

  enableReturnDislike: true,

  preferredVideoQuality: 'highest',
  videoPreferredCodec: 'any',
  enableDevBridge: DEV_TOOLS,
  videoSpeed: 1,
  // The speed every video starts at, up to 20x; a remembered or per-channel speed wins over it.
  defaultPlaybackSpeed: 1,
  rememberPlaybackSpeed: false,
  rememberChannelSpeed: false,
  // Channel name -> the speed it was last watched at.
  channelSpeeds: {},
  speedSettingsIncrement: 0.25,
  // Quality lock for each channel: channel name (lower case) -> a quality like '1080' or 'highest'.
  channelQualities: {},
  // Smart resume: start a video where it was left (kept on the TV, not in these settings).
  enableSmartResume: true,
  // Moments of videos kept to go back to: {videoId, title, channel, t, at}.
  videoBookmarks: [],
  // The coloured remote buttons: an action for a press and for a long press (see mods/remoteKeys).
  keyRed: 'none', keyRedHold: 'none',
  keyGreen: 'bookmark', keyGreenHold: 'bookmarks',
  keyYellow: 'fit', keyYellowHold: 'fitMenu',
  keyBlue: 'speed', keyBlueHold: 'quality',
  // How a video is fitted to the screen: original, fill (zoom to fill) or stretch.
  videoFit: 'original',

  // Channel names and words dropped from every shelf; managed from the phone page.
  blockedChannels: [],
  blockedKeywords: [],
  // Smart Shorts filter: Shorts longer or shorter than these (seconds; 0 is off) are passed over, and
  // so are Shorts from the hidden channels or with the hidden words when the switch is on.
  shortsMaxSeconds: 0,
  shortsMinSeconds: 0,
  shortsUseHiddenLists: true,
  // Smart search: a question typed as a sentence is turned into search words.
  enableSmartSearch: true,
  // Channel collections: name -> channel names; and the channel ids seen, to open a channel by.
  channelCollections: { Favourites: [] },
  channelIds: {},
  // The last channels played, newest first, so the settings can offer them as a pick list.
  recentChannels: [],

  // The version of the notice shown once at the start.
  noticeSeen: '',
  // The welcome message at the start: hidden for good by "Don't show again".
  welcomeHidden: false,
  // The playback profile last chosen (Cinema, Learning, Music, Sports, Standard) and the user profile.
  playbackProfile: 'Standard',
  userProfile: 'Main',
  // Seek steps of the remote buttons, in seconds.
  seekBackSeconds: 10,
  seekForwardSeconds: 30,
  // Content intelligence: duplicates and reposts shown once, clickbait hidden, rules of your own.
  hideDuplicates: false,
  hideClickbait: false,
  contentRules: '',
  // Shorts control center: words that hide a Short, and Shorts only from channels in your collections.
  shortsBlockedWords: '',
  shortsOnlyCollections: false,
  // The Stremio page: movies and series from Stremio addons. The addons are listed one to a line.
  enableStremio: true,
  stremioAddons: '',
  // Grayjay plugins, by the address of their configuration, one to a line.
  grayjayPlugins: '',
  // Smart playlists of the Control Center: "Name: word, word" a line, over the feeds of your collections.
  smartPlaylists: '',
  // The id AniUltimatium's own Samsung app installs under, for the Control Center to start it.
  aniUltimatiumAppId: 'oXabc12345.EnglishAnime',

  // Customization: the look of YouTube's own screens. The defaults change nothing.
  themeWallpaperOn: false,
  themeWallpaper: 'flames',
  themeWallpaperUrl: '',
  // Percent. A picture behind white text needs some of this to stay readable.
  themeDim: 40,
  // Off, 'open' (a new picture each time the app opens), or every '15' or '60' minutes.
  themeShuffle: 'off',
  themeBackground: 'default',
  themeAccent: 'blue',
  themeFont: 'default',

  // Ultimate Dev Options.
  enablePhoneSync: true,
  phoneSyncSeconds: 4,
  // An address (https://...) that answers like sponsor.ajay.app; empty uses the official one.
  sponsorBlockServer: '',
  // Rules added to the page last, so they win. Typed on the phone page.
  customCss: '',

  // Back at the start of the app asks before leaving.
  confirmExit: true,

  enableShorts: true,
  disabledSidebarContents: [],

  enableHqThumbnails: true,

  hideShoppingAction: false,
  enableHideEndScreenCards: false,
  clearPlayerTitle: true,
  enablePaidPromotionOverlay: true,
  enableUpNextCard: true,
  enableYouThereRenderer: true,
  enableSigninReminder: true,
  enableWhoIsWatchingMenu: true,
  permanentlyEnableWhoIsWatchingMenu: false,
  enableWhosWatchingMenuOnAppExit: false,

  enableHideWatchedVideos: false,
  hideWatchedVideosThreshold: 80,
  hideWatchedVideosPages: [],

  enablePreviousNextButtons: false,
  enableMPButton: true,
  enableViewAsButton: true,
  showHeartedComments: true,
  enableSuperThanksButton: true,
  enableAIAskButton: true,

  enableShowUserLanguage: true,
  enableShowOtherLanguages: false,

  // The browseId the app opens on, empty for YouTube's own choice.
  startupPage: '',

  // A rung such as '2', empty for YouTube's own pacing.
  scrollSpeed: '',
  enableRapidPress: true,
  // In the TV's own web engine: YouTube's full animations, as its own TV app has (lists glide, Shorts have
  // their own player). Read when the app opens.
  fullAnimation: true,
  // Self-updating: a newer UltimatiumTube script is fetched from GitHub and used from the next start.
  autoUpdate: true,
  enableSmoothNavigation: false,
};

function readStoredSettings() {
  try {
    const parsed = JSON.parse(window.localStorage[CONFIG_KEY]);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    console.warn('Stored settings were unreadable; starting from defaults.', e);
    return {};
  }
}

const localConfig = Object.assign({}, defaultConfig, readStoredSettings());

export function configRead(key) {
  return localConfig[key] !== undefined ? localConfig[key] : defaultConfig[key];
}

export function configWrite(key, value) {
  localConfig[key] = value;

  const changed = {};
  Object.keys(defaultConfig).forEach((name) => {
    if (localConfig[name] !== defaultConfig[name]) changed[name] = localConfig[name];
  });

  try {
    window.localStorage[CONFIG_KEY] = JSON.stringify(changed);
  } catch (e) {
    console.warn('Could not persist settings.', e);
  }

  configChangeEmitter.dispatchEvent(new CustomEvent('configChange', { detail: { key, value } }));
}

export function configHas(key) {
  return Object.prototype.hasOwnProperty.call(defaultConfig, key);
}

// A value is accepted only in the shape its default has, so the phone page cannot store nonsense.
export function configAccepts(key, value) {
  if (!configHas(key)) return false;

  const shape = defaultConfig[key];
  if (Array.isArray(shape)) return Array.isArray(value);
  if (shape !== null && typeof shape === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);

  return typeof value === typeof shape;
}

export function configDefaults() {
  return Object.assign({}, defaultConfig);
}

export function configSnapshot() {
  const all = {};
  Object.keys(defaultConfig).forEach((key) => {
    all[key] = configRead(key);
  });

  return all;
}

export const configChangeEmitter = {
  listeners: {},
  addEventListener(type, callback) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(callback);
  },
  removeEventListener(type, callback) {
    if (!this.listeners[type]) return;
    this.listeners[type] = this.listeners[type].filter(cb => cb !== callback);
  },
  dispatchEvent(event) {
    const type = event.type;
    if (!this.listeners[type]) return;
    this.listeners[type].forEach(cb => {
      try {
        cb.call(this, event);
      } catch (_) { }
    });
  }
};
