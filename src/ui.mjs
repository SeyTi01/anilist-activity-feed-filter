import { elements } from './editor/controls.mjs';

export function addStyles(document, css) {
    const style = document.createElement('style');

    style.textContent = css;
    document.head.appendChild(style);

    return style;
}

export function createLoadingPrompt(document, onCancel) {
    const { element, button } = elements(document);
    const title = element('strong', '');
    const progress = element('span', '');
    const status = element('div', '', title, progress);
    const panel = element('div', 'aff-loading', status);
    const scroll = button('Scroll down to continue', null, 'aff-scroll');
    let action;

    status.setAttribute('role', 'status');

    function update(visible, target) {
        const text = `${visible} of ${target} found`;

        if (progress.textContent !== text) {
            progress.textContent = text;
        }
    }

    function hide() {
        panel.remove();
        scroll.remove();
        scroll.onclick = null;

        if (action) {
            action.onclick = null;
            action.remove();
            action = null;
        }
    }

    function offerScroll(onScroll) {
        scroll.onclick = onScroll;

        if (onScroll && !scroll.isConnected) {
            panel.append(scroll);
        } else if (!onScroll && scroll.isConnected) {
            if (document.activeElement === scroll) {
                action.focus();
            }

            scroll.remove();
        }
    }

    function show(visible, target, onContinue) {
        update(visible, target);

        if (action && !onContinue && !panel.classList.contains('anilist-feed-limit')) {
            return;
        }

        const focused = action && document.activeElement === action;

        hide();
        panel.classList.toggle('anilist-feed-limit', !!onContinue);
        title.textContent = onContinue ? 'Search limit reached' : 'Searching feed';
        action = onContinue
            ? button('Continue loading', onContinue)
            : button('Cancel', onCancel, 'anilist-feed-cancel', 'Cancel automatic loading');

        panel.append(action);
        document.body.append(panel);

        if (focused) {
            action.focus();
        }
    }

    return { show, update, hide, offerScroll };
}
