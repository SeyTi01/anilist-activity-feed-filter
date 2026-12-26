import { showText } from './dom.mjs';

const SEARCH_PROMPT_DELAY_MS = 1000;

function progressText({ visible, target, newOnly }) {
    return `${visible} of ${target} found · ${newOnly ? 'new' : 'total'} activities`;
}

function mountedResults(feed) {
    const previous = feed.previousElementSibling;
    const results = Array.from(feed.children).filter(child => child.matches('.aff-feed-status'));

    if (previous?.matches('.aff-feed-status')) {
        results.push(previous);
    }

    return results;
}

function clearResults(feed) {
    for (const result of mountedResults(feed)) {
        result.remove();
    }
}

function mountResult(feed, notice, atEnd) {
    if (atEnd) {
        const scroller = feed.querySelector(':scope > .scroller, :scope > .load-more');

        if (scroller && scroller.previousElementSibling !== notice) {
            scroller.before(notice);
        } else if (!scroller && feed.lastElementChild !== notice) {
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

function resultMessage(counts, { timedOut, ended }) {
    const { total, allHidden, visible, target } = counts;
    const hidden = total === 1 ? 'The only loaded activity is hidden' : `All ${total} loaded activities hidden`;

    if (timedOut && visible < target) {
        return { label: 'Loading timed out', description: allHidden ? hidden : progressText(counts) };
    }

    if (!total) {
        return { label: 'Waiting for activities' };
    }

    if (allHidden) {
        return { label: hidden, description: ended ? 'No more results' : '' };
    }

    if (ended && visible < target) {
        return { label: 'No more results', description: progressText(counts) };
    }
}

function promptActions(container, templates, restoreFocus) {
    const active = new Map();

    function remove(name) {
        const button = active.get(name);

        button.onclick = null;
        button.remove();
        active.delete(name);
    }

    function set(name, onClick) {
        const current = active.get(name);

        if (onClick) {
            const button = current ?? templates[name].cloneNode(true);

            button.onclick = onClick;

            if (!current) {
                active.set(name, button);
                container.append(button);
            }

            return button;
        }

        if (current) {
            if (container.ownerDocument.activeElement === current) {
                restoreFocus?.();
            }

            remove(name);
        }
    }

    function clear() {
        for (const name of active.keys()) {
            remove(name);
        }

        container.remove();
    }

    return { set, clear };
}

export function createLoadingPrompt({ document, view }, { onStop, onPause, onOpen, onChange, focusFilters }) {
    const window = document.defaultView;
    let revealTimer;
    const { root: panel, title, progress } = view('loading');
    const { root: notice, heading, detail } = view('feed-status');
    const results = promptActions(notice, view('result-actions'), focusFilters);
    const search = promptActions(panel, view('search-actions'), () => {
        panel.querySelector('button').focus({ preventScroll: true });
    });

    function update(counts) {
        showText(progress, progressText(counts));
    }

    function hasFocus(replacement) {
        const focused = document.activeElement;

        return panel.contains(focused) || notice.contains(focused)
            || (!!replacement && mountedResults(replacement).some(result => result.contains(focused)));
    }

    function hide() {
        const focused = hasFocus();
        const searching = panel.isConnected;

        window.clearTimeout(revealTimer);
        search.clear();
        results.clear();

        if (focused) {
            focusFilters?.();
        }

        if (searching) {
            onChange?.();
        }
    }

    function offerScroll(onScroll) {
        search.set('scroll', onScroll);
    }

    function show(counts, onContinue) {
        update(counts);

        if (panel.isConnected && !onContinue && !panel.classList.contains('anilist-feed-limit')) {
            return;
        }

        const focused = hasFocus();

        window.clearTimeout(revealTimer);
        panel.hidden = !panel.isConnected && !onContinue && !focused;

        if (panel.hidden) {
            revealTimer = window.setTimeout(() => {
                panel.hidden = false;
            }, SEARCH_PROMPT_DELAY_MS);
        }

        results.clear();
        search.clear();
        panel.classList.toggle('anilist-feed-limit', !!onContinue);
        title.textContent = onContinue ? 'Search limit reached' : 'Searching feed';
        const action = onContinue ? search.set('more', onContinue) : search.set('stop', onStop);

        if (onContinue) {
            search.set('dismiss', onStop);
        }

        document.body.append(panel);

        if (focused) {
            action.focus({ preventScroll: true });
        }

        onChange?.();
    }

    function showResult(feed, counts, state) {
        const message = resultMessage(counts, state);

        if (!message) {
            return hide();
        }

        if (panel.isConnected) {
            hide();
        }

        showText(heading, message.label);
        showText(detail, message.description ?? '');
        results.set('retry', state.retry);
        results.set('pause', counts.allHidden && onPause);
        results.set('edit', (counts.total || state.timedOut) && onOpen);
        mountResult(feed, notice, counts.newOnly && counts.total && !counts.allHidden);
    }

    return { show, update, hide, offerScroll, showResult, clearResults, hasFocus, isSearching: () => panel.isConnected };
}
