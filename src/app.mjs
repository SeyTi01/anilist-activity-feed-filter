import { watchFeed } from './feed.mjs';
import { showConfigError } from './ui.mjs';
import { validateConfig } from './validate.mjs';

export function initializeApp(window, config) {
    try {
        validateConfig(config);
    } catch (error) {
        showConfigError(window.document, error.message);

        return;
    }

    return watchFeed(window, config);
}
