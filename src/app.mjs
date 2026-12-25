import { elements } from './editor/controls.mjs';
import { openEditor } from './editor/editor.mjs';
import editorStyles from './editor/editor.css';
import { renderTransfer } from './editor/transfer.mjs';
import { watchFeed } from './feed.mjs';
import { currentFeed } from './routes.mjs';
import { defaultSettings, hasBlankKeywords } from './settings.mjs';
import { createStorage, sameSettings } from './storage.mjs';
import { addStyles } from './ui.mjs';

function storageNotice({ settings, previous, message }) {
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
    let editor;
    let menu;
    let dismissedNotice;
    let disposed = false;

    style.setAttribute('data-anilist-filter-editor', '');
    banner.setAttribute('role', 'status');

    if (initial.status === 'empty' && !initial.previous) {
        banner.append(
            element('strong', '', 'Set up activity filters'),
            button('Configure', () => open(), 'aff-configure'),
            button('Import 1.x settings', () => open('transfer'), 'aff-import'),
            button('Later', dismiss, 'aff-later'),
        );
    }

    const feed = watchFeed(window, active, {
        banner,
        onOpen: () => open(),
        onResume() {
            const latest = storage.read();

            if (latest.status !== 'unavailable') {
                active = latest.settings;
            }

            return active;
        },
        onChange: () => editor?.refresh(),
        onLeave: () => editor?.close(),
    });

    function dismiss() {
        banner.replaceChildren();
        banner.remove();
    }

    function importRecovery(imported, before) {
        const needsReview = hasBlankKeywords(before);

        function recover() {
            try {
                if (needsReview) {
                    const snapshot = storage.readRecovery(imported, before);

                    open('transfer', snapshot)?.reviewPrevious();

                    return;
                }

                active = storage.restore(imported, before);
                dismiss();
                feed.apply(active);
                document.querySelector('.aff-open')?.focus();
            } catch (problem) {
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
        const { settings: saved, previous, status } = snapshot;
        const saveUnavailable = status === 'future' || status === 'unavailable';
        const recoverable = previous && status !== 'future' && !sameSettings(previous, saved);
        const notice = storageNotice(snapshot);
        const feedName = currentFeed(window.location.pathname);

        editor = openEditor({
            document,
            feedName,
            settings: saved ?? active ?? defaultSettings(),
            initialPage,
            renderTransfer: options => renderTransfer(options, saved),
            previous: recoverable ? previous : null,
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
            onApply(draft, imported) {
                const verified = storage.save(draft, snapshot);

                dismissedNotice = null;
                dismiss();

                if (imported && saved && !sameSettings(verified, saved)) {
                    banner.append(
                        element('strong', '', 'Settings imported'),
                        importRecovery(verified, saved),
                        button('Dismiss', dismiss),
                    );
                }

                active = verified;
                feed.apply(verified);
            },
            onClose() {
                editor = null;
            },
        });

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
