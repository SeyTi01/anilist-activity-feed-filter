import { expect } from 'chai';
import { withGlobal } from '@sinonjs/fake-timers';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import pkg from '../package.json' with { type: 'json' };
import { config } from '../src/index.mjs';
import { activities, scroller, trackObservers } from './fixtures.mjs';

const script = fs.readFileSync(path.join(import.meta.dirname, '../out/activityFeedFilter.user.js'), 'utf8');

describe('Bundled userscript', () => {
    it('ships a browser entry point with the package version', () => {
        expect(script).to.match(/^\/\/ ==UserScript==/);
        expect(script.match(/^\/\/ @version\s+(\S+)/m)[1]).to.equal(pkg.version);
        expect(script).not.to.match(/require\(|module\.exports|^\s*(import|export)\s/m);
    });

    it('loads the default number of visible activities without active filters', async () => {
        const { window } = new JSDOM('<div class="activity-feed"></div>' + scroller, {
            url: 'https://anilist.co/home',
            runScripts: 'outside-only',
        });
        const clock = withGlobal(window).install({ toFake: ['setTimeout', 'clearTimeout'] });
        const feed = window.document.querySelector('.activity-feed');
        const target = config.options.targetLoadCount;
        const observers = trackObservers(window);
        const errors = [];
        let clicks = 0;

        window.addEventListener('error', event => errors.push(event.message));
        window.document.querySelector('.load-more').addEventListener('click', () => clicks++);

        try {
            window.eval(script);

            for (let count = 1; count <= target; count++) {
                feed.insertAdjacentHTML('beforeend', count === 1 ? activities.unliked : activities.uncommented);
                await clock.tickAsync(200);
                const visible = Array.from(feed.children).filter(card => window.getComputedStyle(card).display !== 'none');

                expect(visible).to.have.length(count);
                expect(clicks).to.equal(Math.min(count, target - 1));
            }

            expect(errors).to.be.empty;
        } finally {
            observers.forEach(observer => observer.disconnect());
            window.close();
            clock.uninstall();
        }
    });
});
