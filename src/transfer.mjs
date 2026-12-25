import { convertLegacy } from './legacy.mjs';
import { parseBackup, parseLegacy } from './parseLegacy.mjs';
import { copySettings, schemaVersion, validateSettings } from './settings.mjs';

export function exportPreferences(settings) {
    validateSettings(settings, { allowBlankKeywords: true });

    return JSON.stringify(settings, null, 4) + '\n';
}

function readBackup(settings) {
    if (Number.isInteger(settings.schemaVersion) && settings.schemaVersion > schemaVersion) {
        throw new Error('Unsupported settings.schemaVersion. Install a newer script before restoring this backup.');
    }

    validateSettings(settings, { allowBlankKeywords: true });

    return { label: '2.0 backup', settings, warnings: [] };
}

function readUnversioned(config) {
    const separate = Object.hasOwn(config.remove ?? {}, 'gifs');
    const result = convertLegacy(config, separate ? '1.8.6' : '1.8.2');
    const linked = config.options.linkedConditions.flat();
    const images = config.remove.images || linked.includes('images');
    const label = '1.x settings without a version';

    if (!images || config.remove.gifs || linked.includes('gifs')) {
        return { label, ...result };
    }

    // Validate the supplied shape first. Only the meaning of Images is up for review.
    const early = copySettings(config);
    const later = copySettings(config);

    delete early.remove.gifs;
    later.remove.gifs = false;
    later.runOn.guestHome ??= false;

    return {
        withGifs: { label, ...convertLegacy(early, '1.8.2'), original: result.original },
        separate: { label, ...convertLegacy(later, '1.8.6'), original: result.original },
    };
}

export function readPreferences(source, json = false) {
    if (!source.trim()) {
        throw new Error('Line 1. This copy is empty. Choose a saved file or configure filters manually.');
    }

    if (json || source.trimStart().startsWith('{')) {
        let value;

        try {
            value = parseBackup(source);
        } catch (problem) {
            // A bare 1.x object can have unquoted keys, comments or trailing commas.
            if (json) {
                throw problem;
            }
        }

        if (value) {
            return Object.hasOwn(value, 'schemaVersion') || Object.hasOwn(value, 'shared')
                ? readBackup(value)
                : readUnversioned(value);
        }
    }

    const { config, version } = parseLegacy(source);

    if (!version) {
        return readUnversioned(config);
    }

    return { label: version + ' settings', ...convertLegacy(config, version) };
}
