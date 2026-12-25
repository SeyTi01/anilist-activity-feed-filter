import { expect } from 'chai';
import { serializeAsset } from '../scripts/index.mjs';

describe('Embedded userscript assets', () => {
    it('keeps script literals, backslashes and interpolation markers intact', async () => {
        const source = 'const example = `\\\\path ${value}`;';
        const code = encodeURIComponent(serializeAsset(source));
        const asset = await import('data:text/javascript,' + code);

        expect(asset.default.trim()).to.equal(source);
    });
});
