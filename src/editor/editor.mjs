import { createRuleFilter } from '../filter.mjs';
import { activityKey } from '../loader.mjs';
import { copySettings, defaultSettings, effectiveRules, hasActiveBlankKeyword, hasBlankKeywords, removeBlankKeywords, setFeedMode, validateSettings } from '../settings.mjs';
import { SettingsConflictError } from '../storage.mjs';
import { elements, feedLabels, filtersIcon, modes } from './controls.mjs';
import { ruleSummary, rulesForm } from './rules.mjs';

function scopeText(settings, feedName) {
    if (settings.feeds[feedName]?.mode === 'disabled') {
        return 'Choose Default or Custom to filter this feed again.';
    }

    if (settings.feeds[feedName]?.mode === 'custom') {
        return `Only changes ${feedLabels[feedName]}.`;
    }

    const names = Object.keys(feedLabels).filter(key => settings.feeds[key].mode === 'default');

    return names.length
        ? `Shared by ${new Intl.ListFormat('en').format(names.map(key => feedLabels[key]))}.`
        : 'No feeds currently use the defaults.';
}

function draftProblem(settings, rules) {
    if (rules?.groups.some(group => group.includes(''))) {
        return { page: 'filters', field: '.aff-group select', message: 'Choose every condition in the group or remove it.' };
    }

    if (rules && hasActiveBlankKeyword(rules)) {
        return { page: 'filters', field: '.aff-keyword', message: 'Enter a keyword with more than whitespace or remove the blank field.' };
    }

    if (!Number.isSafeInteger(settings.targetLoadCount) || settings.targetLoadCount < 1) {
        return { page: 'preferences', field: 'input[type="number"]', message: 'Enter a minimum of 1 or more in whole numbers.' };
    }
}

function showText(node, value) {
    if (node.textContent !== value) {
        node.textContent = value;
    }
}

