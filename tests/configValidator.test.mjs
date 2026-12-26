import { expect } from 'chai';
import { config, validateConfig } from '../src/index.mjs';
import { settings } from './fixtures/index.mjs';

describe('Config validation', () => {
    it('accepts the shipped defaults and every removal rule in a linked group', () => {
        validateConfig(config);
        validateConfig(settings({
            remove: { containsStrings: ['A', ['B', 'C']] },
            options: { linkedConditions: Object.keys(config.remove) },
        }));
    });

    for (const [overrides, error] of [
        [{ options: { linkedConditions: 'images' } }, /linkedConditions should be an array/],
        [{ options: { linkedConditions: [['unliked', 'unknown']] } }, /linkedConditions should only contain:/],
        [{ remove: { containsStrings: [[['too deep']]] } }, /containsStrings should only contain strings/],
        [{ remove: { uncommented: 'invalid', unliked: 123 } }, /uncommented should be a boolean.*unliked should be a boolean/],
        [{ options: { targetLoadCount: 0 } }, /targetLoadCount should be a positive non-zero integer/],
        [{ options: { targetLoadCount: 1.5 } }, /targetLoadCount should be a positive non-zero integer/],
        [{ options: { targetLoadCount: Number.MAX_SAFE_INTEGER + 1 } }, /targetLoadCount should be a positive non-zero integer/],
        [{ runOn: { guestHome: 1 } }, /runOn.guestHome should be a boolean/],
    ]) {
        it('rejects ' + JSON.stringify(overrides), () => {
            expect(() => validateConfig(settings(overrides))).to.throw(error);
        });
    }

    it('reports absent sections and accepts a corrected configuration on retry', () => {
        const input = { ...config, remove: null };

        expect(() => validateConfig(input)).to.throw(/remove.images should be a boolean/);
        input.remove = config.remove;
        validateConfig(input);
    });
});
