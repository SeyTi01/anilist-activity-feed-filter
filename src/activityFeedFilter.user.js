// ==UserScript==
// @name         Anilist: Activity-Feed Filter
// @namespace    https://github.com/SeyTi01/
// @version      1.8.6
// @description  Control the content displayed in your activity feeds
// @author       SeyTi01
// @match        https://anilist.co/*
// @grant        none
// @license      MIT
// ==/UserScript==

const config = {
    remove: {
        images: false, // Remove activities with images
        gifs: false, // Remove activities with gifs
        videos: false, // Remove activities with videos
        text: false, // Remove activities with only text
        uncommented: false, // Remove activities without comments
        unliked: false, // Remove activities without likes
        containsStrings: [], // Remove activities containing user-defined strings
    },
    options: {
        targetLoadCount: 2, // Minimum number of activities to display per "Load More" button click
        caseSensitive: false, // Use case-sensitive matching for string-based removal
        reverseConditions: false, // Display only posts that meet the specified removal conditions
        linkedConditions: [], // Groups of conditions to be evaluated together
    },
    runOn: {
        home: true, // Run the script on the home feed
        social: true, // Run the script on the 'Recent Activity' of anime/manga entries
        profile: false, // Run the script on user profile feeds
        guestHome: false, // Run the script on the home feed for non-user visitors
    },
};

const FILTERED = 'data-anilist-feed-filtered';
const MAX_AUTO_PAGES = 10;
const PAGE_TIMEOUT_MS = 15000;
const BATCH_DELAY_MS = 150;

class MainApp {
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

class ActivityHandler {
    constructor(config) {
        this.config = config;
        this.LINKED = { TRUE: 1, FALSE: 0, NONE: -1 };

        const wrap = method => (node, reverse) => {
            const res = method.call(this, node);
            return reverse ? !res : res;
        };

        const handlers = {
            uncommented: this._evaluateUncommentedRemoval,
            unliked: this._evaluateUnlikedRemoval,
            text: this._evaluateTextRemoval,
            images: this._evaluateImageRemoval,
            gifs: this._evaluateGifRemoval,
            videos: this._evaluateVideoRemoval,
            containsStrings: this._evaluateStringRemoval
        };

        this.CONDITIONS_MAP = new Map(
            Object.entries(handlers).map(
                ([name, method]) => [name, wrap(method)]
            )
        );
    }

    processActivityNode(node) {
        const { options: { reverseConditions, linkedConditions } } = this.config;
        this.linkedConditionsFlat = linkedConditions.flat();

        const linkedResult = this._evaluateLinkedConditions(node);
        const shouldRemove = reverseConditions
            ? this._evaluateReverseConditions(node, linkedResult)
            : this._evaluateNormalConditions(node, linkedResult);

        node.toggleAttribute(FILTERED, shouldRemove);
    }

    _evaluateLinkedConditions(node) {
        const { options: { linkedConditions } } = this.config;

        if (this.linkedConditionsFlat.length === 0) {
            return this.LINKED.NONE;
        }

        const lists = this._extractLinkedConditions(linkedConditions);
        const results = lists.map(list => this._evaluateConditionList(node, list));
        const hasTrue = results.some(Boolean);
        const hasFalse = results.some(r => !r);

        return hasTrue && (!this.config.options.reverseConditions || !hasFalse)
            ? this.LINKED.TRUE
            : this.LINKED.FALSE;
    }

    _evaluateReverseConditions(node, linkedResult) {
        const { options: { reverseConditions } } = this.config;

        const results = this._getActiveConditionFunctions().map(fn => fn(node, reverseConditions));

        return linkedResult !== this.LINKED.FALSE
            && !results.includes(false)
            && (linkedResult === this.LINKED.TRUE || results.includes(true));
    }

    _evaluateNormalConditions(node, linkedResult) {
        const { options: { reverseConditions } } = this.config;

        const anyMatch = this._getActiveConditionFunctions().some(fn => fn(node, reverseConditions));

        return linkedResult === this.LINKED.TRUE || anyMatch;
    }

