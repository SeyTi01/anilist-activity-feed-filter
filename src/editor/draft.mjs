import { canonical, copySettings, defaultRules, defaultSettings, validateSettings } from '../settings.mjs';

export class EditorDraft {
    constructor(settings, feedName, review) {
        this.settings = copySettings(settings);
        this.initialFeed = feedName ?? 'home';
        this.editing = this.initialFeed;
        this.review = review;
    }

    get editableRules() {
        if (this.page === 'defaults') {
            return this.settings.shared;
        }

        const feed = this.settings.feeds[this.editing];

        if (this.page === 'filters' && feed.mode === 'custom') {
            return feed.custom;
        }
    }

    startReview(value, source) {
        validateSettings(value, { allowBlankKeywords: true });

        // A review gets its own undo history. Discarding it restores the whole prior draft.
        return new EditorDraft(value, this.initialFeed, source);
    }

    remember(label) {
        this.checkpoint = { label, settings: copySettings(this.settings), editing: this.editing, page: this.page };
    }

    updateUndo() {
        if (!this.checkpoint) {
            return;
        }

        // Capture the result on the first refresh. Navigation keeps Undo, later edits retire it.
        const version = canonical(this.settings);

        this.checkpoint.version ??= version;

        if (this.checkpoint.version !== version) {
            this.checkpoint = null;
        }

        return this.checkpoint?.label;
    }

    undo() {
        const { settings, editing, page } = this.checkpoint;

        this.checkpoint = null;
        this.settings = settings;
        this.editing = editing;
        this.page = page;
    }

    reset() {
        if (this.page === 'preferences') {
            this.remember('Reset all preferences');
            this.settings = defaultSettings();
            this.editing = this.initialFeed;
        } else {
            this.remember('Reset filters');
            Object.assign(this.editableRules, defaultRules());
        }
    }

    copyDefaults(key, label) {
        this.remember(`Copied defaults to ${label}`);
        this.settings.feeds[key].custom = copySettings(this.settings.shared);
    }
}
