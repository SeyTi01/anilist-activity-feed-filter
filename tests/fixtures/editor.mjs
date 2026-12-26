import { initializeApp } from '../../src/app.mjs';
import { createFeedDom } from './feedDom.mjs';
import { createManager } from './manager.mjs';

export function editorActions({ window, get, byText, flush }) {
    function selectTab(page) {
        get('#aff-tab-' + page).click();
    }

    function open(page) {
        const button = get('.aff-open');

        button.focus();
        button.click();

        if (page) {
            selectTab(page);
        }
    }

    function choice(name) {
        return byText('.aff-dialog label', name).querySelector('input');
    }

    function check(name) {
        choice(name).click();
    }

    function change(selector, value) {
        const field = get(selector);

        field.value = value;
        field.dispatchEvent(new window.Event(field.matches('select') ? 'change' : 'input', { bubbles: true }));
    }

    async function apply() {
        get('.aff-actions .aff-primary').click();
        await flush();
    }

    return { open, selectTab, choice, check, change, apply };
}

export function createEditorDom({ initial, manager = createManager(initial), ...options } = {}) {
    const dom = createFeedDom(options);
    const stop = initializeApp(dom.window, manager.api);

    function dispose() {
        stop();
        dom.dispose();
    }

    return { ...dom, ...editorActions(dom), manager, stop, dispose };
}
