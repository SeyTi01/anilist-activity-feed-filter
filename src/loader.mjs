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
    constructor(feed, targetLoadCount, ui, isCurrent, previousTrigger) {
        this.feed = feed;
        this.window = feed.ownerDocument.defaultView;
        this.targetLoadCount = targetLoadCount;
        this.ui = ui;
        this.isCurrent = isCurrent;
        this.trigger = previousTrigger;
        this.switchView();
    }

    switchView() {
        this.stop();
        this.previousTrigger = this.trigger?.isConnected ? this.trigger : null;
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
        this.state = 'ready';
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

        if (trigger !== this.previousTrigger) {
            this.previousTrigger = null;
        }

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

        if (this.state === 'stopped' || !changed) {
            return;
        }

        // The last page and removal of its scroller can arrive in separate updates.
        if (this.state === 'timeout' && arrived) {
            this.lateArrival = true;
        }

        if (this.state === 'cancelled' || this.state === 'timeout') {
            return this.showResult();
        }

        if (this.state === 'limit' || (this.state === 'waiting' && !arrived)) {
            const counts = this.counts();

            if (this.state === 'limit' && (!trigger || counts.visible >= counts.target)) {
                return this.stop('cancelled');
            }

            this.ui.update(counts);
            this.updateScroll();

            return;
        }

        if (!this.entries.size && !this.canStartEmpty()) {
            return this.showResult();
        }

        // Keep the batch eligible for delayed markdown and late pagination controls.
        if (arrived || !this.timer) {
            this.state = 'ready';
            this.ui.offerScroll(null);
            this.window.clearTimeout(this.timer);
            this.timer = this.window.setTimeout(() => this.continueLoading(), BATCH_DELAY_MS);
        }
    }

    canStartEmpty() {
        // A scroller can linger on an empty view, as can the previous view's button.
        return this.trigger !== this.previousTrigger && this.trigger?.matches(LOAD_MORE);
    }

    waitForPage(counts = this.counts()) {
        this.state = 'waiting';
        this.lateArrival = false;
        this.trigger = findLoadTrigger(this.feed);
        this.ui.show(counts);
        this.updateScroll();
        this.window.clearTimeout(this.timer);
        this.timer = this.window.setTimeout(() => this.stop('timeout'), PAGE_TIMEOUT_MS);
    }

    updateScroll() {
        if (this.state !== 'waiting' || !this.isCurrent()) {
            return;
        }

        const offscreen = this.trigger?.getBoundingClientRect().top >= this.window.innerHeight;

        const scroll = () => {
            if (this.state === 'waiting' && this.isCurrent()) {
                findLoadTrigger(this.feed)?.scrollIntoView({ block: 'center' });
            }
        };

        this.ui.offerScroll(offscreen ? scroll : null);
    }

    counts() {
        const loaded = new Set();
        const visible = new Set();
        let allHidden = !!this.entries.size;

        for (const entry of this.entries) {
            const { key, batch } = this.cards.get(entry);

            loaded.add(key);

            if (!entry.hasAttribute(FILTERED)) {
                allHidden = false;

                if (batch === this.batch) {
                    visible.add(key);
                }
            }
        }

        return { total: loaded.size, visible: visible.size, allHidden, target: this.targetLoadCount, newOnly: this.batch > 1 };
    }

    showResult(counts = this.counts()) {
        const ended = !this.trigger;
        const timedOut = this.state === 'timeout' && !(this.lateArrival && ended);
        const canRetry = this.trigger && (this.entries.size || this.canStartEmpty());

        const retry = () => {
            this.state = 'ready';
            this.continueLoading();
        };

        this.ui.showResult(this.feed, counts, {
            timedOut,
            ended,
            retry: timedOut && canRetry ? retry : null,
        });
    }

    continueLoading() {
        this.timer = null;

        if (this.state !== 'ready' || !this.isCurrent()) {
            return this.stop();
        }

        const trigger = findLoadTrigger(this.feed);
        const counts = this.counts();

        this.trigger = trigger;

        if ((!this.entries.size && !this.canStartEmpty()) || counts.visible >= counts.target || !trigger) {
            return this.showResult(counts);
        }

        if (!this.remainingPages) {
            this.state = 'limit';
            this.ui.show(counts, () => {
                this.state = 'ready';
                this.remainingPages = MAX_AUTO_PAGES;
                this.continueLoading();
            });

            return;
        }

        this.remainingPages--;
        this.waitForPage(counts);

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

    stop(state = 'stopped') {
        this.window.clearTimeout(this.timer);
        this.timer = null;
        this.state = state;

        if (state === 'stopped' || !this.isCurrent()) {
            this.ui.hide();
        } else {
            this.showResult();
        }
    }
}
