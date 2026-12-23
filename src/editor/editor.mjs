import { createRuleFilter } from '../filter.mjs';
import { defaultSettings, effectiveRules, validateSettings } from '../settings.mjs';
import { elements, feedLabels, filtersIcon } from './controls.mjs';
import { ruleSummary, rulesForm } from './rules.mjs';

const modes = { default: 'Default', custom: 'Custom', disabled: 'Disabled' };

function scopeText(settings, feedName, shared) {
    if (!shared && settings.feeds[feedName].mode === 'disabled') {
        return 'Choose Default or Custom to filter this feed again.';
    }

    if (!shared && settings.feeds[feedName].mode === 'custom') {
        return `Only changes ${feedLabels[feedName]}.`;
    }

    const names = Object.keys(feedLabels).filter(key => settings.feeds[key].mode === 'default');

    return names.length
        ? `Shared by ${new Intl.ListFormat('en').format(names.map(key => feedLabels[key]))}.`
        : 'No feeds currently use the defaults.';
}

function checkDraft(settings, rules) {
    if (rules?.groups.some(group => group.includes(''))) {
        throw new Error('Choose every condition in the group or remove it.');
    }

    if (rules?.keywords.some(group => group.includes(''))) {
        throw new Error('Enter each keyword or remove the empty field.');
    }

    if (rules?.groups.some(group => group.includes('containsStrings')) && !rules.keywords.length) {
        throw new Error('Add a keyword phrase or remove Keywords from your rules.');
    }

    if (!Number.isSafeInteger(settings.targetLoadCount) || settings.targetLoadCount < 1) {
        throw new Error('In Preferences, enter a minimum of 1 or more in whole numbers.');
    }

    validateSettings(settings);
}

function showText(node, value) {
    if (node.textContent !== value) {
        node.textContent = value;
    }
}

