import { releaseControls, replaceView, showText } from '../dom.mjs';
import { copySettings, hasBlankKeywords, removeBlankKeywords, validateSettings } from '../settings.mjs';
import { SettingsConflictError } from '../storage.mjs';
import { createTabs, mountDialog, setupNotice } from './dialog.mjs';
import { EditorDraft } from './draft.mjs';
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
    const { view } = ui;
    const editor = view('editor');
    const { root: dialog, body, banner, apply, error, conflict, undo } = editor;
    const tabs = createTabs(editor, showPage);
    const preview = createPreview(ui, editor, { feed, feedName, appliedSettings, saveUnavailable, focusTab: tabs.focus });
    const { root: reload } = view('reload');
    const feedActions = { change: showFeed, copyDefaults, edit: key => showFeed(key, 'filters'), editDefaults: () => openTab('defaults') };
    const blankNotice = !saveUnavailable && hasBlankKeywords(settings);
    let draft = new EditorDraft(settings, feedName);
    let beforeReview;
    let problem;
    let disposeTransfer;
    let saving = false;
    let closed = false;

    function previewCards() {
        if (!closed && !saving) {
            preview.update(draft, problem);
        }
    }

    function refresh() {
        if (saving || closed) {
            return;
        }

        const { settings: value, page, review } = draft;
        const undoLabel = draft.updateUndo();

        problem = draftProblem(value);
        apply.disabled = saveUnavailable || reload.isConnected || (page === 'transfer' && !review);
        showText(error, '');

        if (blankNotice) {
            banner.hidden = !!review || !hasBlankKeywords(value);
        }

        editor.undoBar.hidden = !undoLabel;
        showText(editor.undoText, undoLabel ?? '');
        showText(editor.changes, !saveUnavailable && !problem ? changesText(hasSavedSettings ? settings : null, value) : '');
        showProblem(editor, problem, draft);
        previewCards();
    }

    function close() {
        if (closed) {
            return;
        }

        closed = true;
        preview.clear();
        disposeTransfer?.();
        unmount();
        onClose?.();
    }

    function focusProblem(issue) {
        const { page, editing, review } = draft;

        if (issue.page === 'repair') {
            if (review && page !== 'transfer') {
                openReview();
            }

            (review ? body : banner).querySelector('.aff-remove-blank-keywords')?.focus();

            return;
        }

        if (issue.feed && (page !== 'filters' || issue.feed !== editing)) {
            showFeed(issue.feed, 'filters');

            return;
        }

        if (page !== issue.page) {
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
            validateSettings(draft.settings);
            await onApply(copySettings(draft.settings), !!draft.review && !draft.review.recovery);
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

    function showChange() {
        showPage(draft.page);
        undo.focus();
    }

    function showFeed(key, page = draft.page) {
        if (page === 'filters') {
            draft.editing = key;
        }

        showPage(page);
        const control = body.querySelector(`[data-feed="${key}"]`);

        if (!control.disabled) {
            control.focus();
        } else if (page === 'preferences') {
            control.closest('.aff-feed-row').querySelector('.aff-edit-feed').focus();
        } else {
            problemField(body, ruleProblem(draft.settings.feeds[key].custom)).focus();
        }
    }

    function copyDefaults(key) {
        draft.copyDefaults(key, feedLabels[key]);
        showChange();
    }

    function openTab(name) {
        showPage(name);
        tabs.focus();
    }

    function showReset() {
        const { page, editing, editableRules } = draft;
        const all = page === 'preferences';

        if (!all && !editableRules) {
            return;
        }

        const { root, reset, scope } = view('reset');
        const label = page === 'defaults' ? 'shared defaults' : feedLabels[editing];

        reset.onclick = () => {
            draft.reset();
            showChange();
        };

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
        const imported = draft.startReview(value, source);

        beforeReview ??= draft;
        draft = imported;
        openReview();
    }

    function reviewPrevious() {
        beginReview(previous, { label: 'previous settings', warnings: [], recovery: true });
    }

    function showTransfer() {
        return renderTransfer({
            ui,
            container: body,
            draft: draft.settings,
            problem,
            focusProblem,
            review: draft.review,
            beginReview,
            reviewPrevious: previous ? reviewPrevious : null,
            clearBlankKeywords() {
                removeBlankKeywords(draft.settings);
                openReview();
            },
            discardReview() {
                draft = beforeReview;
                beforeReview = null;
                openTab('transfer');
            },
            close,
            showPage: openTab,
        });
    }

    function showPage(name) {
        const { settings: value, editing, review } = draft;

        disposeTransfer?.();
        disposeTransfer = null;
        draft.page = name;
        replaceView(body);
        body.scrollTop = 0;
        dialog.scrollTop = 0;
        tabs.select(name, editing);
        editor.reviewing.hidden = !review;
        editor.back.hidden = name === 'transfer';
        showText(editor.reviewText, review?.recovery ? 'Reviewing previous settings' : 'Editing import');
        banner.hidden = !!review?.recovery;
        editor.restore.hidden = name === 'transfer' || !!review;

        if (name === 'filters') {
            body.append(feedScope(ui, value, editing, feedActions));
        } else if (name === 'defaults') {
            const { root } = view('defaults-scope');

            root.textContent = defaultsScope(value);
            body.append(root);
        } else if (name === 'preferences') {
            body.append(preferencesForm(ui, value, feedActions, refresh));
        }

        const rules = draft.editableRules;

        if (rules) {
            body.append(rulesForm(ui, rules, refresh, label => draft.remember(label)));
        }

        showReset();
        refresh();

        if (name === 'transfer') {
            disposeTransfer = showTransfer();
        }
    }

    function dismissNotice() {
        releaseControls(banner);
        banner.remove();
        onDismissNotice?.();
        tabs.focus();
    }

    function removeBlanks() {
        removeBlankKeywords(draft.settings);
        openTab(draft.page);
    }

    setupNotice(editor, notice, {
        restore: previous && reviewPrevious,
        removeBlanks: blankNotice && removeBlanks,
        dismiss: !blankNotice && !saveUnavailable && dismissNotice,
    });

    editor.header.prepend(view('filters-icon').root);
    reload.onclick = onReload;
    editor.back.onclick = openReview;
    editor.fix.onclick = () => focusProblem(problem);

    undo.onclick = () => {
        draft.undo();
        openTab(draft.page);
    };

    apply.onclick = save;

    const firstPage = feedName ? 'filters' : 'defaults';

    showPage(initialPage !== 'filters' && tabs.has(initialPage) ? initialPage : firstPage);

    const unmount = mountDialog(editor, preview.results, close, feed.focusControls);

    tabs.focus();

    return { refresh: previewCards, close, dialog, reviewPrevious };
}
