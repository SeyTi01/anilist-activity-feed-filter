import { initializeApp } from './app.mjs';

initializeApp(window, {
    getValue: typeof GM_getValue === 'function' && GM_getValue,
    setValue: typeof GM_setValue === 'function' && GM_setValue,
    registerMenuCommand: typeof GM_registerMenuCommand === 'function' && GM_registerMenuCommand,
    unregisterMenuCommand: typeof GM_unregisterMenuCommand === 'function' && GM_unregisterMenuCommand,
});
