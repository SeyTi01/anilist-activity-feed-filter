import { watchFeed } from './feed.mjs';
import { convertLegacy } from './legacy.mjs';
import { showConfigError } from './ui.mjs';

export function initializeApp(window, config) {
    let settings;

    try {
        settings = convertLegacy(config, '1.8.6').settings;
    } catch (error) {
        showConfigError(window.document, error.message);

        return;
    }

    return watchFeed(window, settings);
}
