const { expect } = require('chai');
const sinon = require('sinon');
const { JSDOM } = require('jsdom');
const { watchFeed } = require('../src/feed.mjs');
const { settings, fixture } = require('./fixtures');

describe('Feed lifecycle', () => {
    it('releases cards, styles, listeners and timers before another configuration starts', async () => {
        const { window } = new JSDOM(`
            <main class="activity-feed">${fixture('unliked')}</main>
            <div class="scroller"><div class="load-more"></div></div>
        `, { url: 'https://anilist.co/home' });
        const { document } = window;
        const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        window.setTimeout = clock.setTimeout.bind(clock);
        window.clearTimeout = clock.clearTimeout.bind(clock);
        try {
            const feed = document.querySelector('main');
            const load = document.querySelector('.load-more');
            const card = feed.firstElementChild;
            const stop = watchFeed(window, settings({ remove: { unliked: true } }));
            expect(window.getComputedStyle(card).display).to.equal('none');
            load.click();
            expect(document.querySelector('.cancel-button')).to.exist;
            stop();
            expect(card.hasAttribute('data-anilist-feed-filtered')).to.be.false;
            expect(document.querySelector('style, .cancel-button')).to.be.null;
            expect(clock.countTimers()).to.equal(0);

            load.click();
            window.dispatchEvent(new window.PopStateEvent('popstate'));
            feed.insertAdjacentHTML('beforeend', fixture('images'));
            await new Promise(resolve => setImmediate(resolve));
            expect(document.querySelector('[data-anilist-feed-filtered], .cancel-button')).to.be.null;
            expect(clock.countTimers()).to.equal(0);

            const stopAgain = watchFeed(window, settings({ remove: { images: true } }));
            expect(window.getComputedStyle(card).display).to.equal('block');
            expect(window.getComputedStyle(feed.lastElementChild).display).to.equal('none');
            stopAgain();
        } finally {
            window.close();
            clock.restore();
        }
    });
});