    _getActiveConditionFunctions() {
        const { remove } = this.config;

        return [...this.CONDITIONS_MAP]
            .filter(([name]) => {
                if (this.linkedConditionsFlat.includes(name)) return false;
                const cfg = remove[name];
                return cfg === true || (Array.isArray(cfg) && cfg.flat().length > 0);
            })
            .map(([, fn]) => fn);
    }

    _evaluateConditionList(node, list) {
        const { options: { reverseConditions } } = this.config;

        return reverseConditions
            ? list.some(cond => this.CONDITIONS_MAP.get(cond)(node, reverseConditions))
            : list.every(cond => this.CONDITIONS_MAP.get(cond)(node, reverseConditions));
    }

    _extractLinkedConditions(linkedConditions) {
        const isNested = linkedConditions.some(Array.isArray);

        return isNested
            ? linkedConditions.map(c => Array.isArray(c) ? c : [c])
            : [linkedConditions];
    }

    _evaluateStringRemoval(node) {
        const { remove: { containsStrings }, options: { caseSensitive } } = this.config;

        const matches = substr => {
            const text = node.textContent;

            return caseSensitive
                ? text.includes(substr)
                : text.toLowerCase().includes(substr.toLowerCase());
        };

        return containsStrings.some(group =>
            Array.isArray(group)
                ? group.every(matches)
                : matches(group)
        );
    }

    _evaluateTextRemoval(node) {
        const hasTextClass =
            node.classList.contains(SELECTORS.ACTIVITY.TEXT) || node.classList.contains(SELECTORS.ACTIVITY.MESSAGE);

        return hasTextClass && !(
            this._evaluateImageRemoval(node) ||
            this._evaluateGifRemoval(node) ||
            this._evaluateVideoRemoval(node)
        );
    }

    _evaluateVideoRemoval(node) {
        return node.querySelector(SELECTORS.CLASS.VIDEO) || node.querySelector(SELECTORS.SPAN.YOUTUBE);
    }

