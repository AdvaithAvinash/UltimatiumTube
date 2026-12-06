import { ButtonRenderer, configRead, onResponse } from '../../framework/index.js';
import { isStock } from '../uiMode/index.js';

const type = (entry) => String((entry && entry.type) || '');

const is = (name) => (entry) => type(entry) === `TRANSPORT_CONTROLS_BUTTON_TYPE_${name}`;

const without = (actions, name) => actions.filter((entry) => !is(name)(entry));

// This build ships no PIP button in settingActions, so this one adds rather than removes.
const miniPlayer = () => ({
    type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_PIP',
    button: {
        buttonRenderer: ButtonRenderer(false, 'Mini Player', 'CLEAR_COOKIES', {
            customAction: { action: 'ENTER_MP' }
        })
    }
});

const withMiniPlayer = (actions) => {
    if (actions.some(is('PIP'))) return actions;

    const at = actions.findIndex(is('PLAYBACK_SETTINGS'));
    if (at === -1) return actions.concat([miniPlayer()]);

    return actions.slice(0, at).concat([miniPlayer()], actions.slice(at));
};

const dressEngagement = (actions) => [
    !configRead('enableSuperThanksButton') ? 'SUPER_THANKS' : null,
    configRead('hideShoppingAction') ? 'SHOPPING' : null,
    !configRead('enableAIAskButton') ? 'YOUCHAT_BUTTON' : null
].filter(Boolean).reduce(without, actions);

const hasAction = (actions, action) => actions.some((entry) => entry && entry.button && entry.button.buttonRenderer
    && entry.button.buttonRenderer.command && entry.button.buttonRenderer.command.customAction
    && entry.button.buttonRenderer.command.customAction.action === action);

// The video fit button sits beside the playback settings, so the fit can be changed while watching.
const fitButton = () => ({
    type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_PIP',
    button: {
        buttonRenderer: ButtonRenderer(false, 'Video fit', 'SETTINGS', {
            customAction: { action: 'OPEN_VIDEO_FIT' }
        })
    }
});

const withFitButton = (actions) => {
    if (hasAction(actions, 'OPEN_VIDEO_FIT')) return actions;

    const at = actions.findIndex(is('PLAYBACK_SETTINGS'));
    if (at === -1) return actions.concat([fitButton()]);

    return actions.slice(0, at).concat([fitButton()], actions.slice(at));
};

// View as: the picture, the song's art alone, or its words sung along (Lyrics), as YouTube Premium's
// own button offers, for anyone. YouTube's icon set for the TV has no eye, so the music note stands.
const viewAsButton = () => ({
    type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_PIP',
    button: {
        buttonRenderer: ButtonRenderer(false, 'View as', 'AUDIOTRACK', {
            customAction: { action: 'OPEN_VIEW_AS' }
        })
    }
});

const withViewAsButton = (actions) => {
    if (hasAction(actions, 'OPEN_VIEW_AS')) return actions;

    const at = actions.findIndex(is('PLAYBACK_SETTINGS'));
    if (at === -1) return actions.concat([viewAsButton()]);

    return actions.slice(0, at).concat([viewAsButton()], actions.slice(at));
};

// YouTube as it comes has no buttons of ours.
const dressSettings = (actions) => {
    const dressed = configRead('enableMPButton') ? withMiniPlayer(actions) : actions;
    if (isStock()) return dressed;

    const fitted = withFitButton(dressed);
    return configRead('enableViewAsButton') !== false ? withViewAsButton(fitted) : fitted;
};

// Replaced, not dressed: YouTube's pair are chapter controls, ours step through the queue.
const skipButton = (title, icon, signal) => ({
    buttonRenderer: ButtonRenderer(false, title, icon, { signalAction: { signal } })
});

onResponse('player buttons', ['transportControls'], (response) => {
    const controls = response.transportControls && response.transportControls.transportControlsRenderer;
    if (!controls) return;

    if (Array.isArray(controls.engagementActions)) {
        controls.engagementActions = dressEngagement(controls.engagementActions);
    }

    if (Array.isArray(controls.settingActions)) {
        controls.settingActions = dressSettings(controls.settingActions);
    }

    if (!configRead('enablePreviousNextButtons')) return;

    if (controls.skipPreviousButton) {
        controls.skipPreviousButton = skipButton('Previous', 'SKIP_PREVIOUS', 'PLAYER_PLAY_PREVIOUS');
    }

    if (controls.skipNextButton) {
        controls.skipNextButton = skipButton('Next', 'SKIP_NEXT', 'PLAYER_PLAY_NEXT');
    }
});
