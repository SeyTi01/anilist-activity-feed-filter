import { canonical, copySettings, defaultSettings, effectiveRules, feedNames, hasActiveBlankKeyword, hasBlankKeywords, removeBlankKeywords, shouldRestartFeed, validateSettings } from '../settings.mjs';
import { SettingsConflictError } from '../storage.mjs';
import { elements, feedLabels, filtersIcon } from './controls.mjs';
import { changesText, defaultsScope, feedScope, preferencesForm } from './preferences.mjs';
import { createPreview } from './preview.mjs';
import { rulesForm } from './rules.mjs';

function ruleProblem(rules) {
    if (rules.groups.some(group => group.includes(''))) {
        return { field: '.aff-group select', message: 'Choose every condition in the group or remove it.' };
    }

    if (hasActiveBlankKeyword(rules)) {
        return { field: '.aff-keyword', message: 'Enter a keyword with more than whitespace or remove the blank field.' };
    }
}

function draftProblem(settings) {
    const shared = ruleProblem(settings.shared);

    if (shared) {
        return { ...shared, page: 'defaults', message: `Shared defaults · ${shared.message}` };
    }

    for (const feed of feedNames) {
        const { mode, custom } = settings.feeds[feed];
        const problem = mode === 'custom' && ruleProblem(custom);

        if (problem) {
            return { ...problem, page: 'filters', feed, message: `${feedLabels[feed]} · ${problem.message}` };
        }
    }

    if (!Number.isSafeInteger(settings.targetLoadCount) || settings.targetLoadCount < 1) {
        return { page: 'preferences', field: 'input[type="number"]', message: 'Enter a minimum of 1 or more in whole numbers.' };
    }

    if (hasBlankKeywords(settings)) {
        return { page: 'repair', message: 'Remove blank keywords from inactive lists before applying.' };
    }
}

function showText(node, value) {
    if (node.textContent !== value) {
        node.textContent = value;
    }
}

function watchLayout(dialog, workspace, results) {
    const { defaultView: window } = dialog.ownerDocument;

    if (!window.ResizeObserver) {
        return;
    }

    let frame;

    function updateLayout(entries) {
        frame = undefined;
        // A short Default or Disabled panel can still have room to grow when switching to Custom.
        const fixed = Array.from(dialog.children).filter(child => child !== workspace);
        const limit = Number.parseFloat(window.getComputedStyle(dialog).maxHeight) || dialog.clientHeight;
        const available = limit - fixed.reduce((height, child) => height + child.offsetHeight, 0);

        dialog.classList.toggle('aff-scroll-dialog', available < 160);

        // Share the editor's existing space with the results without moving the footer.
        results.style.setProperty('--aff-results-limit', `${Math.round(workspace.clientHeight * 0.6)}px`);
        workspace.style.setProperty('--aff-results-height', `${results.offsetHeight}px`);
        const focus = dialog.ownerDocument.activeElement;

        if (dialog.contains(focus) && focus !== dialog) {
            if (focus.closest('.aff-breakdown') && entries.every(entry => entry.target === results)) {
                return;
            }

            const expanded = focus.matches('.aff-body details[open] > summary');

            focus.scrollIntoView({ block: expanded ? 'start' : 'nearest', inline: 'nearest' });
        }
    }

    function cancelLayout() {
        if (frame !== undefined) {
            window.cancelAnimationFrame(frame);
        }
    }

    const observer = new window.ResizeObserver((entries) => {
        // Changing the scrolling area also resizes the observed panels.
        cancelLayout();
        frame = window.requestAnimationFrame(() => updateLayout(entries));
    });

    observer.observe(dialog);
    observer.observe(results);

    for (const child of dialog.children) {
        observer.observe(child);
    }

    return () => {
        observer.disconnect();
        cancelLayout();
    };
}

