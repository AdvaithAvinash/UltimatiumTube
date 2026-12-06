import assert from 'assert';

global.window = { localStorage: { 'tube.settings': '{}' }, addEventListener: () => undefined };
global.window.JSON = JSON;

const { configRead, configWrite } = await import('../../framework/runtime/config.js');
const { interceptJson } = await import('../../framework/registries/json.js');
await import('../../mods/player/playerButtons.js');

interceptJson();

const results = [];

const check = (name, run) => {
    try {
        run();
        results.push(true);
        console.log(`PASS  ${name}`);
    } catch (failure) {
        results.push(false);
        console.log(`FAIL  ${name}\n      ${String(failure.message).split('\n').slice(0, 6).join('\n      ')}`);
    }
};

const withConfig = (settings, run) => {
    const before = Object.keys(settings).map((key) => [key, configRead(key)]);
    Object.keys(settings).forEach((key) => configWrite(key, settings[key]));
    try {
        run();
    } finally {
        before.forEach((entry) => configWrite(entry[0], entry[1]));
    }
};

const button = (name) => ({ type: `TRANSPORT_CONTROLS_BUTTON_TYPE_${name}`, button: { buttonRenderer: {} } });

const response = () => JSON.parse(JSON.stringify({
    transportControls: {
        transportControlsRenderer: {
            skipPreviousButton: { buttonRenderer: { text: 'theirs' } },
            skipNextButton: { buttonRenderer: { text: 'theirs' } },
            engagementActions: [
                button('LIKE_BUTTON'), button('COMMENTS'), button('ADD_TO_PLAYLIST'),
                button('SUPER_THANKS'), button('SHOPPING'), button('YOUCHAT_BUTTON')
            ],
            settingActions: [
                button('CAPTIONS'), button('PLAYBACK_SETTINGS'), button('QUALITY'), button('SPEED_BUTTON')
            ]
        }
    }
}));

const typesIn = (controls, group) => (controls[group] || [])
    .map((a) => a.type.replace('TRANSPORT_CONTROLS_BUTTON_TYPE_', ''));

const dressed = () => response().transportControls.transportControlsRenderer;

check('the mini player goes in before playback settings', () => {
    withConfig({ enableMPButton: true }, () => {
        const types = typesIn(dressed(), 'settingActions');
        assert.deepStrictEqual(types, ['CAPTIONS', 'PIP', 'PIP', 'PIP', 'PLAYBACK_SETTINGS', 'QUALITY', 'SPEED_BUTTON']);
    });
});

const texts = (controls) => controls.settingActions
    .map((a) => a.button.buttonRenderer.text && a.button.buttonRenderer.text.runs[0].text)
    .filter(Boolean);

check('and is left out when it is not wanted', () => {
    withConfig({ enableMPButton: false }, () => {
        assert.strictEqual(texts(dressed()).indexOf('Mini Player'), -1);
    });
});

check('the mini player and the video fit button are never added twice', () => {
    withConfig({ enableMPButton: true }, () => {
        const once = { transportControls: { transportControlsRenderer: dressed() } };
        const twice = JSON.parse(JSON.stringify(once)).transportControls.transportControlsRenderer;
        assert.strictEqual(texts(twice).filter((t) => t === 'Mini Player').length, 1);
        assert.strictEqual(texts(twice).filter((t) => t === 'Video fit').length, 1);
    });
});

check('View as sits in the row, before playback settings, and opens its choice (#46)', () => {
    withConfig({ enableViewAsButton: true }, () => {
        const controls = dressed();
        const at = texts(controls).indexOf('View as');
        assert.ok(at !== -1, 'no View as button');
        const entry = controls.settingActions.filter((a) => a.button.buttonRenderer.text
            && a.button.buttonRenderer.text.runs[0].text === 'View as')[0];
        assert.strictEqual(entry.button.buttonRenderer.command.customAction.action, 'OPEN_VIEW_AS');
        const types = typesIn(controls, 'settingActions');
        assert.ok(controls.settingActions.indexOf(entry) < types.indexOf('PLAYBACK_SETTINGS'));
        const twice = JSON.parse(JSON.stringify({ transportControls: { transportControlsRenderer: controls } }))
            .transportControls.transportControlsRenderer;
        assert.strictEqual(texts(twice).filter((t) => t === 'View as').length, 1);
    });
});

check('and is left out when it is turned off', () => {
    withConfig({ enableViewAsButton: false }, () => {
        assert.strictEqual(texts(dressed()).indexOf('View as'), -1);
    });
});

check('no speed button is added', () => {
    withConfig({ enableMPButton: true }, () => {
        const types = typesIn(dressed(), 'settingActions');
        assert.strictEqual(types.filter((t) => t.indexOf('SPEED') !== -1).length, 1,
            'a second speed control was added beside the one the container sends');
    });
});

check('the buttons a viewer turned off are taken out', () => {
    withConfig({ enableSuperThanksButton: false, hideShoppingAction: true, enableAIAskButton: false }, () => {
        assert.deepStrictEqual(typesIn(dressed(), 'engagementActions'),
            ['LIKE_BUTTON', 'COMMENTS', 'ADD_TO_PLAYLIST']);
    });
});

check('and left alone when they are wanted', () => {
    withConfig({ enableSuperThanksButton: true, hideShoppingAction: false, enableAIAskButton: true }, () => {
        assert.deepStrictEqual(typesIn(dressed(), 'engagementActions'),
            ['LIKE_BUTTON', 'COMMENTS', 'ADD_TO_PLAYLIST', 'SUPER_THANKS', 'SHOPPING', 'YOUCHAT_BUTTON']);
    });
});

check('previous and next become queue controls', () => {
    withConfig({ enablePreviousNextButtons: true }, () => {
        const controls = dressed();
        assert.strictEqual(controls.skipPreviousButton.buttonRenderer.command.signalAction.signal, 'PLAYER_PLAY_PREVIOUS');
        assert.strictEqual(controls.skipNextButton.buttonRenderer.command.signalAction.signal, 'PLAYER_PLAY_NEXT');
    });
});

check('and are left as YouTube sent them otherwise', () => {
    withConfig({ enablePreviousNextButtons: false }, () => {
        assert.strictEqual(dressed().skipPreviousButton.buttonRenderer.text, 'theirs');
    });
});

check('a response with no transport controls is untouched', () => {
    const out = JSON.parse(JSON.stringify({ transportControls: { somethingElse: 1 } }));
    assert.deepStrictEqual(out, { transportControls: { somethingElse: 1 } });
});

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
