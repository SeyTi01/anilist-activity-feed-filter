import { createRuleFilter } from './filter.mjs';
import { FeedLoader } from './loader.mjs';
import { currentFeed } from './routes.mjs';
import { ACTIVITY, FILTERED } from './selectors.mjs';
import { effectiveRules } from './settings.mjs';
import { UIHandler } from './ui.mjs';

function affectedEntries(feed, records) {
    const entries = new Set();

    for (const { target, addedNodes } of records) {
        if (!feed.contains(target) || !addedNodes.length) {
            continue;
        }

        const updatedCard = target.closest(ACTIVITY);

        if (updatedCard && !target.closest('.reply-wrap')) {
            entries.add(updatedCard);
        }

        for (const node of addedNodes) {
            if (node.nodeType !== node.ELEMENT_NODE || !feed.contains(node)) {
                continue;
            }

            if (node.matches(ACTIVITY)) {
                entries.add(node);
            }

            node.querySelectorAll(ACTIVITY).forEach(entry => entries.add(entry));
        }
    }

    return entries;
}

export function watchFeed(window, settings) {
    const { document } = window;
    let shouldHide;
    let path;
    let feed;
    let loader;
    const isCurrent = () => path === window.location.pathname && feed?.isConnected;
    const stopLoading = () => loader?.stop();
    const ui = new UIHandler(document, stopLoading);

    function releaseFeed() {
        stopLoading();
        loader = null;
        feed?.querySelectorAll(`[${FILTERED}]`).forEach(entry => entry.removeAttribute(FILTERED));
        feed = null;
    }

    function update(records) {
        if (feed && !isCurrent()) {
            releaseFeed();
        }

        if (path !== window.location.pathname) {
            path = window.location.pathname;
            const name = currentFeed(path);
            const rules = name && effectiveRules(settings, name);

            shouldHide = rules && createRuleFilter(rules);
        }

        if (!shouldHide) {
            return;
        }

        let entries;

        if (feed) {
            entries = affectedEntries(feed, records);
        } else {
            feed = document.querySelector('.activity-feed');

            if (!feed) {
                return;
            }

            loader = new FeedLoader(feed, settings.targetLoadCount, ui, isCurrent);
            entries = feed.querySelectorAll(ACTIVITY);
        }

        // Removing a card breaks AniList’s pending updates to that node.
        for (const entry of entries) {
            entry.toggleAttribute(FILTERED, shouldHide(entry));
        }

        loader.recordEntries(entries);
    }

    const observer = new window.MutationObserver(update);

    observer.observe(document.body, { childList: true, subtree: true });
    const listeners = new window.AbortController();
    const { signal } = listeners;

    document.addEventListener('click', event => loader?.handleClick(event.target), { capture: true, signal });
    window.addEventListener('popstate', () => update([]), { signal });
    window.addEventListener('pagehide', stopLoading, { signal });
    update([]);

    return () => {
        observer.disconnect();
        listeners.abort();
        releaseFeed();
        ui.dispose();
    };
}
