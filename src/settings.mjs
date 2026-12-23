import { conditionNames } from './conditions.mjs';
import { routes } from './routes.mjs';

export const schemaVersion = 1;
export const feedNames = Object.keys(routes);

// In Firefox content scripts structuredClone may return page-owned arrays.
// JSON keeps these serializable preferences editable inside the manager sandbox.
export function copySettings(value) {
    return JSON.parse(JSON.stringify(value));
}

export function defaultSettings() {
    const feeds = {};

    for (const name of feedNames) {
        feeds[name] = { mode: name === 'home' || name === 'social' ? 'default' : 'disabled', custom: null };
    }

    return {
        schemaVersion,
        shared: { mode: 'hide', groups: [], keywords: [], caseSensitive: false },
        feeds,
        targetLoadCount: 2,
    };
}

export function effectiveRules(settings, feedName) {
    const { mode, custom } = settings.feeds[feedName];

    if (mode === 'disabled') {
        return null;
    }

    return mode === 'custom' ? custom : settings.shared;
}

export function setFeedMode(settings, feedName, mode) {
    const feed = settings.feeds[feedName];

    if (mode === 'custom' && !feed.custom) {
        feed.custom = copySettings(settings.shared);
    }

    feed.mode = mode;
}

export function checkFields(value, path, names) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`${path} must be an object.`);
    }

    for (const key of Object.keys(value)) {
        if (!names.includes(key)) {
            const field = /^[a-z][a-z0-9_]{0,40}$/i.test(key) ? `${path}.${key}` : `in ${path}`;

            throw new Error(`Unsupported field ${field}. Use the original fields or configure customized rules manually.`);
        }
    }

    for (const name of names) {
        if (!Object.hasOwn(value, name)) {
            throw new Error(`Missing ${path}.${name}. Include all settings.`);
        }
    }
}

function checkGroups(groups, path, checkItem) {
    if (!Array.isArray(groups)) {
        throw new Error(`${path} must be an array of groups.`);
    }

    for (const [index, group] of groups.entries()) {
        const label = `${path}[${index}]`;

        if (!Array.isArray(group) || !group.length) {
            throw new Error(`${label} is empty or invalid. Add a condition or remove the group.`);
        }

        for (const item of group) {
            checkItem(item, label);
        }
    }
}

function validateRules(rules, path) {
    checkFields(rules, path, ['mode', 'groups', 'keywords', 'caseSensitive']);

    if (!['hide', 'only'].includes(rules.mode)) {
        throw new Error(`${path}.mode must be hide or only.`);
    }

    if (typeof rules.caseSensitive !== 'boolean') {
        throw new Error(`${path}.caseSensitive must be true or false.`);
    }

    checkGroups(rules.keywords, `${path}.keywords`, (term, label) => {
        if (typeof term !== 'string' || !term.length) {
            throw new Error(`${label} needs a non-empty keyword or phrase.`);
        }
    });

    checkGroups(rules.groups, `${path}.groups`, (condition, label) => {
        if (![...conditionNames, 'always', 'never'].includes(condition)) {
            throw new Error(`${label} contains an unknown condition. Choose a listed filter.`);
        }

        if (condition === 'containsStrings' && !rules.keywords.length) {
            throw new Error(`${label} requires keywords. Add a phrase or remove the keyword condition.`);
        }
    });
}

export function validateSettings(settings) {
    checkFields(settings, 'settings', ['schemaVersion', 'shared', 'feeds', 'targetLoadCount']);

    if (settings.schemaVersion !== schemaVersion) {
        throw new Error('Unsupported settings schema version. Check for a newer script before importing.');
    }

    if (!Number.isSafeInteger(settings.targetLoadCount) || settings.targetLoadCount < 1) {
        throw new Error('targetLoadCount must be a positive whole number.');
    }

    validateRules(settings.shared, 'shared');
    checkFields(settings.feeds, 'feeds', feedNames);

    for (const name of feedNames) {
        const item = settings.feeds[name];
        const path = `feeds.${name}`;

        checkFields(item, path, ['mode', 'custom']);

        if (!['default', 'disabled', 'custom'].includes(item.mode)) {
            throw new Error(`${path}.mode must be default, disabled or custom.`);
        }

        if (item.custom !== null || item.mode === 'custom') {
            validateRules(item.custom, `${path}.custom`);
        }
    }
}
