import { config } from './config.mjs';
import { validateConfig } from './validate.mjs';
import { createFilter } from './filter.mjs';
import { MainApp } from './feed.mjs';
import { UIHandler } from './ui.mjs';

function initializeApp() {
    const ui = new UIHandler();
    try {
        validateConfig(config);
    } catch (error) {
        ui.displayErrorMessage(error.message);
        return;
    }
    new MainApp(createFilter(config), ui, config).initializeObserver();
}

initializeApp();