    _hasImage(node, gif) {
        return Array.from(node.querySelectorAll(SELECTORS.CLASS.IMAGE)).some(img =>
            /\.gif(?:[?#]|$)/i.test(img.src) === gif
        );
    }

    _evaluateImageRemoval(node) {
        return this._hasImage(node, false);
    }

    _evaluateGifRemoval(node) {
        return this._hasImage(node, true);
    }

    _evaluateUncommentedRemoval(node) {
        const replies = node.querySelector(SELECTORS.DIV.REPLIES);

        return !replies || !replies.querySelector(SELECTORS.SPAN.COUNT);
    }

    _evaluateUnlikedRemoval(node) {
        const likes = node.querySelector(SELECTORS.DIV.LIKES);

        return !likes || !likes.querySelector(SELECTORS.SPAN.COUNT);
    }
}

class UIHandler {
    displayErrorMessage(message) {
        if (!this.errorContainer) {
            const style =
                `position: fixed;` +
                `bottom: 10px;` +
                `right: 10px;` +
                `z-index: 10000;` +
                `background-color: rgba(255,0,0,0.85);` +
                `color: #fff;` +
                `padding: 12px 20px;` +
                `border-radius: 4px;` +
                `font: 1.4rem Roboto, sans-serif;` +
                `box-shadow: 0 2px 6px rgba(0,0,0,0.3);`;

            this.errorContainer = Object.assign(
                document.createElement('div'),
                {
                    textContent: message,
                    className: 'config-error-message',
                }
            );

            this.errorContainer.setAttribute('style', style);
            document.body.appendChild(this.errorContainer);
        } else {
            this.errorContainer.textContent = message;
            this.errorContainer.style.display = 'block';
        }

        setTimeout(() => {
            if (this.errorContainer) {
                this.errorContainer.style.display = 'none';
            }
        }, 5000);
    }

    showCancelButton() {
        if (this.cancelButton) {
            this.cancelButton.style.display = 'block';
            return;
        }

        const style =
            `position: fixed;` +
            `bottom: 10px;` +
            `right: 10px;` +
            `z-index: 9999;` +
            `line-height: 1.3;` +
            `background-color: rgb(var(--color-background-blue-dark));` +
            `color: rgb(var(--color-text-bright));` +
            `font: 1.6rem Roboto, sans-serif;` +
            `box-sizing: border-box;`;

        this.cancelButton = document.createElement('button');
        this.cancelButton.textContent = 'Cancel';
        this.cancelButton.className = 'cancel-button';
        this.cancelButton.setAttribute('style', style);
        this.cancelButton.addEventListener('click', () => this.onCancel());
        document.body.appendChild(this.cancelButton);
    }

    hideCancelButton() {
        if (this.cancelButton) this.cancelButton.style.display = 'none';
    }
}

class ConfigValidator {
    constructor(config) {
        this.config = config;
        this.errors = [];
    }

    validateConfig() {
        this._validatePositiveInteger('options.targetLoadCount');
        this._validateStringArray('remove.containsStrings');
        this._validateStringArray('options.linkedConditions');
        this._validateLinkedConditions();
        this._validateBooleanSettings([
            'remove.uncommented',
            'remove.unliked',
            'remove.text',
            'remove.images',
            'remove.gifs',
            'remove.videos',
            'options.caseSensitive',
            'options.reverseConditions',
            'runOn.home',
            'runOn.social',
            'runOn.profile',
            'runOn.guestHome'
        ]);

        if (this.errors.length) {
            throw new Error(`Anilist Activity Feed Filter: Script disabled due to configuration errors: ${this.errors.join(', ')}`);
        }
    }

    _validateLinkedConditions() {
        const groups = this._getConfigValue('options.linkedConditions');
        if (!Array.isArray(groups)) return;
        const linked = groups.flat();
        const allowed = ['uncommented', 'unliked', 'text', 'images', 'gifs', 'videos', 'containsStrings'];
        if (linked.some(cond => !allowed.includes(cond))) {
            this.errors.push(`options.linkedConditions should only contain: ${allowed.join(', ')}`);
        }
    }

    _validateBooleanSettings(paths) {
        paths.forEach(path => {
            if (typeof this._getConfigValue(path) !== 'boolean') {
                this.errors.push(`${path} should be a boolean`);
            }
        });
    }

    _validateStringArray(path) {
        const value = this._getConfigValue(path);
        if (!Array.isArray(value)) {
            this.errors.push(`${path} should be an array`);
        } else if (!value.flat().every(item => typeof item === 'string')) {
            this.errors.push(`${path} should only contain strings`);
        }
    }

    _validatePositiveInteger(path) {
        const value = this._getConfigValue(path);
        if (!Number.isInteger(value) || value <= 0) {
            this.errors.push(`${path} should be a positive non-zero integer`);
        }
    }

    _getConfigValue(path) {
        return path.split('.').reduce((obj, key) => obj?.[key], this.config);
    }
}

const SELECTORS = {
    DIV: {
        BUTTON: 'div.load-more',
        ACTIVITY: 'div.activity-entry',
        REPLIES: 'div.action.replies',
        LIKES: 'div.action.likes',
    },
    SPAN: {
        COUNT: 'span.count',
        YOUTUBE: 'span.youtube',
    },
    ACTIVITY: {
        TEXT: 'activity-text',
        MESSAGE: 'activity-message',
    },
    CLASS: {
        IMAGE: 'img',
        VIDEO: 'video',
    },
};

function initializeApp() {
    const uiHandler = new UIHandler();
    try {
        new ConfigValidator(config).validateConfig();
    } catch (error) {
        uiHandler.displayErrorMessage(error.message);
        return;
    }

    const activityHandler = new ActivityHandler(config);
    const mainApp = new MainApp(activityHandler, uiHandler, config);

    mainApp.initializeObserver();
}

// Node test exports
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MainApp, ActivityHandler, UIHandler, ConfigValidator, SELECTORS };
} else {
    initializeApp();
}
