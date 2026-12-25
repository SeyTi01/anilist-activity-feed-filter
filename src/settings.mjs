import { isRuleCondition } from './conditions.mjs';
import { feedNames } from './routes.mjs';

export { feedNames };

export const schemaVersion = 1;

export function hasFutureSchema(settings) {
    return Number.isInteger(settings?.schemaVersion) && settings.schemaVersion > schemaVersion;
}

export function validTargetLoadCount(value) {
    return Number.isSafeInteger(value) && value > 0;
}

// In Firefox content scripts structuredClone may return page-owned arrays.
// JSON keeps these serializable preferences editable inside the manager sandbox.
export function copySettings(value) {
    return JSON.parse(JSON.stringify(value));
}

export function canonical(settings) {
    return JSON.stringify(settings, (key, value) => {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            return Object.fromEntries(Object.keys(value).sort().map(name => [name, value[name]]));
        }

        return value;
    });
}

export function sameSettings(first, second) {
    return canonical(first) === canonical(second);
}

export function defaultRules() {
    return { mode: 'hide', groups: [], keywords: [], caseSensitive: false };
}

export function defaultSettings() {
    const feeds = {};

    for (const name of feedNames) {
        feeds[name] = { mode: name === 'home' || name === 'social' ? 'default' : 'disabled', custom: null };
    }

    return {
        schemaVersion,
        shared: defaultRules(),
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

function ruleSets(settings) {
    return [settings.shared, ...Object.values(settings.feeds).map(feed => feed.custom).filter(Boolean)];
}

function containsBlankTerm(rules) {
    return rules.keywords.some(group => group.some(term => !term.trim()));
}

export function hasBlankKeywords(settings) {
    return ruleSets(settings).some(containsBlankTerm);
}

export function usesKeywords(groups) {
    return groups.some(group => group.includes('containsStrings'));
}

export function hasActiveBlankKeyword(rules) {
    return usesKeywords(rules.groups) && containsBlankTerm(rules);
}

export function activeRules(settings, feedName) {
    const rules = effectiveRules(settings, feedName);

    // Older saves can contain blank phrases. Keep them editable without hiding or loading cards.
    return rules && hasActiveBlankKeyword(rules) ? null : rules;
}

export function feedSettingsChanged(before, after, feedName) {
    const oldRules = before && activeRules(before, feedName);
    const newRules = after && activeRules(after, feedName);

    return !sameSettings(oldRules, newRules) || (!!newRules && before?.targetLoadCount !== after.targetLoadCount);
}

export function shouldRestartFeed(before, after, feedName, { paused, searching }) {
    if (!before || !feedName || feedSettingsChanged(before, after, feedName)) {
        return true;
    }

    // Applying the same settings retries a stopped search. Edits elsewhere leave this batch alone.
    return !paused && !searching && sameSettings(before, after);
}

export function nonBlankKeywords(keywords) {
    return keywords.map(group => group.filter(term => term.trim())).filter(group => group.length);
}

export function removeBlankKeywords(settings) {
    for (const rules of ruleSets(settings)) {
        rules.keywords = nonBlankKeywords(rules.keywords);

        if (!rules.keywords.length) {
            rules.groups = rules.groups.filter(group => !group.includes('containsStrings'));
        }
    }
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

function validateRules(rules, path, allowBlankKeywords) {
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

        if (!allowBlankKeywords && !term.trim()) {
            throw new Error(`${label} contains only whitespace. Edit or remove the blank keyword.`);
        }
    });

    checkGroups(rules.groups, `${path}.groups`, (condition, label) => {
        if (!isRuleCondition(condition)) {
            throw new Error(`${label} contains an unknown condition. Choose a listed filter.`);
        }

        if (condition === 'containsStrings' && !rules.keywords.length) {
            throw new Error(`${label} requires keywords. Add a phrase or remove the keyword condition.`);
        }
    });
}

export function validateSettings(settings, { allowBlankKeywords = false } = {}) {
    checkFields(settings, 'settings', ['schemaVersion', 'shared', 'feeds', 'targetLoadCount']);

    if (settings.schemaVersion !== schemaVersion) {
        throw new Error('Unsupported settings schema version. Check for a newer script before importing.');
    }

    if (!validTargetLoadCount(settings.targetLoadCount)) {
        throw new Error('targetLoadCount must be a positive whole number.');
    }

    validateRules(settings.shared, 'shared', allowBlankKeywords);
    checkFields(settings.feeds, 'feeds', feedNames);

    for (const name of feedNames) {
        const item = settings.feeds[name];
        const path = `feeds.${name}`;

        checkFields(item, path, ['mode', 'custom']);

        if (!['default', 'disabled', 'custom'].includes(item.mode)) {
            throw new Error(`${path}.mode must be default, disabled or custom.`);
        }

        if (item.custom !== null || item.mode === 'custom') {
            validateRules(item.custom, `${path}.custom`, allowBlankKeywords);
        }
    }
}
