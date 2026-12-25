import { pruneEntries } from './activities.mjs';
import { createFilterControls } from './controls.mjs';
import { addStyles, createUi } from './dom.mjs';
import feedTemplates from './feed.html';
import { createRuleFilter } from './filter.mjs';
import { FeedLoader, findLoadTrigger } from './loader.mjs';
import { currentFeed } from './routes.mjs';
import { ACTIVITY, FEED, FILTERED, LOAD_MORE, feedHeader, inFeed } from './selectors.mjs';
import { activeRules, shouldRestartFeed } from './settings.mjs';
import styles from './styles.css';
import { createLoadingPrompt } from './ui.mjs';

function visitCards(node, visit) {
    if (node.nodeType !== node.ELEMENT_NODE) {
        return;
    }

    if (node.matches(ACTIVITY)) {
        visit(node);
    }

    node.querySelectorAll(ACTIVITY).forEach(visit);
}

function changedCards(feed, records) {
    const entries = new Set();
    let removed = false;

    for (const { target, addedNodes, removedNodes } of records) {
        if (!feed.contains(target)) {
            continue;
        }

        const element = target.nodeType === target.ELEMENT_NODE ? target : target.parentElement;

        if (element.closest('.reply-wrap, .aff-ui')) {
            continue;
        }

        const card = element.closest(ACTIVITY);

        if (card && inFeed(feed, card)) {
            entries.add(card);
        }

        for (const node of addedNodes) {
            visitCards(node, (entry) => {
                if (inFeed(feed, entry)) {
                    entries.add(entry);
                }
            });
        }

        for (const node of removedNodes) {
            if (node.nodeType !== node.ELEMENT_NODE || node.matches('.aff-ui')) {
                continue;
            }

            // A removed wrapper may already be empty by the time the observer runs.
            if (!card || node.matches(ACTIVITY) || node.querySelector(ACTIVITY)) {
                removed = true;

                break;
            }
        }
    }

    return { entries, removed };
}

