import { FILTERED, LOAD_MORE } from './selectors.mjs';

const MAX_AUTO_PAGES = 10;
const PAGE_TIMEOUT_MS = 15000;
const BATCH_DELAY_MS = 150;

function findLoadControls(feed) {
    const adjacent = feed.nextElementSibling;
    const scroller = feed.querySelector(':scope > .scroller')
        || (adjacent?.matches('.scroller') ? adjacent : null);
    const button = scroller?.querySelector(LOAD_MORE) || feed.querySelector(':scope > .load-more');

    return { scroller, button };
}

export class FeedLoader {
    constructor(feed, targetLoadCount, ui, isCurrent) {
        this.feed = feed;
        this.window = feed.ownerDocument.defaultView;
        this.targetLoadCount = targetLoadCount;
        this.ui = ui;
        this.isCurrent = isCurrent;
        this.seenInFeed = new WeakSet();
        this.startBatch();
    }

    startBatch() {
        this.batch = new Set();
        this.remainingPages = MAX_AUTO_PAGES;
    }

    handleClick(target) {
        const button = target.closest?.(LOAD_MORE);

        if (!button || this.autoClick || !this.isCurrent() || button !== findLoadControls(this.feed).button) {
            return;
        }

        this.startBatch();
        this.waitForPage();
    }

    recordEntries(entries) {
        const previousSize = this.batch?.size;

        for (const entry of entries) {
            if (this.seenInFeed.has(entry)) {
                continue;
            }

            this.seenInFeed.add(entry);
            this.batch?.add(entry);
        }

        if (this.batch && this.batch.size > previousSize) {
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
            if (this.feed.contains(entry) && !entry.hasAttribute(FILTERED)) {
                visible++;
            }

            if (visible >= this.targetLoadCount) {
                return true;
            }
        }

        return false;
    }

    continueLoading() {
        if (!this.isCurrent() || !this.remainingPages || this.reachedTarget()) {
            return this.stop();
        }

        const { scroller, button } = findLoadControls(this.feed);

        if (!button && !scroller) {
            return this.stop();
        }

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
