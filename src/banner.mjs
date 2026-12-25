import { releaseButtons } from './dom.mjs';

export function createBanner({ view }, { onOpen, onDismiss }) {
    const { root: element } = view('banner');

    function clear() {
        releaseButtons(element);
        element.replaceChildren();
        element.remove();
    }

    function dismiss(announcement = '') {
        clear();
        onDismiss(announcement);
    }

    function hasAction(control) {
        return element.isConnected && element.contains(control);
    }

    function bind(button, action) {
        button.onclick = (event) => {
            if (hasAction(button)) {
                action(event);
            }
        };
    }

    function showSetup() {
        const { fragment, configure, importSettings, later } = view('setup');

        bind(configure, () => onOpen());
        bind(importSettings, () => onOpen('transfer'));
        bind(later, () => dismiss(later.title));
        element.replaceChildren(fragment);
    }

    function showImport(needsReview, onRecover) {
        const message = view('imported');

        message.recover.textContent = needsReview ? 'Review previous settings' : 'Undo';
        message.recover.className = needsReview ? 'aff-review-previous' : 'aff-undo';
        bind(message.recover, onRecover);
        bind(message.dismiss, () => dismiss('Use Filters to reopen Import & export.'));
        element.replaceChildren(message.fragment);
    }

    function showError(message) {
        element.querySelector('strong').textContent = message;
    }

    return { element, showSetup, showImport, showError, dismiss, clear, hasAction, isSetup: () => !!element.querySelector('.aff-later') };
}
