import { createBanner } from './banner.mjs';
import { addStyles, createUi } from './dom.mjs';
import { openEditor } from './editor/editor.mjs';
import editorStyles from './editor/editor.css';
import editorTemplates from './editor/editor.html';
import ruleTemplates from './editor/rules.html';
import { renderTransfer } from './editor/transfer.mjs';
import transferTemplates from './editor/transfer.html';
import { watchFeed } from './feed.mjs';
import feedTemplates from './feed.html';
import { currentFeed } from './routes.mjs';
import { defaultSettings, hasBlankKeywords, sameSettings } from './settings.mjs';
import { createStorage, recoveryCopy, saveUnavailable, SETTINGS_KEY } from './storage.mjs';
import uiStyles from './ui.css';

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
    const initial = storage.read();
    const ui = createUi(document, feedTemplates, editorTemplates, ruleTemplates, transferTemplates);
    const style = addStyles(document, uiStyles + editorStyles);
    const banner = createBanner(ui, {
        onOpen: open,
        onDismiss(message) {
            if (message) {
                feed.focusControls();
            }

            feed.announce(message);
        },
    });

    let active = initial.settings;
    let warning = storageNotice(initial);
    let editor;
    let menu;
    let dismissedNotice;
    let disposed = false;

    style.setAttribute('data-anilist-filter-editor', '');

    if (initial.status === 'empty' && !initial.previous) {
        banner.showSetup();
    }

    const feed = watchFeed(window, active, {
        ui,
        banner: banner.element,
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

    // Keep the snapshot check and all manager writes together across AniList tabs.
    function withSaveLock(write) {
        const locks = window.navigator?.locks;

        if (!locks) {
            return write();
        }

        const owner = editor;

        function commit(lock) {
            if (disposed || owner !== editor) {
                return;
            }

            if (!lock) {
                throw new Error('Another tab is saving filters. Try again when it finishes.');
            }

            write();
        }

        // Firefox can reject the request after a userscript callback has run.
        // Settle from the synchronous save first, preserving its original error.
        return new Promise((resolve, reject) => {
            locks.request(SETTINGS_KEY, { ifAvailable: true }, (lock) => {
                try {
                    commit(lock);
                    resolve();
                } catch (problem) {
                    reject(problem);
                }
            }).catch(reject);
        });
    }

    function applyVerified(verified, { importedFrom, announcement } = {}) {
        warning = '';
        active = verified;
        banner.dismiss(announcement);

        if (importedFrom && !sameSettings(verified, importedFrom)) {
            showImportRecovery(verified, importedFrom);
        }

        feed.apply(verified);
    }

    function showImportRecovery(imported, before) {
        const needsReview = hasBlankKeywords(before);

        banner.showImport(needsReview, recover);

        async function recover({ currentTarget }) {
            try {
                if (needsReview) {
                    const snapshot = storage.readRecovery(imported, before);

                    open('transfer', snapshot)?.reviewPrevious();

                    return;
                }

                await withSaveLock(() => {
                    if (banner.hasAction(currentTarget)) {
                        applyVerified(storage.restore(imported, before), { announcement: 'Previous settings restored.' });
                    }
                });
            } catch (problem) {
                if (!banner.hasAction(currentTarget)) {
                    return;
                }

                warning = problem.message;
                feed.refreshControls();
                banner.showError(problem.message);
            }
        }
    }

    function open(initialPage = 'filters', snapshot) {
        if (editor || disposed) {
            return;
        }

        snapshot ??= storage.read();
        const { settings: saved } = snapshot;
        const unavailable = saveUnavailable(snapshot);
        const notice = storageNotice(snapshot);
        const feedName = currentFeed(window.location.pathname);

        warning = notice || (!sameSettings(saved, active) ? 'Saved settings changed. Open Filters and apply the latest settings.' : '');

        if (saved && banner.isSetup()) {
            banner.dismiss();
        }

        feed.refreshControls();
        editor = openEditor({
            ui,
            feedName,
            settings: saved ?? active ?? defaultSettings(),
            appliedSettings: active,
            hasSavedSettings: !!saved,
            initialPage,
            renderTransfer: options => renderTransfer(options, saved),
            previous: recoveryCopy(snapshot),
            saveUnavailable: unavailable,
            notice: !saved && !unavailable && notice === dismissedNotice ? '' : notice,
            onReload() {
                editor.close();
                open();
            },
            onDismissNotice() {
                dismissedNotice = notice;
            },
            feed,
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

            dismissedNotice = null;
            applyVerified(verified, { importedFrom: imported && saved });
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
        banner.clear();
        style.remove();

        if (menu != null && manager.unregisterMenuCommand) {
            manager.unregisterMenuCommand(menu);
        }
    };
}
