import { canonical, copySettings, hasFutureSchema, sameSettings, schemaVersion, validateSettings } from './settings.mjs';

export const SETTINGS_KEY = 'activityFeedFilter.settings';
const PREVIOUS = 'activityFeedFilter.previous';
const PENDING = 'activityFeedFilter.pending';

const storageMessages = {
    unavailable: 'Settings storage is unavailable. Check your userscript manager and its storage permissions, then reload.',
    future: 'These settings need a newer script. Update the script before saving or restoring.',
    damaged: 'Saved filters are damaged. Restore a backup or apply corrected settings.',
};

const failed = 'Could not verify the save. Your filters are unchanged. Check storage permissions and retry.';

export class SettingsConflictError extends Error {
    constructor() {
        super('Saved settings changed while you were editing. Your draft is still here. Reload to review the latest settings.');
    }
}

function storageProblem(status, previous = null) {
    return { status, settings: null, previous, message: storageMessages[status] };
}

function decode(raw) {
    if (raw === undefined) {
        return { status: 'empty', settings: null };
    }

    try {
        const encoded = typeof raw === 'string';
        const settings = encoded ? JSON.parse(raw) : raw;

        if (hasFutureSchema(settings)) {
            return storageProblem('future');
        }

        validateSettings(settings, { allowBlankKeywords: true });

        return { status: 'saved', settings: encoded ? settings : copySettings(settings) };
    } catch {
        return storageProblem('damaged');
    }
}

function snapshot(settings, previous) {
    const active = decode(settings);
    const backup = decode(previous);

    if (backup.status === 'future') {
        return backup;
    }

    return { ...active, previous: backup.settings };
}

export function recoveryCopy({ status, settings, previous }) {
    return previous && status !== 'future' && !sameSettings(previous, settings) ? previous : null;
}

export function saveUnavailable({ status }) {
    return status === 'future' || status === 'unavailable';
}

export function createStorage({ getValue, setValue } = {}) {
    function read() {
        try {
            if (typeof getValue !== 'function' || typeof setValue !== 'function') {
                return storageProblem('unavailable');
            }

            const current = snapshot(getValue(SETTINGS_KEY), getValue(PREVIOUS));
            const pending = getValue(PENDING);

            if (pending == null || current.status === 'future') {
                return current;
            }

            // Until the last write is confirmed, even a reload must see the old pair.
            if (pending.schemaVersion > schemaVersion) {
                return storageProblem('future');
            }

            if (pending.schemaVersion !== schemaVersion || !Object.hasOwn(pending, 'settings') || !Object.hasOwn(pending, 'previous')) {
                return storageProblem('damaged', current.previous);
            }

            return snapshot(pending.status === 'empty' && pending.settings === null ? undefined : pending.settings, pending.previous);
        } catch {
            return storageProblem('unavailable');
        }
    }

    function readForWrite() {
        const current = read();

        if (saveUnavailable(current)) {
            throw new Error(current.message);
        }

        return current;
    }

    function write(key, value) {
        setValue(key, value);

        if (JSON.stringify(getValue(key)) !== JSON.stringify(value)) {
            throw new Error(failed);
        }
    }

    function save(settings, expected) {
        validateSettings(settings);
        const current = readForWrite();

        // A recovery review depends on the previous copy as well as the current one.
        if (expected && !sameSettings(current, expected)) {
            throw new SettingsConflictError();
        }

        const encoded = canonical(settings);
        const previous = current.settings && canonical(current.settings);

        if (previous === encoded) {
            return current.settings;
        }

        const prior = { schemaVersion, status: current.status, settings: current.settings, previous: current.previous };
        let committing = false;

        try {
            write(PENDING, prior);

            if (previous) {
                write(PREVIOUS, previous);
            }

            write(SETTINGS_KEY, encoded);
            committing = true;
            write(PENDING, null);
        } catch {
            if (committing) {
                try {
                    write(PENDING, prior);
                } catch {
                    throw new Error('Storage stopped responding. Reload to check the saved filters before retrying.');
                }
            }

            throw new Error(recoveryCopy(current)
                ? failed + ' Previous settings are available in Import & export.'
                : failed);
        }

        return JSON.parse(encoded);
    }

    function readRecovery(expected, expectedPrevious) {
        const current = readForWrite();
        const { settings, previous, message } = current;

        if ((expected && !sameSettings(settings, expected)) || (expectedPrevious && !sameSettings(previous, expectedPrevious))) {
            const advice = recoveryCopy(current)
                ? 'Open Import & export to review the previous settings.'
                : 'Open Filters to check your settings.';

            throw new Error('Settings changed since import. ' + advice);
        }

        if (!previous) {
            throw new Error(message || 'No previous settings are available. Choose a backup file or configure filters.');
        }

        return current;
    }

    function restore(expected, expectedPrevious) {
        const current = readRecovery(expected, expectedPrevious);

        return save(current.previous, current);
    }

    return { read, readRecovery, save, restore };
}
