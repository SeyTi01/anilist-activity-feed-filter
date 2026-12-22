import { FILTERED, SELECTORS } from './selectors.mjs';

const MAX_AUTO_PAGES = 10;
const PAGE_TIMEOUT_MS = 15000;
const BATCH_DELAY_MS = 150;

export class MainApp {
    constructor(activityHandler, uiHandler, config) {
        this.ac = activityHandler;
        this.ui = uiHandler;
        this.config = config;
        this.ui.onCancel = () => this._stopLoading();
    }

    initializeObserver() {
        // AniList keeps references to rendered cards for asynchronous updates.
        // Leave the nodes and their own display styles under AniList's control.
        const style = document.createElement('style');
        style.textContent = `.activity-entry[${FILTERED}] { display: none !important; }`;
        document.head.appendChild(style);

        this.observer = new MutationObserver(records => this._update(records));
        this.observer.observe(document.body, { childList: true, subtree: true });
        document.addEventListener('click', event => {
            const button = event.target.closest?.(SELECTORS.DIV.BUTTON);
            if (!button || this.autoClick || !this.feed || !this._sameFeed()) return;
            if (button === this._loadButton()) {
                this._startLoading();
                this._waitForPage();
            }
        }, true);
        window.addEventListener('popstate', () => this._update([]));
        window.addEventListener('pagehide', () => this._stopLoading());
        this._update([]);
    }

    _isUrlAllowed() {
        const { runOn } = this.config;
        const path = window.location.pathname;
        return (runOn.home && /^\/home\/?$/.test(path))
            || (runOn.guestHome && /^\/social\/?$/.test(path))
            || (runOn.profile && /^\/user\/[^/]+\/?$/.test(path))
            || (runOn.social && /^\/(?:anime|manga)\/\d+(?:\/[^/]+)?\/social\/?$/.test(path));
    }

    _sameFeed() {
        return this.path === window.location.pathname && this.feed?.isConnected;
    }

    _update(records) {
        const entries = new Set();
        if (!this._sameFeed()) {
            if (this.feed) {
                this._stopLoading();
                this.feed.querySelectorAll(`[${FILTERED}]`).forEach(entry => entry.removeAttribute(FILTERED));
            }
            this.path = window.location.pathname;
            this.feed = this._isUrlAllowed() ? document.querySelector('.activity-feed') : null;
            if (!this.feed) return;
            this.initialBatch = true;
            this.seen = new WeakSet();
            this.feed.querySelectorAll(SELECTORS.DIV.ACTIVITY).forEach(entry => entries.add(entry));
        } else {
            for (const { target, addedNodes } of records) {
                if (!this.feed.contains(target) || !addedNodes.length) continue;
                // AniList sometimes renders the markdown after inserting the card.
                const card = target.closest(SELECTORS.DIV.ACTIVITY);
                if (card && !target.closest('.reply-wrap')) entries.add(card);
                for (const node of addedNodes) {
                    if (node.nodeType !== Node.ELEMENT_NODE) continue;
                    if (node.matches(SELECTORS.DIV.ACTIVITY)) entries.add(node);
                    node.querySelectorAll(SELECTORS.DIV.ACTIVITY).forEach(entry => entries.add(entry));
                }
            }
        }

        let receivedPage = false;
        for (const entry of entries) {
            if (!this.feed.contains(entry)) continue;
            if (!this.seen.has(entry)) {
                this.seen.add(entry);
                receivedPage = true;
                if (this.initialBatch) {
                    this.initialBatch = false;
                    this._startLoading();
                }
                this.batch?.add(entry);
            }
            this.ac.processActivityNode(entry);
        }
        // Only new cards can advance a load. Markdown, ads and our own
        // controls must never acknowledge a pending request.
        if (receivedPage && this.batch) {
            clearTimeout(this.timer);
            this.timer = setTimeout(() => this._continueLoading(), BATCH_DELAY_MS);
        }
    }

    _scroller() {
        // Media pages nest the scroller. Home and profiles place it beside the feed.
        return this.feed.querySelector(':scope > .scroller')
            || (this.feed.nextElementSibling?.matches('.scroller') ? this.feed.nextElementSibling : null);
    }

    _loadButton() {
        return this._scroller()?.querySelector(SELECTORS.DIV.BUTTON)
            || this.feed.querySelector(':scope > .load-more');
    }

    _startLoading() {
        this._stopLoading();
        this.batch = new Set();
        this.remainingPages = MAX_AUTO_PAGES;
    }

    _waitForPage() {
        this.ui.showCancelButton();
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this._stopLoading(), PAGE_TIMEOUT_MS);
    }

    _continueLoading() {
        const visible = [...this.batch].filter(entry => this.feed.contains(entry) && !entry.hasAttribute(FILTERED));
        if (!this._sameFeed() || visible.length >= this.config.options.targetLoadCount || !this.remainingPages) {
            this._stopLoading();
            return;
        }

        const button = this._loadButton();
        if (!button && !this._scroller()) {
            this._stopLoading();
            return;
        }
        this.remainingPages--;
        this._waitForPage();
        if (button) {
            this.autoClick = true;
            try {
                button.click();
            } finally {
                this.autoClick = false;
            }
        } else {
            // Between Load More buttons AniList waits for a scroll event.
            window.dispatchEvent(new Event('scroll'));
        }
    }

    _stopLoading() {
        clearTimeout(this.timer);
        this.timer = null;
        this.batch = null;
        this.ui.hideCancelButton();
    }
}
