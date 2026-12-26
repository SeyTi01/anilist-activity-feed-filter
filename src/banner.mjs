import { replaceView } from './dom.mjs';

export function createBanner({ view }, { onDismiss }) {
    const { root: element } = view('banner');

    function clear() {
        replaceView(element);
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

    function showImport(needsReview, onRecover) {
        const message = view('imported');

        message.recover.textContent = needsReview ? 'Review previous settings' : 'Undo';
        message.recover.className = needsReview ? 'aff-review-previous' : 'aff-undo';
        bind(message.recover, onRecover);
        bind(message.dismiss, () => dismiss('Use Filters to reopen Import & export.'));
        replaceView(element, message.fragment);
    }

    function showError(message) {
        element.querySelector('strong').textContent = message;
    }

    return { element, showImport, showError, dismiss, clear, hasAction };
}
