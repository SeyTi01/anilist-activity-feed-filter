import { createFilterControls } from './editor/controls.mjs';
import { createRuleFilter } from './filter.mjs';
import { FeedLoader, findLoadTrigger } from './loader.mjs';
import { currentFeed } from './routes.mjs';
import { ACTIVITY, FILTERED } from './selectors.mjs';
import { activeRules } from './settings.mjs';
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
        } else if (removedNodes.length) {
            // A removed wrapper may already be empty by the time the observer runs.
            removed = true;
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

export function watchFeed(window, settings, { onOpen, onChange, onLeave, onResume, banner } = {}) {
    const { document } = window;
    let shouldHide;
    let path;
    let feed;
    let controls;
    let style;
    let loader;
    let toggle;
    let view;
    let paused = false;
    const isCurrent = () => path === window.location.pathname && feed?.isConnected;
    const stopLoading = () => loader?.stop();
    const prompt = createLoadingPrompt(document, stopLoading);
    const viewObserver = new window.MutationObserver(watchView);

    function watchView() {
        if (!isCurrent()) {
            return;
        }

        if (!toggle?.isConnected) {
            viewObserver.disconnect();
            toggle = feed.querySelector(':scope > .section-header .feed-type-toggle')
                || feed.parentElement.querySelector(':scope > .section-header .feed-type-toggle');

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

    function stopFiltering() {
        stopLoading();
        style?.remove();
        style = null;
        loader = null;
        shouldHide = null;
        feed?.querySelectorAll(`[${FILTERED}]`).forEach(entry => entry.removeAttribute(FILTERED));
    }

    function filter(entries, removed = false, checkPagination = false) {
        if (loader) {
            // Removing a card breaks AniList's pending updates to that node.
            for (const entry of entries) {
                entry.toggleAttribute(FILTERED, shouldHide(entry));
            }

            loader.recordEntries(entries, removed, checkPagination);
        }
    }

    function configure() {
        stopFiltering();

        if (!feed) {
            return;
        }

        const rules = settings && activeRules(settings, currentFeed(path));

        controls?.update({ rules, paused });
        controls?.mount(feed);
        watchView();

        if (rules && !paused) {
            shouldHide = createRuleFilter(rules);
            style = addStyles(document, styles);
            loader = new FeedLoader(feed, settings.targetLoadCount, prompt, isCurrent);
            filter(cards());
        }
    }

    function releaseFeed(leaving) {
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

    function update(records) {
        const nextPath = window.location.pathname;
        const next = currentFeed(nextPath) ? document.querySelector('.activity-feed') : null;

        if (path !== nextPath || feed !== next) {
            if (feed || (path && path !== nextPath)) {
                releaseFeed(path !== nextPath);
            }

            path = nextPath;
            feed = next;

            if (feed && onOpen) {
                controls = createFilterControls(document, {
                    onOpen,
                    banner,
                    onPause() {
                        paused = !paused;

                        if (!paused && onResume) {
                            settings = onResume();
                        }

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
            releaseFeed(true);
        },
    };
}
