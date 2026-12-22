import { config, showConfigError, validateConfig, watchFeed } from './index.mjs';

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
