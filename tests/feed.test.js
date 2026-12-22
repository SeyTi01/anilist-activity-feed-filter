const { expect } = require('chai');
const { withGlobal } = require('@sinonjs/fake-timers');
const { JSDOM } = require('jsdom');
const { register, registerHooks } = require('node:module');
const { pathToFileURL } = require('node:url');
const { settings, activities, scroller } = require('./fixtures');

if (registerHooks) {
    registerHooks(require('./css-loader.mjs'));
} else {
    // Node 22.13 and 22.14 only support asynchronous loader registration.
    register('./css-loader.mjs', pathToFileURL(__filename));
}

describe('Feed lifecycle', () => {
    it('releases cards, styles, listeners and timers before another configuration starts', async () => {
        const { watchFeed } = await import('../src/feed.mjs');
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
