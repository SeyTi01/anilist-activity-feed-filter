import { FILTERED, LOAD_MORE } from './selectors.mjs';

const MAX_AUTO_PAGES = 10;
const PAGE_TIMEOUT_MS = 15000;
const BATCH_DELAY_MS = 150;

export function findLoadTrigger(feed) {
    const adjacent = feed.nextElementSibling;
    const scroller = feed.querySelector(':scope > .scroller')
        || (adjacent?.matches('.scroller') ? adjacent : null);

    const button = scroller?.querySelector(LOAD_MORE) || feed.querySelector(':scope > .load-more');

    return button || scroller;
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
        this.batch = [];
        this.remainingPages = MAX_AUTO_PAGES;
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

    recordEntries(entries, removed) {
        const previousSize = this.batch?.length;

        // AniList can replace all the cards while keeping the feed container.
        if (this.paused && !this.batch.some(entry => this.feed.contains(entry))) {
            this.stop();
        }

        for (const entry of entries) {
            if (this.seenInFeed.has(entry)) {
                continue;
            }

            this.seenInFeed.add(entry);
            this.batch?.push(entry);
        }

        if (this.paused && !findLoadTrigger(this.feed)) {
            this.stop();
        } else if (!this.paused && this.batch && this.batch.length > previousSize) {
            this.waitingForPage = false;
            this.window.clearTimeout(this.timer);
            this.timer = this.window.setTimeout(() => this.continueLoading(), BATCH_DELAY_MS);
        } else if ((this.paused || this.waitingForPage) && (entries.size || removed)) {
            // A card can briefly match while AniList redraws it. Let any pending page settle first.
            const visible = this.visibleCount();

            if (this.paused && visible >= this.targetLoadCount) {
                this.stop();
            } else {
                this.ui.update(visible, this.targetLoadCount);
            }
        }
    }

    waitForPage(visible = 0) {
        this.waitingForPage = true;
        this.ui.show(visible, this.targetLoadCount);
        this.window.clearTimeout(this.timer);
        this.timer = this.window.setTimeout(() => this.stop(), PAGE_TIMEOUT_MS);
    }

    visibleCount() {
        let visible = 0;

        for (const entry of this.batch) {
            if (this.feed.contains(entry) && !entry.hasAttribute(FILTERED)) {
                visible++;
            }

            if (visible >= this.targetLoadCount) {
                break;
            }
        }

        return visible;
    }

    continueLoading() {
        if (!this.isCurrent()) {
            return this.stop();
        }

        const visible = this.visibleCount();

        if (visible >= this.targetLoadCount) {
            return this.stop();
        }

        const trigger = findLoadTrigger(this.feed);

        if (!trigger) {
            return this.stop();
        }

        if (!this.remainingPages) {
            this.timer = null;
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
        this.batch = null;
        this.paused = false;
        this.waitingForPage = false;
        this.ui.hide();
    }
}
