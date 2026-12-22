import { config } from './config.mjs';
import { validateConfig } from './validate.mjs';
import { watchFeed } from './feed.mjs';
import { showConfigError } from './ui.mjs';

function initializeApp() {
    try {
        validateConfig(config);
    } catch (error) {
        showConfigError(document, error.message);

        return;
    }

    watchFeed(window, config);
}

initializeApp();