function watchLayout(dialog, body) {
    const { defaultView: window } = dialog.ownerDocument;

    if (!window.ResizeObserver) {
        return;
    }

    const observer = new window.ResizeObserver(() => {
        // Notices and long summaries can leave too little room for a separate scrolling panel.
        const fixed = Array.from(dialog.children).filter(child => child !== body);
        const available = dialog.clientHeight - fixed.reduce((height, child) => height + child.offsetHeight, 0);

        dialog.classList.toggle('aff-scroll-dialog', available < 160);
        const focus = dialog.ownerDocument.activeElement;

        if (body.contains(focus)) {
            focus.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
    });

    observer.observe(dialog);

    for (const child of dialog.children) {
        observer.observe(child);
    }

    return observer;
}

export function openEditor({
    document,
    settings,
    feedName,
    getCards,
    canLoadMore,
    onApply,
    onClose,
    renderTransfer,
    initialPage = 'filters',
    notice = '',
    saveUnavailable = false,
    onReload,
    onDismissNotice,
    previous,
}) {
    const { element, button, select } = elements(document);
    const previousFocus = document.activeElement;
    const dialog = element('dialog', 'aff-dialog');
    const heading = element('h2', '', 'Activity filters');
    const tabs = element('div', 'aff-tabs');
    const banner = element('div', 'aff-notice');
    const body = element('div', 'aff-body');
    const count = element('strong', 'aff-count');
    const summary = element('span', 'aff-summary');
    const preview = element('div', 'aff-preview', count, summary);
    const error = element('div', 'aff-error');
    const conflict = element('div', 'aff-conflict');
    const reload = button('Discard draft & reload', onReload, 'aff-link aff-reload');
    const reset = button('Reset filters', resetDraft, 'aff-link');
    const cancel = button('Cancel', close, 'aff-cancel');
    const apply = button('Apply', save, 'aff-primary');
    const pages = { filters: 'Filters', preferences: 'Preferences' };
    const blankNotice = !saveUnavailable && hasBlankKeywords(settings);
    let draft = copySettings(settings);
    let layout;
    let beforeReview;
    let review;
    let currentPage;
    let disposeTransfer;
    let saving = false;
    let closed = false;

    function currentRules() {
        return feedName ? effectiveRules(draft, feedName) : draft.shared;
    }

    function previewCards() {
        if (preview.hidden || closed) {
            return;
        }

        const rules = currentRules();
        const hide = createRuleFilter(rules);
        const loaded = new Set();
        const shown = new Set();

        for (const card of getCards()) {
            const key = activityKey(card);

            loaded.add(key);

            if (!hide(card)) {
                shown.add(key);
            }
        }

        const visible = shown.size;
        const search = rules && loaded.size && visible < draft.targetLoadCount && canLoadMore();
        const noMatches = rules?.groups.length && (rules.mode === 'only' ? !visible : visible === loaded.size);
        const result = search ? ' so far' : noMatches ? ' · No matches' : !visible ? ' · None visible' : '';

        showText(apply, saveUnavailable ? 'Saving unavailable' : search ? 'Apply & search' : 'Apply');
        showText(count, loaded.size ? `${visible} of ${loaded.size} visible${result}` : 'No activities loaded');
        showText(summary, ruleSummary(rules));
    }

    function refresh() {
        if (saving || closed) {
            return;
        }

        const incomplete = !!draftProblem(draft, currentRules());

        apply.disabled = saveUnavailable || reload.isConnected || (currentPage === 'transfer' && !review);
        preview.hidden = incomplete;

        showText(error, '');

        if (blankNotice) {
            banner.hidden = !!review || !hasBlankKeywords(draft);
        }

        if (incomplete && !saveUnavailable) {
            showText(apply, 'Apply');
        }

        // Never copy an incomplete shared group into a different feed.
        for (const control of body.querySelectorAll('.aff-feed-mode')) {
            control.disabled = incomplete;
        }

        previewCards();
    }

    function close() {
        if (closed) {
            return;
        }

        closed = true;
        layout?.disconnect();
        disposeTransfer?.();
        dialog.close?.();
        dialog.remove();
        const focus = previousFocus?.isConnected && previousFocus !== document.body ? previousFocus : document.querySelector('.aff-open');

        focus?.focus();
        onClose?.();
    }

    function focusProblem(problem) {
        if (currentPage !== problem.page) {
            showPage(problem.page);
        }

        showText(error, problem.message);
        const fields = Array.from(body.querySelectorAll(problem.field));
        const field = fields.find(input => !input.value.trim()) ?? fields[0];

        field?.focus();
    }

    async function save() {
        if (saving || apply.disabled || closed) {
            return;
        }

        const problem = draftProblem(draft, currentRules());

        if (problem) {
            focusProblem(problem);

            return;
        }

        saving = true;
        dialog.inert = true;

        try {
            validateSettings(draft);
            await onApply(copySettings(draft), !!review && !review.recovery);
            close();
        } catch (problem) {
            saving = false;
            dialog.inert = false;

            if (!closed) {
                if (problem instanceof SettingsConflictError) {
                    apply.disabled = true;
                    conflict.append(problem.message, ' ', reload);
                    conflict.tabIndex = -1;
                    conflict.focus();
                } else {
                    showText(error, problem.message);
                    apply.focus();
                }
            }
        }
    }

    function resetDraft() {
        if (currentPage === 'preferences') {
            draft = defaultSettings();
            review = null;
            beforeReview = null;
        } else {
            Object.assign(currentRules(), defaultSettings().shared);
        }

        showPage(currentPage);
    }

    function feedSelect(key) {
        const feed = draft.feeds[key];
        const control = select(feedLabels[key], feed.mode, modes, (value) => {
            setFeedMode(draft, key, value);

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

        if (feedName) {
            scope.append(feedSelect(feedName));
        }

        scope.append(element('span', '', scopeText(draft, feedName)));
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
        target.value = Number.isNaN(draft.targetLoadCount) ? '' : draft.targetLoadCount;

        target.oninput = () => {
            draft.targetLoadCount = target.valueAsNumber;
            refresh();
        };

        const minimum = element('label', 'aff-row', 'Minimum visible activities', target);
        const help = element('p', '', 'Applies to all enabled feeds on first load and each Load More. Only new activities count.');

        body.append(feeds, element('section', '', minimum, help));
    }

    function openReview() {
        showPage('transfer');
        body.querySelector('.aff-review h3').focus();
    }

    function replaceDraft(value, source = true) {
        validateSettings(value, { allowBlankKeywords: true });
        beforeReview ??= draft;
        review = source;
        draft = copySettings(value);
        refresh();
    }

    function reviewPrevious() {
        replaceDraft(previous, { label: 'previous settings', warnings: [], recovery: true });
        openReview();
    }

    function showPage(name) {
        disposeTransfer?.();
        disposeTransfer = null;
        currentPage = name;
        body.replaceChildren();
        body.scrollTop = 0;
        body.setAttribute('aria-labelledby', `aff-tab-${name}`);

        banner.hidden = !!review?.recovery;
        banner.querySelector('.aff-restore')?.toggleAttribute('hidden', name === 'transfer' || !!review);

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
                getDraft: () => copySettings(draft),
                problem: draftProblem(draft, currentRules()),
                focusProblem,
                openReview,
                review,
                replaceDraft,
                reviewPrevious: previous ? reviewPrevious : null,
                clearBlankKeywords() {
                    removeBlankKeywords(draft);
                    openReview();
                },
                discardReview() {
                    draft = beforeReview;
                    beforeReview = null;
                    review = null;
                    showPage('transfer');
                    tabs.querySelector('[aria-selected="true"]').focus();
                },
                close,
                showPage(page) {
                    showPage(page);
                    tabs.querySelector('[aria-selected="true"]').focus();
                },
            });
        }

        refresh();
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
    conflict.setAttribute('role', 'alert');

    for (const [name, text] of Object.entries(pages)) {
        const tab = button(text, () => showPage(name));

        tab.id = `aff-tab-${name}`;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', body.id);
        tabs.append(tab);
    }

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
    const footer = element('footer', '', conflict, error, preview, element('div', 'aff-actions', reset, cancel, apply));

    dialog.append(header, tabs);

    if (notice) {
        banner.append(element('span', '', notice));

        if (previous) {
            banner.append(button('Review recovery copy', reviewPrevious, 'aff-link aff-restore'));
        }

        if (blankNotice) {
            banner.append(button('Remove blank keywords', () => {
                removeBlankKeywords(draft);
                showPage(currentPage);
                tabs.querySelector('[aria-selected="true"]').focus();
            }, 'aff-link aff-remove-blank-keywords'));
        } else if (!saveUnavailable) {
            banner.append(button('Dismiss', () => {
                banner.remove();
                onDismissNotice?.();
                tabs.querySelector('[aria-selected="true"]').focus();
            }, 'aff-link aff-dismiss'));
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

    layout = watchLayout(dialog, body);
    tabs.querySelector('[aria-selected="true"]').focus();

    return { refresh: previewCards, close, dialog, reviewPrevious };
}
