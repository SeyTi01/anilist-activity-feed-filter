import { reviewLegacy } from './legacy.mjs';
import { parseBackup, parseLegacy } from './parseLegacy.mjs';
import { hasFutureSchema, validateSettings } from './settings.mjs';

export function exportPreferences(settings) {
    validateSettings(settings, { allowBlankKeywords: true });

    return JSON.stringify(settings, null, 4) + '\n';
}

function readBackup(settings) {
    if (hasFutureSchema(settings)) {
        throw new Error('Install a newer script to restore this backup.');
    }

    validateSettings(settings, { allowBlankKeywords: true });

    return { label: '2.0 backup', settings, warnings: [] };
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
                : reviewLegacy(value);
        }
    }

    const { config, version } = parseLegacy(source);

    return reviewLegacy(config, version);
}
