import { setAction, setOptions } from '../dom.mjs';
import { feedNames, feedSettingsChanged, sameSettings, setFeedMode } from '../settings.mjs';

export const modes = { default: 'Default', custom: 'Custom', disabled: 'Disabled' };
export const feedLabels = {
    home: 'Home',
    social: 'Anime & manga Social',
    profile: 'User profiles',
    guestHome: 'Signed-out home',
};

const feedList = new Intl.ListFormat('en');

function listFeeds(names) {
    return feedList.format(names.map(key => feedLabels[key]));
}

function feedsUsingDefaults(settings) {
    return listFeeds(feedNames.filter(key => settings.feeds[key].mode === 'default'));
}

export function feedSummary(saved, draft, page) {
    if (page === 'defaults') {
        const feeds = feedsUsingDefaults(draft);

        return feeds ? `Feeds using defaults · ${feeds}` : 'No feeds use these defaults.';
    }

    const names = feedNames.filter(key => !saved
        ? draft.feeds[key].mode !== 'disabled' || draft.feeds[key].custom
        : !sameSettings(saved.feeds[key], draft.feeds[key]) || feedSettingsChanged(saved, draft, key));

    if (names.length) {
        return `Affected feeds · ${listFeeds(names)}`;
    }

    if (!saved) {
        return 'All feeds will be disabled.';
    }

    return sameSettings(saved, draft) ? '' : 'No active feed will change.';
}

function feedControls({ view }, draft, key, { change, copyDefaults }) {
    const { control, copy } = view('feed-controls');
    const feed = draft.feeds[key];
    const label = feedLabels[key];

    setOptions(control, label, feed.mode, modes, (mode) => {
        setFeedMode(draft, key, mode);
        change(key);
    });

    control.dataset.feed = key;

    if (feed.mode !== 'custom') {
        return { control };
    }

    setAction(
        copy,
        `Copy defaults to ${label}`,
        () => copyDefaults(key),
        `Replace the custom rules and phrases for ${label} with a copy of the defaults.`,
    );

    return { control, copy };
}

export function feedScope(ui, draft, key, actions) {
    const { control, copy } = feedControls(ui, draft, key, actions);
    const feed = draft.feeds[key];
    const { root, description, shared, scope, edit } = ui.view('feed-scope');

    root.prepend(control);

    if (copy) {
        description.textContent = `Only changes ${feedLabels[key]}.`;
        shared.replaceWith(copy);
    } else {
        const custom = feed.custom ? 'Choose Custom to use your previous rules for this feed.' : 'Choose Custom for your own copy of the defaults.';

        if (feed.mode === 'disabled') {
            root.classList.add('aff-disabled');
            description.textContent = 'Filtering and automatic loading are off. ' + custom;
            shared.remove();
        } else {
            description.textContent = custom;
            scope.textContent = `Changes apply to ${feedsUsingDefaults(draft)}.`;
            edit.onclick = actions.editDefaults;
        }
    }

    return root;
}

export function preferencesForm(ui, draft, actions, refresh) {
    const { fragment, feeds, target } = ui.view('preferences');

    for (const [key, label] of Object.entries(feedLabels)) {
        const { control, copy } = feedControls(ui, draft, key, actions);
        const { root, name, tools, edit } = ui.view('feed-row');

        name.textContent = label;
        tools.before(control);

        if (copy) {
            setAction(edit, `Edit ${label} filters`, () => actions.edit(key));
            tools.append(copy);
        } else {
            tools.remove();
        }

        feeds.append(root);
    }

    target.value = Number.isNaN(draft.targetLoadCount) ? '' : draft.targetLoadCount;

    target.oninput = () => {
        draft.targetLoadCount = target.valueAsNumber;
        refresh();
    };

    return fragment;
}
