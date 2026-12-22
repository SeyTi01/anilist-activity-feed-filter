import { FILTERED, LOAD_MORE } from './selectors.mjs';

const MAX_AUTO_PAGES = 10;
const PAGE_TIMEOUT_MS = 15000;
const BATCH_DELAY_MS = 150;

function controls(feed) {
    // Media pages nest the scroller. Home and profiles place it beside the feed.
    const sibling = feed.nextElementSibling;
    const scroller = feed.querySelector(':scope > .scroller')
        || (sibling?.matches('.scroller') ? sibling : null);
    const button = scroller?.querySelector(LOAD_MORE) || feed.querySelector(':scope > .load-more');
    return { scroller, button };
}

export class FeedLoader {
    constructor(feed, target, ui, isCurrent) {
        this.feed = feed;
        this.window = feed.ownerDocument.defaultView;
        this.target = target;
        this.ui = ui;
        this.isCurrent = isCurrent;
        this.seen = new WeakSet();
        // The first page is already in flight. Only a manual click can restart a stopped batch.
        this.startBatch();
    }

    startBatch() {
        this.batch = new Set();
        this.remainingPages = MAX_AUTO_PAGES;
    }

    handleClick(target) {
        const button = target.closest?.(LOAD_MORE);
        if (!button || this.autoClick || !this.isCurrent() || button !== controls(this.feed).button) return;
        this.startBatch();
        this.waitForPage();
    }

    receive(entries) {
        // Count each card once per feed, including cards seen while loading was stopped.
        let receivedPage = false;
        for (const entry of entries) {
            if (this.seen.has(entry)) continue;
            this.seen.add(entry);
            this.batch?.add(entry);
            receivedPage = true;
        }
        // Delayed markdown and unrelated mutations must never acknowledge a page.
        if (receivedPage && this.batch) {
            this.window.clearTimeout(this.timer);
            this.timer = this.window.setTimeout(() => this.continueLoading(), BATCH_DELAY_MS);
        }
    }

    waitForPage() {
        this.ui.showCancelButton();
        this.window.clearTimeout(this.timer);
        this.timer = this.window.setTimeout(() => this.stop(), PAGE_TIMEOUT_MS);
    }

    reachedTarget() {
        let visible = 0;
        for (const entry of this.batch) {
            if (this.feed.contains(entry) && !entry.hasAttribute(FILTERED)) visible++;
            if (visible >= this.target) return true;
        }
        return false;
    }

    continueLoading() {
        if (!this.isCurrent() || !this.remainingPages || this.reachedTarget()) return this.stop();

        const { scroller, button } = controls(this.feed);
        if (!button && !scroller) return this.stop();
        this.remainingPages--;
        this.waitForPage();
        if (!button) {
            // Between Load More buttons AniList waits for a scroll event.
            this.window.dispatchEvent(new this.window.Event('scroll'));
            return;
        }

        this.autoClick = true;
        try {
            button.click();
        } finally {
            this.autoClick = false;
        }
    }

    stop() {
        this.window.clearTimeout(this.timer);
        this.timer = null;
        this.batch = null;
        this.ui.hideCancelButton();
    }
}
