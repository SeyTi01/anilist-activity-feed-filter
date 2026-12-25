import { releaseButtons, showText } from '../dom.mjs';
import { canonical, copySettings, defaultSettings, effectiveRules, hasBlankKeywords, removeBlankKeywords, shouldRestartFeed, validateSettings } from '../settings.mjs';
import { SettingsConflictError } from '../storage.mjs';
import { createTabs, watchLayout } from './dialog.mjs';
import { changesText, defaultsScope, feedLabels, feedScope, preferencesForm } from './preferences.mjs';
import { createPreview } from './preview.mjs';
import { rulesForm } from './rules.mjs';
import { draftProblem, problemField, ruleProblem, showProblem } from './validation.mjs';

export function openEditor({
    ui,
    settings,
    appliedSettings = settings,
    hasSavedSettings = true,
    feedName,
    feed,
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
    const { document, view } = ui;
    const previousFocus = document.activeElement;
    const editor = view('editor');
    const { root: dialog, body, stop, banner, apply, error, conflict, undo } = editor;
    const tabs = createTabs(editor, showPage);
    const breakdown = createPreview(ui, feed.cards);
    const { root: reload } = view('reload');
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
        const searching = feed.isSearching();

        stop.hidden = !searching;

        if (wasFocused && stop.hidden) {
            tabs.focus();
        }

        if (problem) {
            breakdown.clear();
            showText(editor.count, problem.page === 'preferences' ? 'Check the minimum to preview' : 'Finish the rule to preview');
            showText(editor.summary, problem.message);
            showText(apply, applyText(false, false));

            return;
        }

        // Even while editing another feed, only this page has cards to preview.
        const previewFeed = feedName ?? (currentPage === 'filters' ? editing : null);
        const rules = previewFeed ? effectiveRules(draft, previewFeed) : draft.shared;
        const { loaded, visible, hasMatches, summary: description } = breakdown.update(rules);
        const paused = feed.isPaused() && !!rules;
        const restart = shouldRestartFeed(appliedSettings, draft, feedName, { paused, searching });
        const resume = paused && restart;
        const search = rules && restart && visible < draft.targetLoadCount && feed.canLoadMore(loaded > 0);
        const noMatches = rules?.groups.length && !hasMatches;
        const result = search ? ' so far' : noMatches ? ' · No matches' : !visible ? ' · None visible' : '';
        const here = feedLabels[feedName];
        const elsewhere = currentPage === 'defaults' ? rules !== draft.shared : feedName !== editing;
        const prefix = paused ? `${here} after resuming · ` : here && elsewhere ? `${here} preview · ` : '';

        showText(apply, applyText(search, resume));
        showText(editor.count, prefix + (loaded ? `${visible} of ${loaded} visible${result}` : 'No activities loaded'));
        showText(editor.summary, description);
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

        editor.undoBar.hidden = !checkpoint;
        showText(editor.undoText, checkpoint?.label ?? '');
        showText(editor.changes, !saveUnavailable && !problem ? changesText(hasSavedSettings ? settings : null, draft) : '');
        showProblem(editor, problem, draft, currentPage, editing, review);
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
        releaseButtons(dialog);
        dialog.close?.();
        dialog.remove();

        if (previousFocus?.isConnected && previousFocus !== document.body) {
            previousFocus.focus();
        } else {
            feed.focusControls();
        }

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

        problemField(body, issue)?.focus();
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
            problemField(body, ruleProblem(draft.feeds[key].custom)).focus();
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
        tabs.focus();
    }

    function showReset() {
        const all = currentPage === 'preferences';

        if (!all && !editableRules()) {
            return;
        }

        const { root, reset, scope } = view('reset');
        const label = currentPage === 'defaults' ? 'shared defaults' : feedLabels[editing];

        reset.onclick = resetDraft;
        reset.textContent = all ? 'Reset all' : 'Reset filters';
        scope.textContent = all
            ? 'Restore the initial rules, preferences and minimum for all feeds.'
            : `Clear rules and phrases for ${label}.`;

        body.append(root);
    }

    function openReview() {
        showPage('transfer');
        body.querySelector('.aff-review h3').focus();
    }

    function beginReview(value, source) {
        validateSettings(value, { allowBlankKeywords: true });
        beforeReview ??= { draft, editing, checkpoint };
        checkpoint = null;
        editing = initialFeed;
        review = source;
        draft = copySettings(value);
        openReview();
    }

    function reviewPrevious() {
        beginReview(previous, { label: 'previous settings', warnings: [], recovery: true });
    }

    function showPage(name) {
        disposeTransfer?.();
        disposeTransfer = null;
        currentPage = name;
        releaseButtons(body);
        body.replaceChildren();
        body.scrollTop = 0;
        dialog.scrollTop = 0;
        tabs.select(name, editing);
        editor.reviewing.hidden = !review;
        editor.back.hidden = name === 'transfer';
        showText(editor.reviewText, review?.recovery ? 'Reviewing previous settings' : 'Editing import');
        banner.hidden = !!review?.recovery;
        editor.restore.hidden = name === 'transfer' || !!review;

        if (name === 'filters') {
            body.append(feedScope(ui, draft, editing, feedActions));
        } else if (name === 'defaults') {
            const { root } = view('defaults-scope');

            root.textContent = defaultsScope(draft);
            body.append(root);
        } else if (name === 'preferences') {
            body.append(preferencesForm(ui, draft, feedActions, refresh));
        } else {
            disposeTransfer = renderTransfer({
                ui,
                container: body,
                getDraft: () => copySettings(draft),
                problem: review && draftProblem(draft),
                focusProblem,
                review,
                beginReview,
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
            body.append(rulesForm(ui, rules, refresh, remember));
        }

        showReset();
        refresh();
    }

    function setupNotice() {
        if (!notice) {
            banner.remove();

            return;
        }

        editor.noticeText.textContent = notice;

        if (previous) {
            editor.restore.onclick = reviewPrevious;
        } else {
            editor.restore.remove();
        }

        if (blankNotice) {
            editor.removeBlanks.onclick = () => {
                removeBlankKeywords(draft);
                openTab(currentPage);
            };
        } else {
            editor.removeBlanks.remove();
        }

        if (blankNotice || saveUnavailable) {
            editor.dismiss.remove();
        } else {
            editor.dismiss.onclick = () => {
                banner.remove();
                onDismissNotice?.();
                tabs.focus();
            };
        }
    }

    editor.header.prepend(view('filters-icon').root);
    editor.preview.append(breakdown.element);
    editor.close.onclick = close;
    reload.onclick = onReload;
    editor.cancel.onclick = close;
    editor.back.onclick = openReview;
    editor.fix.onclick = () => focusProblem(problem);
    stop.onclick = feed.stopSearch;
    undo.onclick = undoChange;
    apply.onclick = save;
    setupNotice();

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

    document.body.append(dialog);
    const firstPage = feedName ? 'filters' : 'defaults';

    showPage(initialPage !== 'filters' && tabs.has(initialPage) ? initialPage : firstPage);

    if (dialog.showModal) {
        dialog.showModal();
    } else {
        dialog.open = true;
    }

    stopLayout = watchLayout(dialog, editor.workspace, breakdown.results);
    tabs.focus();

    return { refresh: previewCards, close, dialog, reviewPrevious };
}
