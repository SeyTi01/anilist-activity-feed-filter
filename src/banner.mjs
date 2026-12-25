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

    function showSetup() {
        const { fragment, configure, importSettings, later } = view('setup');

        configure.onclick = () => onOpen();
        importSettings.onclick = () => onOpen('transfer');
        later.onclick = () => dismiss(later.title);
        element.replaceChildren(fragment);
    }

    function showImport(needsReview, onRecover) {
        const message = view('imported');

        message.recover.textContent = needsReview ? 'Review previous settings' : 'Undo';
        message.recover.className = needsReview ? 'aff-review-previous' : 'aff-undo';
        message.recover.onclick = onRecover;
        message.dismiss.onclick = () => dismiss('Use Filters to reopen Import & export.');
        element.replaceChildren(message.fragment);
    }

    function showError(message) {
        element.querySelector('strong').textContent = message;
    }

    return { element, showSetup, showImport, showError, dismiss, clear, hasAction, isSetup: () => !!element.querySelector('.aff-later') };
}
