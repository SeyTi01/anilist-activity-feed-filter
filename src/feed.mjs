import { createFilter } from './filter.mjs';
import { FeedLoader } from './loader.mjs';
import { isAllowed } from './routes.mjs';
import { ACTIVITY, FILTERED } from './selectors.mjs';
import { UIHandler } from './ui.mjs';

function changedEntries(feed, records) {
    const entries = new Set();
    for (const { target, addedNodes } of records) {
        if (!feed.contains(target) || !addedNodes.length) continue;
        // AniList sometimes renders markdown after inserting the card.
        const card = target.closest(ACTIVITY);
        if (card && !target.closest('.reply-wrap')) entries.add(card);
        for (const node of addedNodes) {
            if (node.nodeType !== node.ELEMENT_NODE || !feed.contains(node)) continue;
            if (node.matches(ACTIVITY)) entries.add(node);
            node.querySelectorAll(ACTIVITY).forEach(entry => entries.add(entry));
        }
    }
    return entries;
}

export function watchFeed(window, config) {
    const { document } = window;
    const shouldHide = createFilter(config);
    let path, enabled, feed, loader;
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
        if (feed && !isCurrent()) releaseFeed();

        // The observer also runs on non-feed pages. Match each route only once.
        if (path !== window.location.pathname) {
            path = window.location.pathname;
            enabled = isAllowed(path, config.runOn);
        }
        if (!enabled) return;

        let entries;
        if (feed) {
            entries = changedEntries(feed, records);
        } else {
            feed = document.querySelector('.activity-feed');
            if (!feed) return;
            loader = new FeedLoader(feed, config.options.targetLoadCount, ui, isCurrent);
            entries = feed.querySelectorAll(ACTIVITY);
        }

        // AniList keeps references to rendered cards for asynchronous updates.
        for (const entry of entries) entry.toggleAttribute(FILTERED, shouldHide(entry));
        loader.receive(entries);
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
