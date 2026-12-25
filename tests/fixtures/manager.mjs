import { createStorage } from '../../src/storage.mjs';

export function createManager(initial) {
    const values = new Map();
    const commands = new Map();
    const faults = { throwOnRead: false, ignoreWrites: false };
    const api = {
        getValue(key) {
            if (faults.throwOnRead) {
                throw new Error('Try again');
            }

            return values.get(key);
        },
        setValue(key, value) {
            if (!faults.ignoreWrites) {
                values.set(key, value);
            }
        },
        registerMenuCommand(label, action) {
            commands.set(label, action);

            return label;
        },
        unregisterMenuCommand: label => commands.delete(label),
    };

    const storage = createStorage(api);

    if (initial) {
        storage.save(initial);
    }

    return { api, storage, values, commands, faults, open: () => commands.get('Activity filters…')() };
}
