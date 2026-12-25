import { expect } from 'chai';
import { convertLegacy, defaultSettings, watchFeed } from '../src/index.mjs';
import { activities, createEditorDom, createFeedDom, image, scroller, settings, textActivity } from './fixtures/index.mjs';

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

describe('Loading the current batch', () => {
    let dom;

    afterEach(() => dom.dispose());

    it('offers to scroll to the offscreen native scroller without moving the reader automatically', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text + scroller, after: '' });
        const { get, window, clock, clicks, flush } = dom;
        const trigger = get('.scroller');
        let top = window.innerHeight + 400;

        trigger.getBoundingClientRect = () => ({ top });

        trigger.scrollIntoView = () => {
            top = 300;
            window.dispatchEvent(new window.Event('scroll'));
        };

        get('.load-more').onclick = () => trigger.replaceChildren();
        clock.tick(200);
        await flush();
        expect(clicks).to.have.length(1);
        expect(top).to.be.greaterThan(window.innerHeight);
        expect(get('.aff-scroll').textContent).to.equal('Scroll down to continue');
        get('.aff-scroll').click();
        expect(top).to.equal(300);
        expect(get('.aff-scroll')).to.be.null;
        expect(get('.anilist-feed-cancel')).to.exist;
        trigger.insertAdjacentHTML('beforebegin', activities.text);
        await flush();
        clock.tick(200);
        expect(get('.aff-loading')).to.be.null;
        expect(clock.countTimers()).to.equal(0);
    });

    it('restarts on a native view change and ends the previous search immediately, including on an empty view', async () => {
        const header = '<h2 class="section-header"><div class="feed-select"><div class="feed-type-toggle"><div class="active">Global</div><div>Self</div></div></div></h2>';

        dom = createEditorDom({
            route: '/anime/1/Cowboy-Bebop/social',
            initial: defaultSettings(),
            cards: header + activities.text + activities.text + scroller,
            after: '',
        });

        const { get, all, feed, clicks, clock, flush } = dom;
        const [global, self] = all('.feed-type-toggle > div');

        function select(tab) {
            get('.feed-type-toggle > .active').classList.remove('active');
            tab.classList.add('active');
        }

        function emptyView() {
            all('.activity-entry, .scroller').forEach(element => element.remove());
        }

        clock.tick(200);
        expect(clicks).to.be.empty;
        select(self);
        emptyView();
        await flush();
        select(global);
        feed.insertAdjacentHTML('beforeend', activities.text + scroller);
        await flush();
        clock.tick(200);
        expect(clicks).to.have.length(1);
        expect(get('.anilist-feed-cancel')).to.exist;
        select(self);
        await flush();
        expect(get('.aff-loading')).to.be.null;
        get('.markdown').textContent = 'Old Global card updated while Self is loading';
        await flush();
        clock.tick(200);
        expect(clicks).to.have.length(1);
        emptyView();
        await flush();
        clock.tick(16000);
        expect(clicks).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
        select(global);
        await flush();
        feed.insertAdjacentHTML('beforeend', activities.text + scroller);
        await flush();
        clock.tick(200);
        expect(clicks).to.have.length(2);
    });

    for (const manual of [false, true]) {
        it('rechecks late images after an apparently complete ' + (manual ? 'manual' : 'initial') + ' batch', async () => {
            const initial = defaultSettings();
            const page = activities.text + textActivity('');

            initial.shared.groups = [['images']];
            dom = createEditorDom({ initial, cards: page });
            const { get, feed, clock, clicks, flush } = dom;

            clock.tick(500);

            if (manual) {
                get('.load-more').click();
                feed.insertAdjacentHTML('beforeend', page);
                await flush();
                clock.tick(500);
            }

            expect(get('.aff-loading')).to.be.null;
            feed.lastElementChild.querySelector('.markdown').innerHTML = image;
            await flush();
            clock.tick(200);
            expect(clicks).to.have.length(manual ? 2 : 1);
            expect(get('.aff-loading').textContent).to.include('1 of 2 found');
        });
    }

    for (const stop of ['cancel', 'timeout']) {
        it('responds to late pagination without restarting after ' + stop, async () => {
            dom = createEditorDom({ initial: defaultSettings(), cards: activities.text, after: '' });
            const { get, feed, clicks, clock, flush } = dom;

            clock.tick(500);
            feed.insertAdjacentHTML('afterend', scroller);
            await flush();
            clock.tick(200);
            expect(clicks).to.have.length(1);

            if (stop === 'cancel') {
                get('.anilist-feed-cancel').click();
            } else {
                clock.tick(15000);
            }

            get('.scroller').outerHTML = scroller;
            feed.firstElementChild.querySelector('.markdown').innerHTML = image;
            await flush();
            clock.tick(500);
            expect(clicks).to.have.length(1);
            expect(clock.countTimers()).to.equal(0);
        });
    }

    function discussion(id) {
        const template = dom.document.createElement('template');

        template.innerHTML = activities.text;
        const card = template.content.firstElementChild;

        card.querySelector('.time').innerHTML = `<div class="extras-dropdown"><a href="/activity/${id}">Permalink</a></div>`;

        return card;
    }

    it('does not count a redraw of a seen ID as a page response or postpone the no-card timeout', async () => {
        dom = createEditorDom({ initial: defaultSettings() });
        const { get, feed, clock, clicks, flush } = dom;

        feed.append(discussion(1), discussion(2));
        await flush();
        clock.tick(200);
        get('.load-more').click();
        clock.tick(14900);
        feed.firstElementChild.replaceWith(discussion(1));
        await flush();
        clock.tick(100);
        expect(get('.anilist-feed-cancel')).to.be.null;
        clock.tick(200);
        expect(clicks).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
    });

    for (const redraw of [false, true]) {
        it('counts unique new activity links when AniList ' + (redraw ? 'redraws' : 'repeats') + ' existing cards', async () => {
            dom = createEditorDom({ initial: defaultSettings() });
            const { get, feed, document, clock, clicks, flush } = dom;

            feed.append(discussion(1), discussion(2));
            await flush();
            clock.tick(200);
            document.body.append(get('.extras-dropdown'));
            await flush();
            get('.load-more').click();

            if (redraw) {
                feed.replaceChildren(discussion(1), discussion(2));
            } else {
                feed.append(discussion(2));
            }

            feed.append(discussion(3), discussion(3));
            await flush();
            clock.tick(200);
            expect(clicks).to.have.length(2);
            expect(get('.aff-loading').textContent).to.include('1 of 2 found');
            feed.append(discussion(4));
            await flush();
            clock.tick(200);
            expect(clicks).to.have.length(2);
            expect(get('.aff-loading')).to.be.null;
        });
    }

    it('keeps independent cards distinct when their posts link to the same activity', () => {
        const card = textActivity('<a href="/activity/123">Original post</a>');

        dom = createEditorDom({ initial: defaultSettings(), cards: card + card });
        dom.clock.tick(200);
        expect(dom.clicks).to.be.empty;
    });

    it('recounts cards whose activity IDs arrive after the initial render', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text + activities.text });
        const { all, clock, clicks, flush } = dom;

        clock.tick(200);

        for (const card of all('.activity-entry')) {
            card.dataset.activityId = '123';
        }

        await flush();
        clock.tick(200);
        expect(clicks).to.have.length(1);
    });

    it('drops cards from a detached wrapper even when AniList immediately clears that wrapper', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text + '<section>' + activities.text + '</section>' });
        const { get, clock, clicks, flush } = dom;
        const wrapper = get('section');

        clock.tick(200);
        wrapper.remove();
        wrapper.replaceChildren();
        await flush();
        clock.tick(200);
        expect(clicks).to.have.length(1);
        expect(get('.aff-loading').textContent).to.include('1 of 2 found');
    });
});
