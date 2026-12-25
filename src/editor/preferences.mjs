import { feedNames, feedSettingsChanged, sameSettings, setFeedMode } from '../settings.mjs';
import { elements, feedLabels, modes } from './controls.mjs';

function listFeeds(names) {
    return new Intl.ListFormat('en').format(names.map(key => feedLabels[key]));
}

export function defaultsScope(settings) {
    const names = feedNames.filter(key => settings.feeds[key].mode === 'default');

    return names.length ? `Changes apply to ${listFeeds(names)}.` : 'No feeds use these rules. Choose Default in Preferences to use them on a feed.';
}

export function changesText(saved, draft) {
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

function feedControls(document, draft, key, { change, copyDefaults }) {
    const { button, select } = elements(document);
    const feed = draft.feeds[key];
    const label = feedLabels[key];

    const control = select(label, feed.mode, modes, (mode) => {
        setFeedMode(draft, key, mode);
        change(key);
    });

    control.className = 'aff-feed-mode';
    control.dataset.feed = key;

    if (feed.mode !== 'custom') {
        return { control };
    }

    const copy = button('Copy defaults', () => copyDefaults(key), 'aff-link aff-copy-defaults', `Copy defaults to ${label}`);

    copy.title = `Replace the custom rules and phrases for ${label} with a copy of the defaults.`;

    return { control, copy };
}

export function feedScope(document, draft, key, actions) {
    const { element, button } = elements(document);
    const { control, copy } = feedControls(document, draft, key, actions);
    const feed = draft.feeds[key];
    const scope = element('div', 'aff-scope', control);

    if (feed.mode === 'custom') {
        scope.append(element('span', '', `Only changes ${feedLabels[key]}.`), copy);
    } else {
        const custom = feed.custom ? 'Choose Custom to use your previous rules for this feed.' : 'Choose Custom for your own copy of the defaults.';

        if (feed.mode === 'disabled') {
            scope.classList.add('aff-disabled');
            scope.append(element('span', '', 'Filtering and automatic loading are off. ' + custom));
        } else {
            const title = element('h3', '', 'Shared defaults');
            const shared = element('div', '', defaultsScope(draft));
            const edit = button('Edit defaults', actions.editDefaults, 'aff-link aff-edit-defaults');

            scope.append(element('span', '', custom), element('div', 'aff-shared', title, shared, edit));
        }
    }

    return scope;
}

export function preferencesForm(document, draft, actions, refresh) {
    const { element, button } = elements(document);
    const explanation = 'Edit shared rules in Defaults. Custom reopens a feed’s own rules or starts with a copy. Disabled stops filtering and automatic loading.';
    const feeds = element('section', '', element('h3', '', 'Feed preferences'), element('p', '', explanation));

    for (const [key, label] of Object.entries(feedLabels)) {
        const { control, copy } = feedControls(document, draft, key, actions);
        const row = element('div', 'aff-feed-row', element('span', '', label), control);

        if (copy) {
            const edit = button('Edit', () => actions.edit(key), 'aff-link aff-edit-feed', `Edit ${label} filters`);

            row.append(element('div', 'aff-feed-actions', edit, copy));
        }

        feeds.append(row);
    }

    const target = element('input', '');

    target.type = 'number';
    target.min = '1';
    target.step = '1';
    target.value = Number.isNaN(draft.targetLoadCount) ? '' : draft.targetLoadCount;

    target.oninput = () => {
        draft.targetLoadCount = target.valueAsNumber;
        refresh();
    };

    const minimum = element('label', 'aff-row', 'Minimum visible activities', target);
    const help = element('p', '', 'Applies to all enabled feeds. The first page counts all visible activities. Load More counts only new ones.');

    return [feeds, element('section', '', minimum, help)];
}
