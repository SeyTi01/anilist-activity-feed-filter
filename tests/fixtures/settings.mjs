import { config } from '../../src/index.mjs';

export function settings({ remove, options, runOn } = {}) {
    const defaults = structuredClone(config);

    return {
        remove: { ...defaults.remove, ...remove },
        options: { ...defaults.options, ...options },
        runOn: { ...defaults.runOn, ...runOn },
    };
}
