import { initializeApp } from '../../src/app.mjs';
import { createFeedDom } from './feedDom.mjs';
import { createManager } from './manager.mjs';

export function createEditorDom({ initial, manager = createManager(initial), ...options } = {}) {
    const dom = createFeedDom(options);
    const { document, window } = dom;
    const get = selector => document.querySelector(selector);
    const all = selector => Array.from(document.querySelectorAll(selector));
    const stop = initializeApp(window, manager.api);
    const flush = () => new Promise(resolve => setImmediate(resolve));

    function open() {
        const button = get('.aff-open');

        button.focus();
        button.click();
    }

    function openDefaults() {
        open();
        get('#aff-tab-defaults').click();
    }

    function check(name) {
        const label = all('.aff-dialog label').find(node => node.textContent === name);

        label.querySelector('input').click();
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

    function dispose() {
        stop();
        dom.dispose();
    }

    return { ...dom, manager, get, all, open, openDefaults, check, change, apply, flush, stop, dispose };
}
