import { expect } from 'chai';
import fs from 'node:fs';
import path from 'node:path';
import pkg from '../package.json' with { type: 'json' };
import { defaultSettings } from '../src/index.mjs';
import { activities, createFeedDom, createManager } from './fixtures/index.mjs';

const script = fs.readFileSync(path.join(import.meta.dirname, '../out/activityFeedFilter.user.js'), 'utf8');

describe('Bundled userscript', () => {
    it('ships a browser entry point with the package version', () => {
        expect(script).to.match(/^\/\/ ==UserScript==/);
        expect(script.match(/^\/\/ @name\s+(.+)$/m)[1]).to.equal('Anilist: Activity-Feed Filter');
        expect(script.match(/^\/\/ @namespace\s+(\S+)/m)[1]).to.equal('https://github.com/SeyTi01/');
        expect(script.match(/^\/\/ @version\s+(\S+)/m)[1]).to.equal(pkg.version);
        expect(Array.from(script.matchAll(/^\/\/ @grant\s+(\S+)/gm), match => match[1])).to.have.members([
            'GM_getValue',
            'GM_setValue',
            'GM_registerMenuCommand',
            'GM_unregisterMenuCommand',
        ]);

        expect(script).not.to.match(/require\(|module\.exports|^\s*(import|export)\s/m);
    });

    it('leaves the feed untouched and the editor reachable when no grants are present', async () => {
        const { window, clock, clicks, visibleCards, dispose } = createFeedDom({ runScripts: 'outside-only', cards: activities.unliked });

        try {
            window.eval(script);
            await clock.tickAsync(200);
            expect(visibleCards()).to.have.length(1);
            expect(clicks).to.be.empty;
            window.document.querySelector('.aff-open').click();
            expect(window.document.querySelector('.aff-notice').textContent).to.include('permissions');
        } finally {
            dispose();
        }
    });

    it('does not register competing observers if two managers run the same bundle', async () => {
        const { window, document, observers, clock, dispose } = createFeedDom({
            runScripts: 'outside-only',
            cards: '<h2 class="section-header">Recent activity</h2>' + activities.text,
        });

        try {
            window.eval(script);
            const count = observers.length;

            window.eval(script);
            expect(observers).to.have.length(count);
            await clock.tickAsync(10);
            expect(document.querySelectorAll('.aff-controls')).to.have.length(1);
        } finally {
            dispose();
        }
    });

    it('loads the default number of visible activities after defaults have been confirmed', async () => {
        const { window, feed, clock, clicks, visibleCards, dispose } = createFeedDom({ runScripts: 'outside-only' });
        const defaults = defaultSettings();
        const { api, commands } = createManager(defaults);
        const target = defaults.targetLoadCount;

        try {
            for (const [name, method] of Object.entries(api)) {
                window['GM_' + name] = method;
            }

            window.eval(script);
            expect(commands.size).to.equal(1);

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
