import { ActivityBatches } from './activities.mjs';
import { LOAD_MORE } from './selectors.mjs';

export { activityKey } from './activities.mjs';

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
        this.activities = new ActivityBatches(this.activities);
        this.startBatch();
    }

    startBatch() {
        this.activities.startBatch();
        this.remainingPages = MAX_AUTO_PAGES;
        this.state = 'ready';
    }

    handleClick(target) {
        const button = target.closest?.(LOAD_MORE);

        if (!button || this.autoClick || !this.isCurrent() || button !== findLoadTrigger(this.feed)) {
            return;
        }

        this.startBatch();
        this.waitForPage(button);
    }

    recordEntries(entries, removed, checkPagination) {
        const trigger = checkPagination || this.trigger === undefined ? findLoadTrigger(this.feed) : this.trigger;
        const paginationChanged = trigger !== this.trigger;
        const { changed, arrived } = this.activities.update(this.feed, entries, removed);

        this.trigger = trigger;

        if (trigger !== this.previousTrigger) {
            this.previousTrigger = null;
        }

        if (this.state === 'stopped' || (!changed && !paginationChanged)) {
            return;
        }

        if (this.state === 'cancelled' || this.state === 'timeout') {
            return this.showResult();
        }

        const pending = this.state === 'waiting' || this.state === 'settling';

        if (this.state === 'limit' || (pending && !this.activities.hasResponse)) {
            const counts = this.counts();

            if (this.state === 'limit' && (!trigger || counts.visible >= counts.target)) {
                return this.stop('cancelled');
            }

            this.ui.update(counts);

            // A late ID can reveal that the apparent page was just a redraw.
            if (this.state === 'settling') {
                this.armTimeout();
            }

            return this.updateScroll();
        }

        if (!this.viewReady()) {
            return this.showResult();
        }

        // Keep the batch eligible for delayed markdown and late pagination controls.
        if (this.state === 'waiting' || arrived || !this.timer) {
            this.state = pending ? 'settling' : 'ready';
            this.ui.offerScroll(null);
            this.schedule(BATCH_DELAY_MS, () => this.continueLoading());
        }
    }

    viewReady() {
        // A scroller can linger on an empty view, as can the previous view's button.
        return this.activities.hasCards || (this.trigger !== this.previousTrigger && this.trigger?.matches(LOAD_MORE));
    }

    schedule(delay, action) {
        this.window.clearTimeout(this.timer);
        this.timer = this.window.setTimeout(action, delay);
    }

    armTimeout() {
        const remaining = Math.ceil(this.deadline - this.window.performance.now());

        if (remaining <= 0) {
            return this.stop('timeout');
        }

        this.state = 'waiting';
        this.schedule(remaining, () => this.stop('timeout'));
    }

    waitForPage(trigger, counts = this.counts()) {
        this.activities.startRequest();
        this.deadline = this.window.performance.now() + PAGE_TIMEOUT_MS;
        this.trigger = trigger;
        this.armTimeout();
        this.ui.show(counts);
        this.updateScroll();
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
        return this.activities.counts(this.targetLoadCount);
    }

    showResult(counts = this.counts()) {
        // The last page and removal of its scroller can arrive in separate updates.
        const ended = !this.trigger;
        const timedOut = this.state === 'timeout' && !(this.activities.hasResponse && ended);
        const canRetry = timedOut && this.trigger && this.viewReady();

        this.ui.showResult(this.feed, counts, {
            timedOut,
            ended,
            retry: canRetry ? () => this.resume() : null,
        });
    }

    resume() {
        if (this.state === 'limit') {
            this.remainingPages = MAX_AUTO_PAGES;
        }

        this.state = 'ready';
        this.continueLoading();
    }

    continueLoading() {
        this.timer = null;

        if (this.state === 'settling') {
            this.state = 'ready';
        }

        if (this.state !== 'ready' || !this.isCurrent()) {
            return this.stop();
        }

        const trigger = findLoadTrigger(this.feed);
        const counts = this.counts();

        this.trigger = trigger;

        if (!trigger || !this.viewReady() || counts.visible >= counts.target) {
            return this.showResult(counts);
        }

        if (!this.remainingPages) {
            this.state = 'limit';
            this.ui.show(counts, () => this.resume());

            return;
        }

        this.remainingPages--;
        this.waitForPage(trigger, counts);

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
