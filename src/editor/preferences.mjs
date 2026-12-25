import { copySettings, feedNames, feedSettingsChanged, sameSettings, setFeedMode } from '../settings.mjs';
import { elements, feedLabels, modes } from './controls.mjs';

function listFeeds(names) {
    return new Intl.ListFormat('en').format(names.map(key => feedLabels[key]));
}

export function scopeText(settings, feedName) {
    const mode = settings.feeds[feedName]?.mode;

    if (mode === 'disabled') {
        return settings.feeds[feedName].custom
            ? 'Use shared defaults, resume your custom rules or copy the defaults again.'
            : 'Choose Default for shared rules or Custom for a separate copy.';
    }

    if (mode === 'custom') {
        return `Only changes ${feedLabels[feedName]}.`;
    }

    const names = feedNames.filter(key => settings.feeds[key].mode === 'default');

    return names.length ? `Shared by ${listFeeds(names)}.` : 'No feeds currently use the defaults.';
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

export function feedSelect(document, draft, key, remember, onChange) {
    const { select } = elements(document);
    const feed = draft.feeds[key];
    const options = { ...modes };

    if (!feed.custom) {
        options.custom = 'Custom · Copy defaults';
    } else {
        if (feed.mode !== 'custom') {
            options.custom = 'Resume saved custom rules';
        }

        options.copy = 'Copy defaults';
    }

    const control = select(feedLabels[key], feed.mode, options, (mode) => {
        if (mode === 'copy') {
            remember('Copied defaults');
            feed.custom = copySettings(draft.shared);
            mode = 'custom';
        }

        setFeedMode(draft, key, mode);
        onChange(control);
    });

    control.className = 'aff-feed-mode';
    control.dataset.feed = key;

    return control;
}

export function preferencesForm(document, draft, makeSelect, edit, refresh) {
    const { element, button } = elements(document);
    const explanation = 'Default shares rules across feeds. Custom keeps a separate copy. Disabled stops filtering and automatic loading.';
    const feeds = element('section', '', element('h3', '', 'Feed preferences'), element('p', '', explanation));

    for (const [key, label] of Object.entries(feedLabels)) {
        const change = button('Edit', () => edit(key), 'aff-link aff-edit-feed', `Edit ${label} filters`);

        feeds.append(element('div', 'aff-feed-row', element('span', '', label), makeSelect(key), change));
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