export function openEditor({
    document,
    settings,
    appliedSettings = settings,
    hasSavedSettings = true,
    feedName,
    getCards,
    canLoadMore,
    isPaused = () => false,
    isSearching = () => false,
    stopSearch,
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
    const { element, button } = elements(document);
    const previousFocus = document.activeElement;
    const dialog = element('dialog', 'aff-dialog');
    const heading = element('h2', '', 'Activity filters');
    const subtitle = element('div', 'aff-hint');
    const stop = button('Stop search', stopSearch, 'aff-stop-search');
    const tabs = element('div', 'aff-tabs');
    const banner = element('div', 'aff-notice');
    const reviewText = element('strong', '');
    const back = button('Back to review', openReview, 'aff-link');
    const reviewing = element('div', 'aff-reviewing', reviewText, back);
    const body = element('div', 'aff-body');
    const workspace = element('div', 'aff-workspace', body);
    const count = element('strong', 'aff-count');
    const summary = element('span', 'aff-summary');
    const breakdown = createPreview(document, getCards);
    const fix = button('Go to field', () => focusProblem(problem), 'aff-link aff-go-field');
    const preview = element('div', 'aff-preview', count, summary, fix, breakdown.element);
    const changes = element('span', 'aff-changes');
    const error = element('div', 'aff-error');
    const conflict = element('div', 'aff-conflict');
    const reload = button('Discard draft & reload', onReload, 'aff-link aff-reload');
    const reset = button('Reset filters', resetDraft, 'aff-link aff-reset');
    const resetScope = element('span', 'aff-hint');
    const undo = button('Undo', undoChange, 'aff-link aff-undo-draft');
    const undoText = element('span', '');
    const undoBar = element('div', 'aff-undo-bar', undoText, undo);
    const cancel = button('Discard changes', close, 'aff-cancel');
    const apply = button('Apply', save, 'aff-primary');
    const pages = { filters: 'Feed', defaults: 'Defaults', preferences: 'Preferences' };
    const initialFeed = feedName ?? 'home';
    const feedActions = { change: showFeed, copyDefaults, edit: key => showFeed(key, 'filters'), editDefaults: () => openTab('defaults') };
    const blankNotice = !saveUnavailable && hasBlankKeywords(settings);
    let draft = copySettings(settings);
    let editing = initialFeed;
    let checkpoint;
    let problem;
    let stopLayout;
    let beforeReview;
    let review;
    let currentPage;
    let disposeTransfer;
    let saving = false;
    let closed = false;

    function editableRules() {
        if (currentPage === 'defaults') {
            return draft.shared;
        }

        if (currentPage === 'filters' && draft.feeds[editing].mode === 'custom') {
            return draft.feeds[editing].custom;
        }
    }

    function applyText(search, resume) {
        if (saveUnavailable) {
            return 'Saving unavailable';
        }

        const action = review ? 'Apply to all feeds' : 'Apply';

        if (resume) {
            return action + ' & resume';
        }

        return search ? action + ' & search' : action;
    }

    function previewCards() {
        if (closed || saving) {
            return;
        }

        const wasFocused = document.activeElement === stop;
        const searching = isSearching();

        stop.hidden = !searching;

        if (wasFocused && stop.hidden) {
            tabs.querySelector('[aria-selected="true"]').focus();
        }

        if (problem) {
            breakdown.clear();
            showText(count, problem.page === 'preferences' ? 'Check the minimum to preview' : 'Finish the rule to preview');
            showText(summary, problem.message);
            showText(apply, applyText(false, false));

            return;
        }

        // Even while editing another feed, only this page has cards to preview.
        const previewFeed = feedName ?? (currentPage === 'filters' ? editing : null);
        const rules = previewFeed ? effectiveRules(draft, previewFeed) : draft.shared;
        const { loaded, visible, hasMatches, summary: description } = breakdown.update(rules);
        const paused = isPaused() && !!rules;
        const restart = shouldRestartFeed(appliedSettings, draft, feedName, { paused, searching });
        const resume = paused && restart;
        const search = rules && restart && visible < draft.targetLoadCount && canLoadMore(loaded > 0);
        const noMatches = rules?.groups.length && !hasMatches;
        const result = search ? ' so far' : noMatches ? ' · No matches' : !visible ? ' · None visible' : '';
        const here = feedLabels[feedName];
        const elsewhere = currentPage === 'defaults' ? rules !== draft.shared : feedName !== editing;
        const prefix = paused ? `${here} after resuming · ` : here && elsewhere ? `${here} preview · ` : '';

        showText(apply, applyText(search, resume));
        showText(count, prefix + (loaded ? `${visible} of ${loaded} visible${result}` : 'No activities loaded'));
        showText(summary, description);
    }

    function problemField(issue) {
        const fields = Array.from(body.querySelectorAll(issue.field));

        return fields.find(input => !input.value.trim()) ?? fields[0];
    }

    function showProblem() {
        const here = problem && currentPage === problem.page && (!problem.feed || problem.feed === editing);
        const field = here ? problemField(problem) : null;

        for (const control of body.querySelectorAll('[aria-invalid]')) {
            if (control !== field) {
                control.removeAttribute('aria-invalid');
                control.removeAttribute('aria-describedby');
            }
        }

        if (field) {
            field.setAttribute('aria-invalid', 'true');
            field.setAttribute('aria-describedby', summary.id);
        }

        fix.hidden = !problem || here || (currentPage === 'transfer' && !!review);
        showText(fix, problem?.page === 'repair' ? 'Review blank keywords' : 'Go to field');

        // A feed must stay in Custom until its unfinished fields can be saved.
        const unfinishedDefaults = problem?.page === 'defaults';

        for (const control of body.querySelectorAll('.aff-feed-mode')) {
            const feed = draft.feeds[control.dataset.feed];

            control.disabled = feed.mode === 'custom' && !!ruleProblem(feed.custom);
            control.querySelector('[value="custom"]').disabled = unfinishedDefaults && !feed.custom;
        }

        for (const copy of body.querySelectorAll('.aff-copy-defaults')) {
            copy.disabled = unfinishedDefaults;
        }
    }

    function refresh() {
        if (saving || closed) {
            return;
        }

        problem = draftProblem(draft);
        apply.disabled = saveUnavailable || reload.isConnected || (currentPage === 'transfer' && !review);
        showText(error, '');

        if (blankNotice) {
            banner.hidden = !!review || !hasBlankKeywords(draft);
        }

        if (checkpoint) {
            const version = canonical(draft);

            checkpoint.version ??= version;

            if (checkpoint.version !== version) {
                checkpoint = null;
            }
        }

        undoBar.hidden = !checkpoint;
        showText(undoText, checkpoint?.label ?? '');
        showText(changes, !saveUnavailable && !problem ? changesText(hasSavedSettings ? settings : null, draft) : '');
        showProblem();
        previewCards();
    }

    function close() {
        if (closed) {
            return;
        }

        closed = true;
        stopLayout?.();
        breakdown.clear();
        disposeTransfer?.();
        dialog.close?.();
        dialog.remove();
        const focus = previousFocus?.isConnected && previousFocus !== document.body ? previousFocus : document.querySelector('.aff-open');

        focus?.focus();
        onClose?.();
    }

    function focusProblem(issue) {
        if (issue.page === 'repair') {
            if (review && currentPage !== 'transfer') {
                openReview();
            }

            (review ? body : banner).querySelector('.aff-remove-blank-keywords')?.focus();

            return;
        }

        if (issue.feed && (currentPage !== 'filters' || issue.feed !== editing)) {
            showFeed(issue.feed, 'filters');

            return;
        }

        if (currentPage !== issue.page) {
            showPage(issue.page);
        }

        problemField(issue)?.focus();
    }

    async function save() {
        if (saving || apply.disabled || closed) {
            return;
        }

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

    function remember(label) {
        checkpoint = { label, draft: copySettings(draft), editing, page: currentPage };
    }

    function undoChange() {
        const { page } = checkpoint;

        draft = checkpoint.draft;
        editing = checkpoint.editing;
        checkpoint = null;
        openTab(page);
    }

    function resetDraft() {
        if (currentPage === 'preferences') {
            remember('Reset all preferences');
            draft = defaultSettings();
            editing = initialFeed;
        } else {
            remember('Reset filters');
            Object.assign(editableRules(), defaultSettings().shared);
        }

        showPage(currentPage);
        undo.focus();
    }

    function showFeed(key, page = currentPage) {
        if (page === 'filters') {
            editing = key;
        }

        showPage(page);
        const control = body.querySelector(`[data-feed="${key}"]`);

        if (!control.disabled) {
            control.focus();
        } else if (page === 'preferences') {
            control.closest('.aff-feed-row').querySelector('.aff-edit-feed').focus();
        } else {
            problemField(ruleProblem(draft.feeds[key].custom)).focus();
        }
    }

    function copyDefaults(key) {
        remember(`Copied defaults to ${feedLabels[key]}`);
        draft.feeds[key].custom = copySettings(draft.shared);
        showPage(currentPage);
        undo.focus();
    }

    function openTab(name) {
        showPage(name);
        tabs.querySelector('[aria-selected="true"]').focus();
    }

    function showReset() {
        if (currentPage !== 'preferences' && !editableRules()) {
            return;
        }

        const all = currentPage === 'preferences';
        const scope = currentPage === 'defaults' ? 'shared defaults' : feedLabels[editing];

        reset.textContent = all ? 'Reset all' : 'Reset filters';
        resetScope.textContent = all
            ? 'Restore the initial rules, preferences and minimum for all feeds.'
            : `Clear rules and phrases for ${scope}.`;

        body.append(element('div', 'aff-reset-row', reset, resetScope));
    }

    function openReview() {
        showPage('transfer');
        body.querySelector('.aff-review h3').focus();
    }

    function replaceDraft(value, source = true) {
        validateSettings(value, { allowBlankKeywords: true });
        beforeReview ??= { draft, editing, checkpoint };
        checkpoint = null;
        editing = initialFeed;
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
        dialog.scrollTop = 0;
        body.setAttribute('aria-labelledby', `aff-tab-${name}`);

        showText(subtitle, name === 'filters' ? feedLabels[editing] : name === 'defaults' ? 'Shared defaults' : pages[name]);
        reviewing.hidden = !review;
        back.hidden = name === 'transfer';
        showText(reviewText, review?.recovery ? 'Reviewing previous settings' : 'Editing import');
        banner.hidden = !!review?.recovery;
        banner.querySelector('.aff-restore')?.toggleAttribute('hidden', name === 'transfer' || !!review);

        for (const tab of tabs.children) {
            const selected = tab.id === `aff-tab-${name}`;

            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
        }

        if (name === 'filters') {
            body.append(feedScope(document, draft, editing, feedActions));
        } else if (name === 'defaults') {
            body.append(element('div', 'aff-scope', defaultsScope(draft)));
        } else if (name === 'preferences') {
            body.append(...preferencesForm(document, draft, feedActions, refresh));
        } else {
            disposeTransfer = renderTransfer({
                container: body,
                getDraft: () => copySettings(draft),
                problem: draftProblem(draft),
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
                    draft = beforeReview.draft;
                    editing = beforeReview.editing;
                    checkpoint = beforeReview.checkpoint;
                    beforeReview = null;
                    review = null;
                    openTab('transfer');
                },
                close,
                showPage: openTab,
            });
        }

        const rules = editableRules();

        if (rules) {
            body.append(rulesForm(document, rules, refresh, remember));
        }

        showReset();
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
    summary.id = 'aff-summary';
    count.setAttribute('role', 'status');
    undoText.setAttribute('role', 'status');
    resetScope.id = 'aff-reset-scope';
    reset.setAttribute('aria-describedby', resetScope.id);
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

    const title = element('div', 'aff-title', heading, subtitle);
    const header = element('header', '', filtersIcon(document), title, stop, button('×', close, 'aff-remove', 'Close filters'));
    const footer = element('footer', '', conflict, error, preview, changes, undoBar, element('div', 'aff-actions', cancel, apply));

    dialog.append(header, tabs, reviewing);

    if (notice) {
        banner.append(element('span', '', notice));

        if (previous) {
            banner.append(button('Review recovery copy', reviewPrevious, 'aff-link aff-restore'));
        }

        if (blankNotice) {
            banner.append(button('Remove blank keywords', () => {
                removeBlankKeywords(draft);
                openTab(currentPage);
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

    dialog.append(workspace, footer);
    document.body.append(dialog);
    const firstPage = feedName ? 'filters' : 'defaults';

    showPage(initialPage !== 'filters' && Object.hasOwn(pages, initialPage) ? initialPage : firstPage);

    if (dialog.showModal) {
        dialog.showModal();
    } else {
        dialog.open = true;
    }

    stopLayout = watchLayout(dialog, workspace, breakdown.results);
    tabs.querySelector('[aria-selected="true"]').focus();

    return { refresh: previewCards, close, dialog, reviewPrevious };
}
