import { ACTIVITY, FILTERED, inFeed } from './selectors.mjs';

const activityIds = new WeakMap();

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

export function pruneEntries(feed, entries, onRemove) {
    for (const entry of entries) {
        if (!inFeed(feed, entry)) {
            entries.delete(entry);
            onRemove?.(entry);
        }
    }
}

export class ActivityBatches {
    constructor(previousView) {
        this.previousView = previousView?.cards;
        this.cards = new WeakMap();
        this.entries = new Set();
        this.byId = new Map();
        this.batch = 0;
        this.request = 0;
        this.arrivalCount = 0;
    }

    startBatch() {
        this.batch++;
    }

    startRequest() {
        this.request++;
        this.arrivalCount = 0;
    }

    get hasCards() {
        return this.entries.size > 0;
    }

    get hasResponse() {
        return this.arrivalCount > 0;
    }

    recordCard(entry, arrivals) {
        // AniList switches the active tab before clearing the previous page.
        const stale = this.previousView?.get(entry);
        const key = activityKey(entry);

        if (stale && (stale.key === key || stale.key === entry)) {
            // Remember a delayed ID so a later reuse of this node can start the new view.
            stale.key = key;

            return;
        }

        const previous = this.cards.get(entry);

        this.entries.add(entry);

        if (previous?.key === key) {
            return;
        }

        const known = this.byId.get(key);
        const activity = known ?? { key, batch: this.batch, request: this.request };

        if (previous?.key === entry) {
            // Removing a card cannot undo a response. Merging two identities can.
            if (known && (known.request === this.request || previous.request === this.request)) {
                this.arrivalCount--;
            }

            activity.batch = Math.min(activity.batch, previous.batch);
            activity.request = Math.min(activity.request, previous.request);
            arrivals.delete(key);
        } else if (!known) {
            this.arrivalCount++;
            arrivals.add(key);
        }

        if (!known && key !== entry) {
            this.byId.set(key, activity);
        }

        this.cards.set(entry, activity);
        this.previousView?.delete(entry);
    }

    update(feed, entries, removed) {
        const arrivals = new Set();
        let changed = removed;

        if (removed) {
            pruneEntries(feed, this.entries);
        }

        for (const entry of entries) {
            changed = true;
            this.recordCard(entry, arrivals);
        }

        return { changed, arrived: arrivals.size > 0 };
    }

    counts(target) {
        const loaded = new Set();
        const visible = new Set();
        let allHidden = this.hasCards;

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

        return { total: loaded.size, visible: visible.size, allHidden, target, newOnly: this.batch > 1 };
    }
}
