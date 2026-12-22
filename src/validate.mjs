export class ConfigValidator {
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
