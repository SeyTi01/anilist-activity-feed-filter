import { createFilterControls } from './editor/controls.mjs';
import { createRuleFilter } from './filter.mjs';
import { FeedLoader, findLoadTrigger } from './loader.mjs';
import { currentFeed } from './routes.mjs';
import { ACTIVITY, FILTERED } from './selectors.mjs';
import { effectiveRules } from './settings.mjs';
import styles from './styles.css';
import { addStyles, createLoadingPrompt } from './ui.mjs';

function inFeed(feed, card) {
    return card.closest('.activity-feed') === feed && !card.closest('.reply-wrap');
}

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

        if (element.closest('.reply-wrap, .aff-controls')) {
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
            visitCards(node, (entry) => {
                if (!inFeed(feed, entry)) {
                    entry.removeAttribute(FILTERED);
                    removed = true;
                }
            });
        }
    }

    return { entries, removed };
}

export function watchFeed(window, settings, { onOpen, onChange, onLeave, banner } = {}) {
    const { document } = window;
    let shouldHide;
    let path;
    let feed;
    let controls;
    let style;
    let loader;
    let paused = false;
    const isCurrent = () => path === window.location.pathname && feed?.isConnected;
    const stopLoading = () => loader?.stop();
    const prompt = createLoadingPrompt(document, stopLoading);

    function cards() {
        return feed ? Array.from(feed.querySelectorAll(ACTIVITY)).filter(entry => inFeed(feed, entry)) : [];
    }

    function stopFiltering() {
        stopLoading();
        style?.remove();
        style = null;
        loader = null;
        shouldHide = null;
        feed?.querySelectorAll(`[${FILTERED}]`).forEach(entry => entry.removeAttribute(FILTERED));
    }

    function filter(entries, removed = false) {
        if (loader) {
            // Removing a card breaks AniList's pending updates to that node.
            for (const entry of entries) {
                entry.toggleAttribute(FILTERED, shouldHide(entry));
            }

            loader.recordEntries(entries, removed);
        }
    }

    function configure() {
        stopFiltering();

        if (!feed) {
            return;
        }

        const rules = settings && effectiveRules(settings, currentFeed(path));

        controls?.update({ rules, paused });
        controls?.mount(feed);

        if (rules && !paused) {
            shouldHide = createRuleFilter(rules);
            style = addStyles(document, styles);
            loader = new FeedLoader(feed, settings.targetLoadCount, prompt, isCurrent);
            filter(cards());
        }
    }

    function releaseFeed() {
        onLeave?.();
        controls?.dispose();
        controls = null;
        stopFiltering();
        feed = null;
        paused = false;
    }

    function update(records) {
        const nextPath = window.location.pathname;
        const next = currentFeed(nextPath) ? document.querySelector('.activity-feed') : null;

        if (path !== nextPath || feed !== next) {
            if (feed || (path && path !== nextPath)) {
                releaseFeed();
            }

            path = nextPath;
            feed = next;

            if (feed && onOpen) {
                controls = createFilterControls(document, {
                    onOpen,
                    banner,
                    onPause() {
                        paused = !paused;
                        configure();
                    },
                });
            }

            configure();
            onChange?.();

            return;
        }

        if (!feed) {
            return;
        }

        controls?.mount(feed);
        const { entries, removed } = changedCards(feed, records);

        filter(entries, removed);

        // A scroller can appear or disappear independently of the cards it loads.
        if (entries.size || removed || records.some(({ target }) => target === feed || target === feed.parentElement)) {
            onChange?.();
        }
    }

    const observer = new window.MutationObserver(update);

    observer.observe(document.body, {
        childList: true,
        characterData: true,
        attributeFilter: ['src'],
        subtree: true,
    });

    const listeners = new window.AbortController();
    const { signal } = listeners;

    document.addEventListener('click', event => loader?.handleClick(event.target), { capture: true, signal });
    const navigate = () => update([]);

    window.addEventListener('popstate', navigate, { signal });
    window.navigation?.addEventListener('currententrychange', navigate, { signal });
    window.addEventListener('pagehide', stopLoading, { signal });
    update([]);

    return {
        cards,
        canLoadMore: () => !!feed && !!findLoadTrigger(feed),
        apply(verified) {
            settings = verified;
            paused = false;
            configure();
        },
        dispose() {
            observer.disconnect();
            listeners.abort();
            releaseFeed();
        },
    };
}
