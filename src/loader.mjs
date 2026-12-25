import { ACTIVITY, FILTERED, LOAD_MORE } from './selectors.mjs';

const MAX_AUTO_PAGES = 10;
const PAGE_TIMEOUT_MS = 15000;
const BATCH_DELAY_MS = 150;
const activityIds = new WeakMap();

export function findLoadTrigger(feed) {
    const adjacent = feed.nextElementSibling;
    const scroller = feed.querySelector(':scope > .scroller')
        || (adjacent?.matches('.scroller') ? adjacent : null);

    const button = scroller?.querySelector(LOAD_MORE) || feed.querySelector(':scope > .load-more');

    return button || scroller;
}

function activityId(entry) {
    const id = entry.dataset.activityId || /^activity-(\d+)$/.exec(entry.id)?.[1];

    if (id && /^\d+$/.test(id)) {
        return id;
    }

    for (const link of entry.querySelectorAll('a[href*="/activity/"]')) {
        if (link.closest('.markdown, .reply-wrap') || link.closest(ACTIVITY) !== entry || link.origin !== entry.ownerDocument.location.origin) {
            continue;
        }

        const match = /^\/activity\/(\d+)\/?$/.exec(link.pathname);

        if (match) {
            return match[1];
        }
    }
}

export function activityKey(entry) {
    const id = activityId(entry);

    // AniList moves the permalink out of the card while its dropdown is open.
    if (id) {
        activityIds.set(entry, id);
    }

    return id ?? activityIds.get(entry) ?? entry;
}

export class FeedLoader {
    constructor(feed, targetLoadCount, ui, isCurrent) {
        this.feed = feed;
        this.window = feed.ownerDocument.defaultView;
        this.targetLoadCount = targetLoadCount;
        this.ui = ui;
        this.isCurrent = isCurrent;
        this.switchView();
    }

    switchView() {
        this.stop();
        this.trigger = undefined;
        this.previousView = this.cards;
        this.entries = new Set();
        this.cards = new WeakMap();
        this.firstBatch = new Map();
        this.batch = 0;
        this.startBatch();
    }

    startBatch() {
        this.batch++;
        this.remainingPages = MAX_AUTO_PAGES;
        this.stopped = false;
        this.paused = false;
        this.waitingForPage = false;
    }

    handleClick(target) {
        const button = target.closest?.(LOAD_MORE);

        if (!button || this.autoClick || !this.isCurrent() || button !== findLoadTrigger(this.feed)) {
            return;
        }

        this.startBatch();
        this.waitForPage();
    }

    recordCard(entry) {
        // AniList switches the active tab before clearing the previous page.
        const stale = this.previousView?.get(entry);
        const key = activityKey(entry);

        if (stale && (stale.key === key || stale.key === entry)) {
            return false;
        }

        const previous = this.cards.get(entry);
        const fresh = !previous || (previous.key !== entry && previous.key !== key);
        const known = this.firstBatch.get(key);
        const batch = known ?? (fresh ? this.batch : previous.batch);

        if (key !== entry) {
            this.firstBatch.set(key, batch);
        }

        this.cards.set(entry, { key, batch });
        this.previousView?.delete(entry);
        this.entries.add(entry);

        return fresh && known === undefined;
    }

    recordEntries(entries, removed, checkPagination) {
        const trigger = checkPagination || this.trigger === undefined ? findLoadTrigger(this.feed) : this.trigger;
        let changed = removed || this.trigger !== trigger;
        let arrived = false;

        this.trigger = trigger;

        if (removed) {
            for (const entry of this.entries) {
                if (!this.feed.contains(entry)) {
                    entry.removeAttribute(FILTERED);
                    this.entries.delete(entry);
                }
            }
        }

        for (const entry of entries) {
            changed = true;

            if (this.recordCard(entry)) {
                arrived = true;
            }
        }

        if (this.stopped || !changed) {
            return;
        }

        if (this.paused || (this.waitingForPage && !arrived)) {
            const visible = this.visibleCount();

            if (this.paused && (!trigger || visible >= this.targetLoadCount)) {
                return this.stop();
            }

            this.ui.update(visible, this.targetLoadCount);
            this.updateScroll();

            return;
        }

        // Keep the batch eligible for delayed markdown and late pagination controls.
        if (this.entries.size && (arrived || !this.timer)) {
            this.waitingForPage = false;
            this.ui.offerScroll(null);
            this.window.clearTimeout(this.timer);
            this.timer = this.window.setTimeout(() => this.continueLoading(), BATCH_DELAY_MS);
        }
    }

    waitForPage(visible = 0) {
        this.waitingForPage = true;
        this.trigger = findLoadTrigger(this.feed);
        this.ui.show(visible, this.targetLoadCount);
        this.updateScroll();
        this.window.clearTimeout(this.timer);
        this.timer = this.window.setTimeout(() => this.stop(), PAGE_TIMEOUT_MS);
    }

    updateScroll() {
        if (!this.waitingForPage || !this.isCurrent()) {
            return;
        }

        const offscreen = this.trigger?.getBoundingClientRect().top >= this.window.innerHeight;

        const scroll = () => {
            if (this.waitingForPage && this.isCurrent()) {
                findLoadTrigger(this.feed)?.scrollIntoView({ block: 'center' });
            }
        };

        this.ui.offerScroll(offscreen ? scroll : null);
    }

    visibleCount() {
        const visible = new Set();

        for (const entry of this.entries) {
            const { key, batch } = this.cards.get(entry);

            if (batch === this.batch && !entry.hasAttribute(FILTERED)) {
                visible.add(key);
            }

            if (visible.size >= this.targetLoadCount) {
                break;
            }
        }

        return visible.size;
    }

    continueLoading() {
        this.timer = null;

        if (this.stopped || !this.isCurrent()) {
            return this.stop();
        }

        const visible = this.visibleCount();
        const trigger = findLoadTrigger(this.feed);

        if (!this.entries.size || visible >= this.targetLoadCount || !trigger) {
            return this.ui.hide();
        }

        if (!this.remainingPages) {
            this.paused = true;
            this.ui.show(visible, this.targetLoadCount, () => {
                this.paused = false;
                this.remainingPages = MAX_AUTO_PAGES;
                this.continueLoading();
            });

            return;
        }

        this.remainingPages--;
        this.waitForPage(visible);

        if (!trigger.matches(LOAD_MORE)) {
            // Between Load More buttons AniList waits for a scroll event.
            this.window.dispatchEvent(new this.window.Event('scroll'));

            return;
        }

        this.autoClick = true;

        try {
            trigger.click();
        } finally {
            this.autoClick = false;
        }
    }

    stop() {
        this.window.clearTimeout(this.timer);
        this.timer = null;
        this.stopped = true;
        this.paused = false;
        this.waitingForPage = false;
        this.ui.hide();
    }
}
