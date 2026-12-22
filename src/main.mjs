import { config } from './config.mjs';
import { validateConfig } from './validate.mjs';
import { watchFeed } from './feed.mjs';
import { showConfigError } from './ui.mjs';
import styles from './styles.css';

function initializeApp() {
    try {
        validateConfig(config);
    } catch (error) {
        showConfigError(document, error.message, styles);

        return;
    }

    watchFeed(window, config, styles);
}

initializeApp();
