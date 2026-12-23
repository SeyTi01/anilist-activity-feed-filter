import { openEditor } from './editor/editor.mjs';
import editorStyles from './editor/editor.css';
import { watchFeed } from './feed.mjs';
import { currentFeed } from './routes.mjs';
import { ACTIVITY } from './selectors.mjs';
import { defaultSettings } from './settings.mjs';
import { createStorage } from './storage.mjs';
import { addStyles } from './ui.mjs';

export function initializeApp(window, manager = {}) {
    const { document } = window;
    const storage = createStorage(manager);
    const style = addStyles(document, editorStyles);
    let active = storage.read().settings;
    let release = active && watchFeed(window, active);
    let editor;
    let menu;
    let fallback;
    let disposed = false;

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
            getCards: () => feedName ? document.querySelector('.activity-feed')?.querySelectorAll(ACTIVITY) ?? [] : [],
            onApply(draft) {
                const verified = storage.save(draft);

                release?.();
                active = verified;
                release = watchFeed(window, active);
            },
            onClose() {
                editor = null;
            },
        });
    }

    try {
        menu = manager.registerMenuCommand('Activity filters…', open);
    } catch {
        // A disabled menu grant must not lock users out of the editor.
        fallback = document.createElement('button');
        fallback.type = 'button';
        fallback.textContent = 'Activity filters';
        fallback.onclick = open;
        document.body.prepend(fallback);
    }

    return () => {
        if (disposed) {
            return;
        }

        disposed = true;
        editor?.close();
        release?.();
        style.remove();
        fallback?.remove();

        if (menu != null && manager.unregisterMenuCommand) {
            manager.unregisterMenuCommand(menu);
        }
    };
}
