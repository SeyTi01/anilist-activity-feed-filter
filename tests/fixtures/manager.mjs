import { createStorage } from '../../src/storage.mjs';

export function createManager(initial) {
    const values = new Map();
    const commands = new Map();
    const api = {
        getValue: key => values.get(key),
        setValue: (key, value) => values.set(key, value),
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

    return { api, storage, values, commands, open: () => commands.get('Activity filters…')() };
}
