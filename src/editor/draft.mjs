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

        return new EditorDraft(value, this.initialFeed, source);
    }

    remember(label) {
        this.checkpoint = { label, settings: copySettings(this.settings), editing: this.editing, page: this.page };
    }

    updateUndo() {
        if (!this.checkpoint) {
            return;
        }

        const currentSettings = canonical(this.settings);

        this.checkpoint.afterEdit ??= currentSettings;

        if (this.checkpoint.afterEdit !== currentSettings) {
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
