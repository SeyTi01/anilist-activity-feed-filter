import { openEditor } from './editor/editor.mjs';
import editorStyles from './editor/editor.css';
import { watchFeed } from './feed.mjs';
import { currentFeed } from './routes.mjs';
import { defaultSettings } from './settings.mjs';
import { createStorage } from './storage.mjs';
import { addStyles } from './ui.mjs';

export function initializeApp(window, manager = {}) {
    const { document } = window;

    // Two manager sandboxes can see the same page but cannot share a JS singleton.
    if (document.querySelector('style[data-anilist-filter-editor]')) {
        return () => {};
    }

    const storage = createStorage(manager);
    const style = addStyles(document, editorStyles);

    style.setAttribute('data-anilist-filter-editor', '');
    let active = storage.read().settings;
    let editor;
    let menu;
    let disposed = false;
    const feed = watchFeed(window, active, {
        onOpen: open,
        onChange: () => editor?.refresh(),
        onLeave: () => editor?.close(),
    });

    function open() {
        if (editor || disposed) {
            return;
        }

        const { settings: saved, previous, message } = storage.read();
        const feedName = currentFeed(window.location.pathname);

        editor = openEditor({
            document,
            feedName,
            feedPreferences: false,
            settings: saved ?? active ?? defaultSettings(),
            previous,
            notice: message,
            getCards: feed.cards,
            onApply(draft) {
                const verified = storage.save(draft);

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
            menu = manager.registerMenuCommand('Activity filters…', open);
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
