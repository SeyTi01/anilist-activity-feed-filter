import { expect } from 'chai';
import { convertLegacy, watchFeed } from '../src/index.mjs';
import { activities, createFeedDom, settings } from './fixtures/index.mjs';

describe('Feed lifecycle', () => {
    it('releases cards, styles, listeners and timers before another configuration starts', async () => {
        const { window, document, feed, clock, dispose } = createFeedDom({ cards: activities.unliked });

        try {
            const load = document.querySelector('.load-more');
            const card = feed.firstElementChild;
            const first = watchFeed(window, convertLegacy(settings({ remove: { unliked: true } }), '1.8.6').settings);

            expect(window.getComputedStyle(card).display).to.equal('none');
            load.click();
            expect(document.querySelector('.anilist-feed-cancel')).to.exist;
            first.dispose();
            expect(card.hasAttribute('data-anilist-feed-filtered')).to.be.false;
            expect(document.querySelector('style, .aff-loading')).to.be.null;
            expect(clock.countTimers()).to.equal(0);

            load.click();
            window.dispatchEvent(new window.PopStateEvent('popstate'));
            feed.insertAdjacentHTML('beforeend', activities.images);
            await new Promise(resolve => setImmediate(resolve));
            expect(document.querySelector('[data-anilist-feed-filtered], .aff-loading')).to.be.null;
            expect(clock.countTimers()).to.equal(0);

            const second = watchFeed(window, convertLegacy(settings({ remove: { images: true } }), '1.8.6').settings);

            expect(window.getComputedStyle(card).display).to.equal('block');
            expect(window.getComputedStyle(feed.lastElementChild).display).to.equal('none');
            second.dispose();
        } finally {
            dispose();
        }
    });
});
