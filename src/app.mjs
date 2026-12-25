import { elements } from './editor/controls.mjs';
import { openEditor } from './editor/editor.mjs';
import editorStyles from './editor/editor.css';
import { renderTransfer } from './editor/transfer.mjs';
import { watchFeed } from './feed.mjs';
import { currentFeed } from './routes.mjs';
import { defaultSettings, hasBlankKeywords, sameSettings } from './settings.mjs';
import { createStorage, recoveryCopy } from './storage.mjs';
import { addStyles } from './ui.mjs';

function storageNotice({ status, settings, previous, message }) {
    if (status === 'damaged' && previous) {
        return 'Saved filters are damaged. Review your recovery copy before applying changes.';
    }

    if (message) {
        return message;
    }

    if (!settings && previous) {
        return 'Your current settings are missing. A recovery copy is available.';
    }

    if (settings && hasBlankKeywords(settings)) {
        return 'Blank keywords need attention. Filtering is off for affected feeds. Removing blank terms also removes keyword rules with no phrases left.';
    }

    return '';
}

export function initializeApp(window, manager = {}) {
    const { document } = window;

    // Two manager sandboxes can see the same page but cannot share a JS singleton.
    if (document.querySelector('style[data-anilist-filter-editor]')) {
        return () => {};
    }

    const storage = createStorage(manager);
    const style = addStyles(document, editorStyles);

    const initial = storage.read();
    const { button, element } = elements(document);
    const banner = element('span', 'aff-banner');
    let active = initial.settings;
    let warning = storageNotice(initial);
    let editor;
    let menu;
    let dismissedNotice;
    let disposed = false;

    style.setAttribute('data-anilist-filter-editor', '');
    banner.setAttribute('role', 'status');

    if (initial.status === 'empty' && !initial.previous) {
        const reminder = 'Use Filters to reopen setup. This reminder returns on reload until you save settings.';
        const later = button('Later', () => dismiss(reminder), 'aff-later');

        later.title = reminder;
        banner.append(
            element('strong', '', 'Set up activity filters'),
            button('Configure', () => open(), 'aff-configure'),
            button('Import 1.x settings', () => open('transfer'), 'aff-import'),
            later,
        );
    }

    const feed = watchFeed(window, active, {
        banner,
        getSetupState: () => ({ needsSetup: !active, warning }),
        onOpen: () => open(),
        onResume() {
            const latest = storage.read();

            warning = storageNotice(latest);

            if (latest.status !== 'unavailable') {
                active = latest.settings;
            }

            return active;
        },
        onChange: () => editor?.refresh(),
        onLeave: () => editor?.close(),
    });

    function dismiss(announcement = '') {
        const controls = document.querySelector('.aff-controls');
        const status = controls?.querySelector('.aff-announcement');

        banner.replaceChildren();
        banner.remove();

        if (announcement) {
            controls?.querySelector('.aff-open')?.focus();
        }

        if (status) {
            status.textContent = announcement;
        }
    }

    // Keep the snapshot check and all manager writes together across AniList tabs.
    function withSaveLock(write) {
        const locks = window.navigator?.locks;

        if (!locks) {
            return write();
        }

        const owner = editor;

        return locks.request('activityFeedFilter.settings', { ifAvailable: true }, (lock) => {
            if (disposed || owner !== editor) {
                return;
            }

            if (!lock) {
                throw new Error('Another tab is saving filters. Try again when it finishes.');
            }

            write();
        });
    }

    function importRecovery(imported, before) {
        const needsReview = hasBlankKeywords(before);

        async function recover({ currentTarget }) {
            try {
                if (needsReview) {
                    const snapshot = storage.readRecovery(imported, before);

                    open('transfer', snapshot)?.reviewPrevious();

                    return;
                }

                await withSaveLock(() => {
                    if (banner.contains(currentTarget)) {
                        active = storage.restore(imported, before);
                        warning = '';
                        dismiss('Previous settings restored.');
                        feed.apply(active);
                    }
                });
            } catch (problem) {
                if (!banner.contains(currentTarget)) {
                    return;
                }

                warning = problem.message;
                feed.refreshControls();
                banner.querySelector('strong').textContent = problem.message;
            }
        }

        return needsReview
            ? button('Review previous settings', recover, 'aff-review-previous')
            : button('Undo', recover, 'aff-undo');
    }

    function open(initialPage = 'filters', snapshot) {
        if (editor || disposed) {
            return;
        }

        snapshot ??= storage.read();
        const { settings: saved, status } = snapshot;
        const saveUnavailable = status === 'future' || status === 'unavailable';
        const notice = storageNotice(snapshot);
        const feedName = currentFeed(window.location.pathname);

        warning = notice || (!sameSettings(saved, active) ? 'Saved settings changed. Open Filters and apply the latest settings.' : '');

        if (saved && banner.querySelector('.aff-later')) {
            dismiss();
        }

        feed.refreshControls();
        editor = openEditor({
            document,
            feedName,
            settings: saved ?? active ?? defaultSettings(),
            appliedSettings: active,
            hasSavedSettings: !!saved,
            initialPage,
            renderTransfer: options => renderTransfer(options, saved),
            previous: recoveryCopy(snapshot),
            saveUnavailable,
            notice: !saved && !saveUnavailable && notice === dismissedNotice ? '' : notice,
            onReload() {
                editor.close();
                open();
            },
            onDismissNotice() {
                dismissedNotice = notice;
            },
            getCards: feed.cards,
            canLoadMore: feed.canLoadMore,
            isPaused: feed.isPaused,
            isSearching: feed.isSearching,
            stopSearch: feed.stopSearch,
            onApply: (draft, imported) => withSaveLock(() => apply(draft, imported)),
            onClose() {
                editor = null;
            },
        });

        function apply(draft, imported) {
            let verified;

            try {
                verified = storage.save(draft, snapshot);
            } catch (problem) {
                warning = 'Your last save failed. Open Filters to check your settings.';
                feed.refreshControls();

                throw problem;
            }

            warning = '';
            dismissedNotice = null;
            dismiss();

            if (imported && saved && !sameSettings(verified, saved)) {
                banner.append(
                    element('strong', '', 'Settings imported'),
                    importRecovery(verified, saved),
                    button('Dismiss', () => dismiss('Use Filters to reopen Import & export.')),
                );
            }

            active = verified;
            feed.apply(verified);
        }

        return editor;
    }

    if (manager.registerMenuCommand) {
        try {
            menu = manager.registerMenuCommand('Activity filters…', () => open());
        } catch {
            // The feed button remains available without the optional menu grant.
        }
    }

    return () => {
        if (disposed) {
            return;
        }

        disposed = true;
        editor?.close();
        feed.dispose();
        style.remove();

        if (menu != null && manager.unregisterMenuCommand) {
            manager.unregisterMenuCommand(menu);
        }
    };
}