export function openEditor({
    document,
    settings,
    feedName,
    getCards,
    onApply,
    onClose,
    renderTransfer,
    feedPreferences = true,
    initialPage = 'filters',
    notice = '',
    previous,
}) {
    const { element, button, select } = elements(document);
    const previousFocus = document.activeElement;
    const dialog = element('dialog', 'aff-dialog');
    const heading = element('h2', '', 'Activity filters');
    const tabs = element('div', 'aff-tabs');
    const body = element('div', 'aff-body');
    const count = element('strong', 'aff-count');
    const summary = element('span', 'aff-summary');
    const preview = element('div', 'aff-preview', count, summary);
    const error = element('div', 'aff-error');
    const reset = button('Reset filters', resetDraft, 'aff-link');
    const cancel = button('Cancel', close, 'aff-cancel');
    const apply = button('Apply', save, 'aff-primary');
    const pages = { filters: 'Filters' };
    const shared = !feedName || !feedPreferences;
    let draft = structuredClone(settings);
    let currentPage;
    let disposeTransfer;
    let saving = false;
    let closed = false;

    function currentRules() {
        return shared ? draft.shared : effectiveRules(draft, feedName);
    }

    function previewCards() {
        if (apply.disabled || closed) {
            return;
        }

        const rules = feedName ? effectiveRules(draft, feedName) : draft.shared;
        const cards = Array.from(getCards());
        const hide = createRuleFilter(rules);
        const visible = cards.filter(card => !hide(card)).length;
        const noMatches = rules?.groups.length && (rules.mode === 'only' ? !visible : visible === cards.length);
        const result = noMatches ? ' · No matches' : !visible ? ' · None visible' : '';

        showText(count, cards.length ? `${visible} of ${cards.length} visible${result}` : 'No activities loaded');
        showText(summary, ruleSummary(rules));
    }

    function refresh() {
        if (saving || closed) {
            return;
        }

        let message = '';

        try {
            checkDraft(draft, currentRules());
        } catch (problem) {
            message = problem.message;
        }

        apply.disabled = !!message;
        preview.hidden = !!message;
        showText(error, message);

        // Never copy an incomplete shared group into a different feed.
        for (const control of body.querySelectorAll('.aff-feed-mode')) {
            control.disabled = !!message;
        }

        previewCards();
    }

    function close() {
        if (closed) {
            return;
        }

        closed = true;
        disposeTransfer?.();
        dialog.close?.();
        dialog.remove();
        previousFocus?.focus();
        onClose?.();
    }

    async function save() {
        if (saving || apply.disabled || closed) {
            return;
        }

        saving = true;
        dialog.inert = true;

        try {
            checkDraft(draft, currentRules());
            await onApply(structuredClone(draft));
            close();
        } catch (problem) {
            saving = false;
            dialog.inert = false;

            if (!closed) {
                showText(error, problem.message);
                apply.focus();
            }
        }
    }

    function resetDraft() {
        if (currentPage === 'preferences') {
            draft = defaultSettings();
        } else {
            Object.assign(currentRules(), defaultSettings().shared);
        }

        showPage(currentPage);
    }

    function feedSelect(key) {
        const feed = draft.feeds[key];
        const control = select(feedLabels[key], feed.mode, modes, (value) => {
            feed.mode = value;

            if (value === 'custom' && !feed.custom) {
                feed.custom = structuredClone(draft.shared);
            }

            if (currentPage === 'filters') {
                showPage(currentPage);
                body.querySelector('.aff-feed-mode').focus();
            } else {
                refresh();
            }
        });

        control.className = 'aff-feed-mode';

        return control;
    }

    function showFilters() {
        const scope = element('div', 'aff-scope');

        if (!shared) {
            scope.append(feedSelect(feedName));
        }

        scope.append(element('span', '', scopeText(draft, feedName, shared)));
        body.append(scope);

        if (currentRules()) {
            body.append(rulesForm(document, currentRules(), refresh));
        }
    }

    function showPreferences() {
        const explanation = 'Default follows the shared rules. Custom starts with a copy and keeps your edits when you switch back. Disabled stops filtering and automatic loading.';
        const feeds = element('section', '', element('h3', '', 'Feed preferences'), element('p', '', explanation));

        for (const [key, label] of Object.entries(feedLabels)) {
            const row = element('label', 'aff-row', label, feedSelect(key));

            feeds.append(row);
        }

        const target = element('input', '');

        target.type = 'number';
        target.min = '1';
        target.step = '1';
        target.value = draft.targetLoadCount;

        target.oninput = () => {
            draft.targetLoadCount = target.valueAsNumber;
            refresh();
        };

        const minimum = element('label', 'aff-row', 'Minimum visible activities', target);
        const help = element('p', '', 'Applies to all enabled feeds on first load and each Load More. Only new activities count.');

        body.append(feeds, element('section', '', minimum, help));
    }

    function showPage(name) {
        disposeTransfer?.();
        disposeTransfer = null;
        currentPage = name;
        body.replaceChildren();
        body.scrollTop = 0;
        body.setAttribute('aria-labelledby', `aff-tab-${name}`);

        for (const tab of tabs.children) {
            const selected = tab.id === `aff-tab-${name}`;

            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
        }

        reset.hidden = name === 'transfer' || (name === 'filters' && !currentRules());
        reset.textContent = name === 'preferences' ? 'Reset all' : 'Reset filters';

        if (name === 'filters') {
            showFilters();
        } else if (name === 'preferences') {
            showPreferences();
        } else {
            disposeTransfer = renderTransfer({
                container: body,
                getDraft: () => structuredClone(draft),
                replaceDraft(value) {
                    validateSettings(value);
                    draft = structuredClone(value);
                    refresh();
                },
                showPage(page) {
                    showPage(page);
                    tabs.querySelector('[aria-selected="true"]').focus();
                },
            });
        }

        refresh();
    }

    if (feedPreferences) {
        pages.preferences = 'Preferences';
    }

    if (renderTransfer) {
        pages.transfer = 'Import & export';
    }

    heading.id = 'aff-title';
    dialog.setAttribute('aria-labelledby', heading.id);
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Settings');
    body.id = 'aff-panel';
    body.setAttribute('role', 'tabpanel');
    preview.setAttribute('role', 'status');
    error.setAttribute('role', 'alert');

    for (const [name, text] of Object.entries(pages)) {
        const tab = button(text, () => showPage(name));

        tab.id = `aff-tab-${name}`;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', body.id);
        tabs.append(tab);
    }

    tabs.hidden = tabs.childElementCount === 1;

    tabs.onkeydown = (event) => {
        const names = Object.keys(pages);
        const index = names.indexOf(currentPage);
        const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: names.length - 1 }[event.key];

        if (next !== undefined) {
            const tab = tabs.children[(next + names.length) % names.length];

            event.preventDefault();
            tab.focus();
            tab.click();
        }
    };

    dialog.oncancel = (event) => {
        event.preventDefault();

        if (!saving) {
            close();
        }
    };

    dialog.onkeydown = (event) => {
        if (event.key === 'Escape' && !saving) {
            event.preventDefault();
            close();
        }
    };

    const title = element('div', '', heading, element('div', 'aff-hint', feedLabels[feedName] ?? 'Shared defaults'));
    const header = element('header', '', filtersIcon(document), title, button('×', close, 'aff-remove', 'Close filters'));
    const footer = element('footer', '', error, preview, element('div', 'aff-actions', reset, cancel, apply));

    dialog.append(header, tabs);

    if (notice || previous) {
        const banner = element('div', 'aff-notice', notice);

        if (previous) {
            banner.append(button('Review previous settings', () => {
                draft = structuredClone(previous);
                banner.textContent = 'Previous settings loaded for review. Apply to restore or Cancel to keep your current settings.';
                showPage('filters');
                body.querySelector('input, select')?.focus();
            }, 'aff-link aff-restore'));
        }

        dialog.append(banner);
    }

    dialog.append(body, footer);
    document.body.append(dialog);
    showPage(Object.hasOwn(pages, initialPage) ? initialPage : 'filters');

    if (dialog.showModal) {
        dialog.showModal();
    } else {
        dialog.open = true;
    }

    if (!tabs.hidden) {
        tabs.querySelector('[aria-selected="true"]').focus();
    }

    return { refresh: previewCards, close, dialog };
}