export function watchFeed(window, settings, {
    ui = createUi(window.document, feedTemplates),
    onOpen,
    onChange,
    onLeave,
    onResume,
    banner,
    getSetupState,
} = {}) {
    const { document } = window;
    // Hidden cards can outlive a view switch or leave before the next observer callback.
    const marked = new Set();
    let shouldHide;
    let path;
    let feed;
    let controls;
    let style;
    let loader;
    let previousTrigger;
    let toggle;
    let view;
    let paused = false;
    const isCurrent = () => path === window.location.pathname && feed?.isConnected;
    const stopSearch = () => loader?.stop('cancelled');
    const focusControls = () => controls?.focus();
    const prompt = createLoadingPrompt(ui, {
        onStop: stopSearch,
        onPause: togglePause,
        onOpen,
        onChange,
        focusFilters: focusControls,
    });

    const viewObserver = new window.MutationObserver(watchView);

    function watchView() {
        if (!isCurrent()) {
            return;
        }

        const nextToggle = feedHeader(feed, '.feed-type-toggle');

        if (toggle !== nextToggle) {
            viewObserver.disconnect();
            toggle = nextToggle;

            if (toggle) {
                viewObserver.observe(toggle, { attributeFilter: ['class'], subtree: true });
            }
        }

        const selected = toggle?.querySelector(':scope > .active')?.textContent.trim();

        if (selected) {
            if (view && view !== selected) {
                loader?.switchView();
            }

            view = selected;
        }
    }

    function cards() {
        return feed ? Array.from(feed.querySelectorAll(ACTIVITY)).filter(entry => inFeed(feed, entry)) : [];
    }

    function unmark(entry) {
        entry.removeAttribute(FILTERED);
    }

    function stopFiltering() {
        loader?.stop();
        style?.remove();
        style = null;
        loader = null;
        shouldHide = null;
        marked.forEach(unmark);
        marked.clear();
        // A cloned card may already carry a marker before the observer sees it.
        feed?.querySelectorAll(`[${FILTERED}]`).forEach(unmark);
    }

    function filter(entries, removed = false, checkPagination = false) {
        if (!loader) {
            return;
        }

        if (removed) {
            pruneEntries(feed, marked, unmark);
        }

        // Removing a card breaks AniList's pending updates to that node.
        for (const entry of entries) {
            if (entry.toggleAttribute(FILTERED, shouldHide(entry))) {
                marked.add(entry);
            } else {
                marked.delete(entry);
            }
        }

        loader.recordEntries(entries, removed, checkPagination);
    }

    function refreshControls() {
        const rules = feed && settings && activeRules(settings, currentFeed(path));

        controls?.update({ rules, paused });
        controls?.mount(feed);

        return rules;
    }

    function togglePause() {
        paused = !paused;

        if (!paused && onResume) {
            settings = onResume();
        }

        configure();
    }

    function configure() {
        stopFiltering();

        if (!feed) {
            return;
        }

        prompt.clearResults(feed);
        const rules = refreshControls();

        watchView();

        if (rules && !paused) {
            shouldHide = createRuleFilter(rules);
            style = addStyles(document, styles);
            loader = new FeedLoader(feed, settings.targetLoadCount, prompt, isCurrent, previousTrigger);
            filter(cards());
        }

        previousTrigger = null;
    }

    function releaseFeed(leaving) {
        // The feed can disappear for a render while its adjacent scroller stays mounted.
        previousTrigger = !leaving && loader?.trigger?.isConnected ? loader.trigger : null;

        if (leaving) {
            onLeave?.();
            paused = false;
        }

        viewObserver.disconnect();
        toggle = null;
        view = null;
        controls?.dispose();
        controls = null;
        stopFiltering();
        feed = null;
    }

    function replaceFeed(nextPath, next) {
        const leaving = path !== nextPath;
        const restoreFocus = !leaving && prompt.hasFocus(next);

        if (feed || (path && leaving)) {
            releaseFeed(leaving);
        }

        path = nextPath;
        feed = next;

        if (feed && onOpen) {
            controls = createFilterControls(ui, {
                onOpen,
                banner,
                getSetupState,
                onPause: togglePause,
            });
        }

        configure();

        if (restoreFocus) {
            focusControls();
        }

        onChange?.();
    }

    function update(records) {
        const nextPath = window.location.pathname;
        const next = currentFeed(nextPath) ? document.querySelector(FEED) : null;

        if (path !== nextPath || feed !== next) {
            return replaceFeed(nextPath, next);
        }

        if (!feed) {
            if (!previousTrigger?.isConnected) {
                previousTrigger = null;
            }

            return;
        }

        const structureChanged = records.some(({ target }) => target === feed || target === feed.parentElement);

        if (structureChanged || records.some(({ target }) => target.closest?.('.section-header'))) {
            controls?.mount(feed);
            watchView();
        }

        // A scroller can appear or disappear independently of the cards it loads.
        const checkPagination = structureChanged || records.some(({ target }) => {
            const scroller = target.closest?.('.scroller');

            return scroller && (scroller.parentElement === feed || scroller === feed.nextElementSibling);
        });

        const { entries, removed } = changedCards(feed, records);

        if (entries.size || removed || checkPagination) {
            filter(entries, removed, checkPagination);
            onChange?.();
        }
    }

    const observer = new window.MutationObserver(update);

    observer.observe(document.body, {
        childList: true,
        characterData: true,
        attributeFilter: ['src', 'srcset', 'sizes', 'href', 'data-activity-id', 'id'],
        subtree: true,
    });

    const listeners = new window.AbortController();
    const { signal } = listeners;

    document.addEventListener('click', event => loader?.handleClick(event.target), { capture: true, signal });

    document.addEventListener('load', ({ target }) => {
        const card = target.matches?.('img') && target.closest(ACTIVITY);

        if (isCurrent() && card && inFeed(feed, card) && !target.closest('.reply-wrap')) {
            filter([card]);
            onChange?.();
        }
    }, { capture: true, signal });

    const navigate = () => update([]);
    const updateScroll = () => loader?.updateScroll();

    window.addEventListener('scroll', updateScroll, { passive: true, signal });
    window.addEventListener('resize', updateScroll, { signal });
    window.addEventListener('popstate', navigate, { signal });
    window.navigation?.addEventListener('currententrychange', navigate, { signal });
    window.addEventListener('pagehide', () => loader?.stop(), { signal });
    update([]);

    return {
        cards,
        canLoadMore(hasCards = !!cards().length) {
            const trigger = feed && findLoadTrigger(feed);

            return !!trigger && (hasCards || trigger.matches(LOAD_MORE));
        },
        isPaused: () => paused,
        isSearching: prompt.isSearching,
        stopSearch,
        refreshControls,
        focusControls,
        announce: message => controls?.announce(message),
        apply(verified) {
            const restart = shouldRestartFeed(settings, verified, currentFeed(path), { paused, searching: prompt.isSearching() });

            settings = verified;

            if (restart) {
                paused = false;
                configure();
            } else {
                refreshControls();
            }
        },
        dispose() {
            observer.disconnect();
            listeners.abort();
            releaseFeed(true);
        },
    };
}
