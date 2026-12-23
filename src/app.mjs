import { elements } from './editor/controls.mjs';
import { openEditor } from './editor/editor.mjs';
import editorStyles from './editor/editor.css';
import { renderTransfer } from './editor/transfer.mjs';
import { watchFeed } from './feed.mjs';
import { currentFeed } from './routes.mjs';
import { defaultSettings } from './settings.mjs';
import { createStorage, sameSettings } from './storage.mjs';
import { addStyles } from './ui.mjs';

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
        onChange: () => editor?.refresh(),
        onLeave: () => editor?.close(),
    });

    function dismiss() {
        banner.replaceChildren();
        banner.remove();
    }

    function undo() {
        try {
            active = storage.restore(active);
            dismiss();
            feed.apply(active);
            document.querySelector('.aff-open')?.focus();
        } catch (problem) {
            banner.querySelector('strong').textContent = problem.message;
        }
    }

    function open(initialPage = 'filters') {
        if (editor || disposed) {
            return;
        }

        const { settings: saved, previous, message, status } = storage.read();
        const recoverable = previous && status !== 'future' && !sameSettings(previous, saved);
        const notice = message || (recoverable && !saved ? 'Your current settings are missing. A recovery copy is available.' : '');
        const feedName = currentFeed(window.location.pathname);

        editor = openEditor({
            document,
            feedName,
            settings: saved ?? active ?? defaultSettings(),
            initialPage,
            renderTransfer: options => renderTransfer(options, saved),
            previous: recoverable ? previous : null,
            notice: notice === dismissedNotice ? '' : notice,
            onDismissNotice() {
                dismissedNotice = notice;
            },
            getCards: feed.cards,
            canLoadMore: feed.canLoadMore,
            onApply(draft, imported) {
                const before = imported && storage.read().settings;
                const verified = storage.save(draft);

                dismissedNotice = null;
                dismiss();

                if (before && !sameSettings(verified, before)) {
                    banner.append(
                        element('strong', '', 'Settings imported'),
                        button('Undo', undo, 'aff-undo'),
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
