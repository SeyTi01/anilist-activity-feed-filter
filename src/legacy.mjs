import { conditionNames } from './conditions.mjs';
import { checkFields, copySettings, defaultSettings, feedNames, usesKeywords, validateSettings } from './settings.mjs';
import { validateConfig } from './validate.mjs';

function asGroup(value) {
    return Array.isArray(value) ? [...new Set(value)] : [value];
}

function legacyGroups({ remove, options, linkedNames }, warnings) {
    const linked = options.linkedConditions;
    let groups = [];

    // A flat list of conditions was AND. Mixed lists were alternatives.
    if (linkedNames.size) {
        groups = linked.some(Array.isArray) ? linked.map(asGroup) : [[...linkedNames]];
    }

    if (linked.some(item => Array.isArray(item) && !item.length)) {
        warnings.push(linkedNames.size
            ? 'An empty linked alternative matches every activity.'
            : 'Empty linked groups have no effect on their own.');
    }

    for (const name of conditionNames) {
        const enabled = name === 'containsStrings' ? remove[name].flat().length > 0 : remove[name];

        if (enabled && !linkedNames.has(name)) {
            groups.push([name]);
        }
    }

    return groups;
}

function legacyKeywords(values, groups, warnings) {
    const keywords = values.map(value => asGroup(value).filter(term => term.length));
    const emptyAlternative = keywords.some(group => !group.length);

    if (keywords.length && !emptyAlternative) {
        return keywords;
    }

    if (!usesKeywords(groups)) {
        if (emptyAlternative) {
            warnings.push('Empty keyword groups have no effect on their own.');
        }

        return [];
    }

    warnings.push(emptyAlternative
        ? 'An empty keyword alternative matches every activity.'
        : 'The linked keyword condition has no terms and never matches.');

    for (const group of groups) {
        const index = group.indexOf('containsStrings');

        if (index !== -1) {
            group[index] = emptyAlternative ? 'always' : 'never';
        }
    }

    return keywords.filter(group => group.length);
}

function normalizeLegacy(source, oldImages) {
    checkFields(source, 'config', ['remove', 'options', 'runOn']);
    checkFields(source.options, 'options', ['caseSensitive', 'reverseConditions', 'linkedConditions', 'targetLoadCount']);
    checkFields(source.remove, 'remove', conditionNames.filter(name => !oldImages || name !== 'gifs'));

    const hasGuest = Object.hasOwn(source.runOn ?? {}, 'guestHome');

    checkFields(source.runOn, 'runOn', feedNames.filter(name => hasGuest || !oldImages || name !== 'guestHome'));
    const normalized = {
        remove: { gifs: false, ...source.remove },
        options: source.options,
        runOn: { guestHome: false, ...source.runOn },
    };

    validateConfig(normalized);
    const linkedNames = new Set(normalized.options.linkedConditions.flat());

    if (oldImages && linkedNames.has('gifs')) {
        throw new Error('options.linkedConditions references GIFs before 1.8.3. Check the script version.');
    }

    return { ...normalized, linkedNames };
}

function convertSettings(config, oldImages) {
    const { options, remove, runOn } = config;
    const settings = defaultSettings();
    const warnings = [];
    const groups = legacyGroups(config, warnings);
    const keywords = legacyKeywords(remove.containsStrings, groups, warnings);

    if (oldImages && groups.some(group => group.includes('images'))) {
        warnings.push('Images included GIFs before 1.8.3. Each image rule also has a GIF alternative.');
    }

    settings.targetLoadCount = options.targetLoadCount;
    settings.shared = {
        mode: options.reverseConditions ? 'only' : 'hide',
        caseSensitive: options.caseSensitive,
        keywords,
        groups: groups.flatMap((group) => {
            if (!group.length) {
                return [['always']];
            }

            if (oldImages && group.includes('images')) {
                return [group, group.map(name => name === 'images' ? 'gifs' : name)];
            }

            return [group];
        }),
    };

    for (const name of feedNames) {
        settings.feeds[name].mode = runOn[name] ? 'default' : 'disabled';
    }

    validateSettings(settings, { allowBlankKeywords: true });

    return { settings, warnings };
}

export function convertLegacy(source, version) {
    if (typeof version !== 'string' || !/^1\.8(?:\.[0-6])?$/.test(version)) {
        throw new Error('Unsupported script version. Use settings from 1.8 through 1.8.6.');
    }

    const oldImages = ['1.8', '1.8.0', '1.8.1', '1.8.2'].includes(version);
    const config = normalizeLegacy(source, oldImages);

    return { ...convertSettings(config, oldImages), original: copySettings(source) };
}

export function reviewLegacy(source, version) {
    if (version) {
        return { label: version + ' settings', ...convertLegacy(source, version) };
    }

    // Validate the supplied shape once. Only the meaning of Images is up for review.
    const oldImages = !Object.hasOwn(source.remove ?? {}, 'gifs');
    const config = normalizeLegacy(source, oldImages);
    const original = copySettings(source);
    const { remove, linkedNames } = config;
    const images = remove.images || linkedNames.has('images');
    const gifs = remove.gifs || linkedNames.has('gifs');

    function alternative(includeGifs) {
        return { label: '1.x settings without a version', ...convertSettings(config, includeGifs), original };
    }

    if (!images || gifs) {
        return alternative(oldImages);
    }

    return { withGifs: alternative(true), separate: alternative(false) };
}
