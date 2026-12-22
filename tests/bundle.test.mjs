import { expect } from 'chai';
import fs from 'node:fs';
import path from 'node:path';
import pkg from '../package.json' with { type: 'json' };
import { config } from '../src/index.mjs';
import { activities, createFeedDom } from './fixtures/index.mjs';

const script = fs.readFileSync(path.join(import.meta.dirname, '../out/activityFeedFilter.user.js'), 'utf8');

describe('Bundled userscript', () => {
    it('ships a browser entry point with the package version', () => {
        expect(script).to.match(/^\/\/ ==UserScript==/);
        expect(script.match(/^\/\/ @version\s+(\S+)/m)[1]).to.equal(pkg.version);
        expect(script).not.to.match(/require\(|module\.exports|^\s*(import|export)\s/m);
    });

    it('loads the default number of visible activities without active filters', async () => {
        const { window, feed, clock, clicks, visibleCards, dispose } = createFeedDom({ runScripts: 'outside-only' });
        const target = config.options.targetLoadCount;

        try {
            window.eval(script);

            for (let count = 1; count <= target; count++) {
                feed.insertAdjacentHTML('beforeend', count === 1 ? activities.unliked : activities.uncommented);
                await clock.tickAsync(200);
                expect(visibleCards()).to.have.length(count);
                expect(clicks).to.have.length(Math.min(count, target - 1));
            }
        } finally {
            dispose();
        }
    });
});
