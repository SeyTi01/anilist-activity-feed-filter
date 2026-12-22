import { config } from './config.mjs';
import { ConfigValidator } from './validate.mjs';
import { ActivityHandler } from './filter.mjs';
import { MainApp } from './feed.mjs';
import { UIHandler } from './ui.mjs';

function initializeApp() {
    const uiHandler = new UIHandler();
    try {
        new ConfigValidator(config).validateConfig();
    } catch (error) {
        uiHandler.displayErrorMessage(error.message);
        return;
    }

    const activityHandler = new ActivityHandler(config);
    const mainApp = new MainApp(activityHandler, uiHandler, config);

    mainApp.initializeObserver();
}

initializeApp();
