import { elements } from './editor/controls.mjs';

export function addStyles(document, css) {
    const style = document.createElement('style');

    style.textContent = css;
    document.head.appendChild(style);

    return style;
}

function progressText({ visible, target, newOnly }) {
    return `${visible} of ${target} found · ${newOnly ? 'new' : 'total'} activities`;
}

function mountResult(feed, notice, atEnd) {
    if (atEnd) {
        const scroller = feed.querySelector(':scope > .scroller, :scope > .load-more');

        if (scroller && scroller.previousElementSibling !== notice) {
            scroller.before(notice);
        } else if (!scroller && feed.lastElementChild !== notice) {
            // AniList also places scrollers immediately after the feed.
            feed.append(notice);
        }

        return;
    }

    const header = feed.querySelector(':scope > .section-header');

    if (header && header.nextElementSibling !== notice) {
        header.after(notice);
    } else if (!header && feed.previousElementSibling !== notice) {
        feed.before(notice);
    }
}

export function createLoadingPrompt(document, { onStop, onPause, onOpen, onChange }) {
    const { element, button } = elements(document);
    const title = element('strong', '');
    const progress = element('span', '');
    const status = element('div', '', title, progress);
    const panel = element('div', 'aff-loading', status);
    const scroll = button('Scroll down to continue', null, 'aff-scroll');
    const heading = element('strong', '');
    const detail = element('span', '');
    const result = element('div', '', heading, detail);
    const notice = element('div', 'aff-feed-status', result);

    status.setAttribute('role', 'status');
    result.setAttribute('role', 'status');

    function update(counts) {
        const text = progressText(counts);

        if (progress.textContent !== text) {
            progress.textContent = text;
        }
    }

    function clear(container) {
        for (const control of container.querySelectorAll('button')) {
            control.onclick = null;
            control.remove();
        }

        container.remove();
    }

    function hide() {
        const focused = panel.contains(document.activeElement) || notice.contains(document.activeElement);
        const searching = panel.isConnected;

        clear(panel);
        clear(notice);

        if (focused) {
            document.querySelector('.aff-open')?.focus({ preventScroll: true });
        }

        if (searching) {
            onChange?.();
        }
    }

    function offerScroll(onScroll) {
        scroll.onclick = onScroll;

        if (onScroll && !scroll.isConnected) {
            panel.append(scroll);
        } else if (!onScroll && scroll.isConnected) {
            if (document.activeElement === scroll) {
                panel.querySelector('button').focus({ preventScroll: true });
            }

            scroll.remove();
        }
    }

    function show(counts, onContinue) {
        update(counts);

        if (panel.isConnected && !onContinue && !panel.classList.contains('anilist-feed-limit')) {
            return;
        }

        const focused = panel.contains(document.activeElement) || notice.contains(document.activeElement);
        const action = onContinue
            ? button('Continue loading', onContinue)
            : button('Stop search', onStop, 'anilist-feed-cancel');

        clear(notice);
        clear(panel);
        panel.classList.toggle('anilist-feed-limit', !!onContinue);
        title.textContent = onContinue ? 'Search limit reached' : 'Searching feed';
        panel.append(action);

        if (onContinue) {
            panel.append(button('Dismiss', onStop, 'aff-dismiss-search'));
        }

        document.body.append(panel);

        if (focused) {
            action.focus({ preventScroll: true });
        }

        onChange?.();
    }

    function resultAction(className, label, onClick) {
        const control = notice.querySelector('.' + className);

        if (control && !onClick) {
            if (document.activeElement === control) {
                document.querySelector('.aff-open')?.focus({ preventScroll: true });
            }

            control.onclick = null;
            control.remove();
        } else if (!control && onClick) {
            notice.append(button(label, onClick, className));
        }
    }

    function showResult(feed, counts, { timedOut, ended, retry }) {
        const { total, allHidden, visible, target } = counts;
        const hidden = total === 1 ? 'The only loaded activity is hidden' : `All ${total} loaded activities hidden`;
        let label;
        let description = '';

        if (timedOut && visible < target) {
            label = 'Loading timed out';
            description = allHidden ? hidden : progressText(counts);
        } else if (!total) {
            label = 'Waiting for activities';
        } else if (allHidden) {
            label = hidden;
            description = ended ? 'No more results' : '';
        } else if (ended && visible < target) {
            label = 'No more results';
            description = progressText(counts);
        } else {
            return hide();
        }

        if (panel.isConnected) {
            hide();
        }

        if (heading.textContent !== label) {
            heading.textContent = label;
        }

        if (detail.textContent !== description) {
            detail.textContent = description;
        }

        resultAction('aff-retry', 'Retry', retry);
        resultAction('aff-pause-filters', 'Pause', allHidden && onPause);
        resultAction('aff-edit-filters', 'Edit filters', (total || timedOut) && onOpen);
        mountResult(feed, notice, counts.newOnly && total && !allHidden);
    }

    return { show, update, hide, offerScroll, showResult, isSearching: () => panel.isConnected };
}
