const { expect } = require('chai');
const { withGlobal } = require('@sinonjs/fake-timers');
const { JSDOM } = require('jsdom');
const { bundleSource } = require('../scripts/bundleSource');
const { settings, activities, scroller } = require('./fixtures');

describe('Feed lifecycle', () => {
    let watchFeed;

    // Node cannot import CSS directly. Use the same transform as the userscript.
    before(async () => {
        const bundle = await bundleSource('feed.mjs');

        try {
            const { output } = await bundle.generate({ format: 'es' });
            const feed = await import('data:text/javascript,' + encodeURIComponent(output[0].code));

            watchFeed = feed.watchFeed;
        } finally {
            await bundle.close();
        }
    });

    it('releases cards, styles, listeners and timers before another configuration starts', async () => {
        const { window } = new JSDOM(`
            <div class="activity-feed">${activities.unliked}</div>
            ${scroller}
        `, { url: 'https://anilist.co/home' });
        const { document } = window;
        const clock = withGlobal(window).install({ toFake: ['setTimeout', 'clearTimeout'] });

        try {
            const feed = document.querySelector('.activity-feed');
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
            feed.insertAdjacentHTML('beforeend', activities.images);
            await new Promise(resolve => setImmediate(resolve));
            expect(document.querySelector('[data-anilist-feed-filtered], .cancel-button')).to.be.null;
            expect(clock.countTimers()).to.equal(0);

            const stopAgain = watchFeed(window, settings({ remove: { images: true } }));

            expect(window.getComputedStyle(card).display).to.equal('block');
            expect(window.getComputedStyle(feed.lastElementChild).display).to.equal('none');
            stopAgain();
        } finally {
            window.close();
            clock.uninstall();
        }
    });
});
