import { conditionNames, booleanConditions } from './conditions.mjs';
import { feedNames, validTargetLoadCount } from './settings.mjs';

export function validateConfig(config) {
    const errors = [];
    const { remove, options, runOn } = config ?? {};

    function checkBooleans(section, values, names) {
        for (const name of names) {
            if (typeof values?.[name] !== 'boolean') {
                errors.push(`${section}.${name} should be a boolean`);
            }
        }
    }

    function checkStrings(path, groups, allowed) {
        if (!Array.isArray(groups)) {
            errors.push(`${path} should be an array`);

            return;
        }

        const values = groups.flat();

        if (values.some(item => typeof item !== 'string')) {
            errors.push(`${path} should only contain strings`);
        } else if (allowed && values.some(name => !allowed.includes(name))) {
            errors.push(`${path} should only contain: ${allowed.join(', ')}`);
        }
    }

    if (!validTargetLoadCount(options?.targetLoadCount)) {
        errors.push('options.targetLoadCount should be a positive non-zero integer');
    }

    checkStrings('remove.containsStrings', remove?.containsStrings);
    checkStrings('options.linkedConditions', options?.linkedConditions, conditionNames);
    checkBooleans('remove', remove, Object.keys(booleanConditions));
    checkBooleans('options', options, ['caseSensitive', 'reverseConditions']);
    checkBooleans('runOn', runOn, feedNames);

    if (errors.length) {
        throw new Error(`Check the 1.x configuration. ${errors.join(', ')}.`);
    }
}
