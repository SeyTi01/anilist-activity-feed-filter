import { expect } from 'chai';
import { convertLegacy, defaultSettings, watchFeed } from '../src/index.mjs';
import { activities, feedHeading, createEditorDom, createFeedDom, image, emptyScroller, loadMore, markCopies, scroller, settings, textActivity } from './fixtures/index.mjs';

describe('Feed lifecycle', () => {
    it('retires the old Filters button and offers setup on the remounted feed', async () => {
        const { get, feed, flush, dispose } = createEditorDom();

        try {
            const open = get('.aff-open');

            feed.remove();
            await flush();
            open.click();
            expect(get('dialog')).to.be.null;
            get('.scroller').before(feed);
            await flush();
            expect(get('.aff-banner')).to.be.null;
            get('.aff-open').click();
            expect(get('dialog')).to.exist;
        } finally {
            dispose();
        }
    });

    it('clears markers even on unobserved clones and releases styles, listeners and timers before restarting', async () => {
        const { window, get, feed, append, clock, dispose } = createFeedDom({ cards: activities.unliked });

        try {
            const load = get('.load-more');
            const card = feed.firstElementChild;
            const first = watchFeed(window, convertLegacy(settings({ remove: { unliked: true } }), '1.8.6').settings);

            expect(window.getComputedStyle(card).display).to.equal('none');
            load.click();
            expect(get('.anilist-feed-cancel')).to.exist;
            feed.append(card.cloneNode(true));
            first.dispose();
            expect(feed.querySelector('[data-anilist-feed-filtered]')).to.be.null;
            expect(get('style, .aff-loading')).to.be.null;
            expect(clock.countTimers()).to.equal(0);

            load.click();
            window.dispatchEvent(new window.PopStateEvent('popstate'));
            await append(activities.images);
            expect(get('[data-anilist-feed-filtered], .aff-loading')).to.be.null;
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
    const viewHeader = '<h2 class="section-header"><div class="feed-select"><div class="feed-type-toggle"><div class="active">Global</div><div>Self</div></div></div></h2>';
    let dom;

    function selectView(tab) {
        tab.parentElement.querySelector('.active').classList.remove('active');
        tab.classList.add('active');
    }

    afterEach(() => dom.dispose());

    it('finishes a quick load without revealing the search card', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text });
        const { get, window, clicks, clock, append } = dom;

        clock.tick(200);
        expect(clicks).to.have.length(1);
        const panel = get('.aff-loading');

        expect(window.getComputedStyle(panel).display).to.equal('none');
        await append(activities.text, { tick: 200 });
        expect(panel.isConnected).to.be.false;
        expect(clock.countTimers()).to.equal(0);
    });

    it('reveals current progress one second into a search even across page requests', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text.repeat(2) });
        const { get, window, clicks, clock, append } = dom;

        clock.tick(200);
        get('.load-more').click();
        clock.tick(500);
        await append(activities.text, { tick: 499 });
        expect(clicks).to.have.length(2);
        const panel = get('.aff-loading');

        expect(window.getComputedStyle(panel).display).to.equal('none');
        clock.tick(1);
        expect(window.getComputedStyle(panel).display).to.equal('flex');
        expect(panel.textContent).to.include('1 of 2 found');
        get('.anilist-feed-cancel').click();
        expect(panel.isConnected).to.be.false;
    });

    it('waits on an empty native scroller and starts only when a Load More button appears', async () => {
        dom = createEditorDom({ initial: defaultSettings(), after: emptyScroller });
        const { get, window, clicks, clock, flush } = dom;
        let scrolls = 0;

        window.addEventListener('scroll', () => scrolls++);
        clock.tick(16000);
        expect(scrolls).to.equal(0);
        expect(get('.aff-feed-status').textContent).to.include('Waiting for activities');
        get('.scroller').innerHTML = loadMore;
        await flush({ tick: 1200 });
        expect(clicks).to.have.length(1);
        expect(get('.aff-feed-status')).to.be.null;
        expect(get('.aff-loading').textContent).to.include('0 of 2 found · total activities');
        const stop = get('.anilist-feed-cancel');

        expect(stop.textContent).to.equal('Stop search');
        stop.focus();
        stop.click();
        expect(dom.document.activeElement).to.equal(get('.aff-open'));
        expect(get('.aff-loading')).to.be.null;
    });

    it('starts on Apply with an empty feed and a usable Load More button', async () => {
        dom = createEditorDom();
        const { get, open, apply, clicks, clock } = dom;

        open();
        await apply();
        clock.tick(200);
        expect(clicks).to.have.length(1);
        expect(get('.anilist-feed-cancel')).to.exist;
    });

    it('ignores the previous Load More button when an empty replacement mounts after a gap', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text });
        const { get, feed, clock, clicks, flush } = dom;
        const trigger = get('.scroller');

        clock.tick(200);
        feed.remove();
        await flush();
        trigger.before(feed.cloneNode(false));
        await flush({ tick: 200 });
        expect(clicks).to.have.length(1);
        expect(get('.aff-feed-status').textContent).to.include('Waiting for activities');
        trigger.innerHTML = loadMore;
        await flush({ tick: 200 });
        expect(clicks).to.have.length(2);
        expect(clicks[1]).to.equal(get('.load-more'));
    });

    it('returns keyboard focus to the replacement Filters button when a remount ends a search', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text });
        const { get, clock, feed, document, flush } = dom;
        const previous = get('.aff-open');

        clock.tick(1200);
        get('.anilist-feed-cancel').focus();
        feed.replaceWith(feed.cloneNode(false));
        await flush();
        expect(previous.isConnected).to.be.false;
        expect(document.activeElement).to.equal(get('.aff-open'));
        expect(get('.aff-loading')).to.be.null;
    });

    it('replaces cloned results and restores focus to the new feed controls', async () => {
        const initial = defaultSettings();
        const cards = feedHeading + activities.uncommented;

        initial.shared.groups = [['uncommented']];
        dom = createEditorDom({ initial, cards, after: '' });
        const { get, all, clock, feed, document, flush } = dom;

        clock.tick(200);
        const replacement = feed.cloneNode(true);

        feed.replaceWith(replacement);
        get('.aff-edit-filters').focus();
        await flush();
        expect(document.activeElement).to.equal(get('.aff-open'));
        clock.tick(200);
        expect(all('.aff-feed-status')).to.have.length(1);
        get('.aff-pause-filters').click();
        expect(get('.aff-pause').textContent).to.equal('Resume');
    });

    it('retires Scroll and Retry controls when AniList replaces the feed', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text });
        const { get, feed, window, clock, clicks, flush } = dom;
        const trigger = get('.load-more');
        let scrolls = 0;

        trigger.getBoundingClientRect = () => ({ top: window.innerHeight + 1 });
        trigger.scrollIntoView = () => scrolls++;
        clock.tick(200);
        const scroll = get('.aff-scroll');

        clock.tick(15000);
        const retry = get('.aff-retry');

        feed.replaceWith(feed.cloneNode(true));
        await flush({ tick: 200 });
        scroll.click();
        expect(scrolls).to.equal(0);
        get('.aff-scroll').click();
        expect(scrolls).to.equal(1);
        clock.tick(15000);
        retry.click();
        expect(clicks).to.have.length(2);
        get('.aff-retry').click();
        expect(clicks).to.have.length(3);
    });

    it('explains a fully filtered last page and offers to edit or reveal its activities', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['uncommented']];
        dom = createEditorDom({ initial, cards: activities.uncommented.repeat(2), after: '' });
        const { get, clock, visibleCards } = dom;

        clock.tick(200);
        expect(get('.aff-feed-status').textContent).to.include('All 2 loaded activities hidden').and.to.include('No more results');
        get('.aff-edit-filters').click();
        expect(get('dialog')).to.exist;
        get('.aff-cancel').click();
        get('.aff-pause-filters').click();
        expect(visibleCards()).to.have.length(2);
        expect(get('.aff-feed-status')).to.be.null;
        expect(get('.aff-pause').textContent).to.equal('Resume');
    });

    it('distinguishes an exhausted feed below the minimum from an empty feed', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: '<h2 class="section-header"></h2>' + activities.text, after: '' });
        const { get, clock, flush, stop } = dom;

        clock.tick(200);
        await flush();
        expect(get('.aff-feed-status').textContent).to.include('No more results').and.to.include('1 of 2 found');
        expect(get('.aff-retry, .aff-loading')).to.be.null;
        stop();
        expect(get('.aff-feed-status')).to.be.null;
    });

    it('retries a timeout without counting older activities or losing manual progress and focus', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text.repeat(2) });
        const { get, clock, feed, append, clicks, flush, document } = dom;

        clock.tick(200);
        get('.load-more').click();
        await append(activities.text, { tick: 200 });
        expect(clicks).to.have.length(2);
        clock.tick(1000);
        get('.anilist-feed-cancel').focus();
        clock.tick(15000);
        await flush();
        expect(get('.aff-loading')).to.be.null;
        expect(get('.aff-feed-status').textContent).to.include('Loading timed out').and.to.include('1 of 2 found · new activities');
        expect(feed.lastElementChild).to.equal(get('.aff-feed-status'));
        expect(feed.nextElementSibling).to.equal(get('.scroller'));
        expect(clock.countTimers()).to.equal(0);
        expect(document.activeElement).to.equal(get('.aff-open'));
        const retry = get('.aff-retry');

        retry.focus();
        retry.click();
        expect(clicks).to.have.length(3);
        expect(get('.aff-feed-status')).to.be.null;
        expect(document.activeElement).to.equal(get('.anilist-feed-cancel'));
        expect(get('.aff-loading').textContent).to.include('1 of 2 found · new activities');
        await append(activities.text, { tick: 200 });
        expect(get('.aff-loading, .aff-feed-status')).to.be.null;
        expect(document.activeElement).to.equal(get('.aff-open'));
        retry.click();
        expect(clicks).to.have.length(3);
    });

    it('keeps a manual search result near the native scroller without retriggering a search on a headed feed', async () => {
        const cards = feedHeading + activities.text.repeat(2) + scroller;

        dom = createEditorDom({ initial: defaultSettings(), cards, after: '' });
        const { get, all, clock, feed, clicks, flush } = dom;
        const trigger = get('.scroller');

        clock.tick(200);
        get('.load-more').click();
        clock.tick(15000);
        await flush();
        expect(trigger.previousElementSibling).to.equal(get('.aff-feed-status'));
        expect(clock.countTimers()).to.equal(0);
        get('.aff-retry').click();
        trigger.insertAdjacentHTML('beforebegin', activities.text);
        trigger.remove();
        await flush({ tick: 200 });
        await flush();
        expect(feed.lastElementChild).to.equal(get('.aff-feed-status'));
        expect(get('.aff-feed-status').textContent).to.include('No more results').and.to.include('1 of 2 found · new activities');
        expect(all('.aff-feed-status, .aff-loading')).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
        expect(clicks).to.have.length(2);
    });

    it('dismisses the ten-attempt limit without requesting another page when late activities arrive', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['uncommented']];
        dom = createEditorDom({ initial, cards: activities.uncommented });
        const { get, clock, clicks, append, document } = dom;

        for (let page = 0; page < 10; page++) {
            clock.tick(200);
            await append(activities.uncommented);
        }

        clock.tick(200);
        const dismiss = get('.aff-dismiss-search');

        dismiss.focus();
        dismiss.click();
        expect(document.activeElement).to.equal(get('.aff-open'));
        await append(activities.uncommented, { tick: 200 });
        expect(clicks).to.have.length(10);
        expect(get('.aff-loading')).to.be.null;
        expect(get('.aff-feed-status').textContent).to.include('All 12 loaded activities hidden');
    });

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
        await flush({ tick: 200 });
        expect(get('.aff-loading')).to.be.null;
        expect(clock.countTimers()).to.equal(0);
    });

    it('observes only the current parent view switch even when the feed has its own heading', async () => {
        const cards = feedHeading + activities.text;

        dom = createEditorDom({ initial: defaultSettings(), cards });
        const { get, feed, clock, flush, document } = dom;

        feed.insertAdjacentHTML('beforebegin', viewHeader);
        await flush({ tick: 200 });
        expect(get('.aff-loading')).to.exist;
        const old = get('.feed-type-toggle');
        const aside = document.createElement('aside');

        document.body.append(aside);
        aside.append(old.closest('h2'));
        feed.insertAdjacentHTML('beforebegin', viewHeader);
        await flush();
        selectView(old.lastElementChild);
        await flush();
        expect(get('.aff-loading')).to.exist;
        selectView(get('.feed-type-toggle').lastElementChild);
        await flush();
        expect(get('.aff-loading')).to.be.null;
        expect(clock.countTimers()).to.equal(0);
    });

    it('releases hidden cards even when AniList clears the old view after switching tabs', async () => {
        const initial = defaultSettings();
        const cards = viewHeader + '<section>' + activities.uncommented + '</section>';

        initial.shared.groups = [['uncommented']];
        dom = createEditorDom({ initial, cards });
        const { get, flush } = dom;
        const wrapper = get('section');
        const card = wrapper.firstElementChild;

        expect(card.hasAttribute('data-anilist-feed-filtered')).to.be.true;
        selectView(get('.feed-type-toggle').lastElementChild);
        await flush();
        wrapper.remove();
        wrapper.replaceChildren();
        await flush();
        expect(card.hasAttribute('data-anilist-feed-filtered')).to.be.false;
    });

    it('accepts a reused card after its previous view’s delayed ID changes to another activity', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: viewHeader + activities.text.repeat(2) });
        const { get, all, clock, clicks, flush } = dom;
        const [reused, removed] = all('.activity-entry');

        clock.tick(200);
        selectView(get('.feed-type-toggle').lastElementChild);
        await flush();
        reused.dataset.activityId = '12';
        await flush({ tick: 200 });
        expect(clicks).to.be.empty;
        removed.remove();
        reused.dataset.activityId = '13';
        await flush({ tick: 200 });
        expect(clicks).to.have.length(1);
        expect(get('.aff-loading').textContent).to.include('1 of 2 found');
    });

    it('restarts on a native view change and ends the previous search immediately, including on an empty view', async () => {
        dom = createEditorDom({
            route: '/anime/1/Cowboy-Bebop/social',
            initial: defaultSettings(),
            cards: viewHeader + activities.text + activities.text + scroller,
            after: '',
        });

        const { get, all, append, clicks, clock, flush } = dom;
        const [global, self] = all('.feed-type-toggle > div');

        function emptyView() {
            all('.activity-entry, .scroller').forEach(element => element.remove());
        }

        clock.tick(200);
        expect(clicks).to.be.empty;
        selectView(self);
        emptyView();
        await flush();
        selectView(global);
        await append(activities.text + scroller, { tick: 200 });
        expect(clicks).to.have.length(1);
        expect(get('.anilist-feed-cancel')).to.exist;
        selectView(self);
        await flush();
        expect(get('.aff-loading')).to.be.null;
        get('.markdown').textContent = 'Old Global card updated while Self is loading';
        await flush({ tick: 200 });
        expect(clicks).to.have.length(1);
        emptyView();
        await flush();
        clock.tick(16000);
        expect(clicks).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
        selectView(global);
        await flush();
        await append(activities.text + scroller, { tick: 200 });
        expect(clicks).to.have.length(2);
    });

    for (const manual of [false, true]) {
        it('rechecks late images after an apparently complete ' + (manual ? 'manual' : 'initial') + ' batch', async () => {
            const initial = defaultSettings();
            const page = activities.text + textActivity('');

            initial.shared.groups = [['images']];
            dom = createEditorDom({ initial, cards: page });
            const { get, feed, append, clock, clicks, flush } = dom;

            clock.tick(500);

            if (manual) {
                get('.load-more').click();
                await append(page);
                clock.tick(500);
            }

            expect(get('.aff-loading')).to.be.null;
            feed.lastElementChild.querySelector('.markdown').innerHTML = image;
            await flush({ tick: 200 });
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
            await flush({ tick: 200 });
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

    it('remembers a page response even if its activity disappears before loading settles', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text.repeat(2) });
        const { get, feed, clock, clicks, flush } = dom;
        const fresh = discussion(12);

        clock.tick(200);
        get('.load-more').click();
        feed.append(fresh);
        get('.scroller').remove();
        await flush();
        clock.tick(50);
        fresh.remove();
        await flush();
        clock.tick(100);
        expect(get('.aff-feed-status').textContent).to.include('No more results').and.to.include('0 of 2 found · new activities');
        expect(clicks).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
    });

    it('reports the end of a timed-out batch only after a new activity arrives and pagination ends', async () => {
        dom = createEditorDom({ initial: defaultSettings() });
        const { get, feed, clock, clicks, flush } = dom;
        const trigger = get('.scroller');

        feed.append(discussion(1), discussion(2));
        await flush({ tick: 200 });
        get('.load-more').click();
        clock.tick(15000);
        feed.firstElementChild.replaceWith(discussion(1));
        trigger.remove();
        await flush();
        expect(get('.aff-feed-status').textContent).to.include('Loading timed out');
        expect(get('.aff-retry')).to.be.null;
        feed.after(trigger);
        const late = discussion(3);

        feed.append(late);
        await flush();
        expect(get('.aff-retry')).to.exist;
        expect(get('.aff-feed-status').textContent).to.include('1 of 2 found · new activities');
        trigger.remove();
        await flush();
        expect(get('.aff-feed-status').textContent).to.include('No more results').and.to.include('1 of 2 found · new activities');
        expect(get('.aff-retry, .aff-loading')).to.be.null;
        late.remove();
        await flush();
        expect(get('.aff-feed-status').textContent).to.include('No more results').and.to.include('0 of 2 found · new activities');
        expect(clock.countTimers()).to.equal(0);
        expect(clicks).to.have.length(1);
    });

    it('does not count a redraw of a seen ID as a page response or postpone the no-card timeout', async () => {
        dom = createEditorDom({ initial: defaultSettings() });
        const { get, feed, clock, clicks, flush } = dom;

        feed.append(discussion(1), discussion(2));
        await flush({ tick: 200 });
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

    for (const [first, delay] of [['original', 0], ['redraw', 0], ['original', 50], ['redraw', 50]]) {
        it(`keeps waiting when the ${first} gets its ID first and the other copy follows ${delay} ms later`, async () => {
            dom = createEditorDom({ initial: defaultSettings(), cards: activities.text.repeat(2) });
            const { get, feed, clock, clicks, flush } = dom;
            const original = feed.firstElementChild;
            const copy = original.cloneNode(true);
            const [earlier, later] = first === 'original' ? [original, copy] : [copy, original];

            clock.tick(200);
            get('.load-more').click();
            markCopies([earlier]);
            feed.append(copy);

            if (delay) {
                await flush();
                clock.tick(delay);
            }

            markCopies([later]);
            await flush();
            clock.tick(200 - delay);
            expect(get('.aff-loading').textContent).to.include('0 of 2 found · new activities');
            expect(clicks).to.have.length(1);
            clock.tick(14800);
            expect(get('.aff-feed-status').textContent).to.include('Loading timed out');
        });
    }

    it('preserves the original timeout when an apparent response repeats the previous page of the same batch', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text.repeat(2) });
        const { get, feed, append, clock, clicks, flush } = dom;

        clock.tick(200);
        get('.load-more').click();
        await append(activities.text);
        clock.tick(150);
        expect(clicks).to.have.length(2);
        const previous = feed.lastElementChild;

        clock.tick(14900);
        await append(activities.text);
        clock.tick(50);
        markCopies([previous, feed.lastElementChild]);
        await flush();
        clock.tick(49);
        expect(get('.aff-loading').textContent).to.include('1 of 2 found · new activities');
        clock.tick(1);
        expect(get('.aff-feed-status').textContent).to.include('Loading timed out');
        expect(clicks).to.have.length(2);
        expect(clock.countTimers()).to.equal(0);
    });

    it('honors a genuinely new hidden card that arrives with a redraw just before the deadline', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['uncommented']];
        dom = createEditorDom({ initial, cards: activities.text });
        const { get, all, append, clock, clicks, flush } = dom;

        clock.tick(150);
        expect(clicks).to.have.length(1);
        clock.tick(14900);
        await append(activities.text + activities.uncommented);
        expect(clock.countTimers()).to.equal(1);
        const [original, copy, fresh] = all('.activity-entry');

        clock.tick(50);
        markCopies([original, copy]);
        fresh.dataset.activityId = '456';
        await flush();
        clock.tick(100);
        expect(clicks).to.have.length(2);
        expect(get('.aff-loading').textContent).to.include('1 of 2 found');
        get('.anilist-feed-cancel').click();
        expect(clock.countTimers()).to.equal(0);
    });

    for (const redraw of [false, true]) {
        it('counts only new IDs when AniList moves the permalink dropdown and ' + (redraw ? 'redraws' : 'repeats') + ' existing cards', async () => {
            dom = createEditorDom({ initial: defaultSettings() });
            const { get, feed, document, clicks, flush } = dom;

            feed.append(discussion(1), discussion(2));
            await flush({ tick: 200 });
            document.body.append(get('.extras-dropdown'));
            await flush();
            get('.load-more').click();

            if (redraw) {
                feed.replaceChildren(discussion(1), discussion(2));
            } else {
                feed.append(discussion(2));
            }

            feed.append(discussion(3), discussion(3));
            await flush({ tick: 200 });
            expect(clicks).to.have.length(2);
            expect(get('.aff-loading').textContent).to.include('1 of 2 found');
            feed.append(discussion(4));
            await flush({ tick: 200 });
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

        markCopies(all('.activity-entry'));
        await flush({ tick: 200 });
        expect(clicks).to.have.length(1);
    });

    it('releases a card moved into a reply without counting it towards the feed target', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['uncommented']];
        dom = createEditorDom({ initial, cards: activities.text + activities.uncommented });
        const { get, feed, clicks, flush } = dom;
        const moved = feed.lastElementChild;

        expect(moved.hasAttribute('data-anilist-feed-filtered')).to.be.true;
        get('.reply-wrap').append(moved);
        await flush({ tick: 200 });
        expect(moved.hasAttribute('data-anilist-feed-filtered')).to.be.false;
        expect(clicks).to.have.length(1);
        expect(get('.aff-loading').textContent).to.include('1 of 2 found');
    });

    it('drops cards from a detached wrapper even when AniList immediately clears that wrapper', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text + '<section>' + activities.text + '</section>' });
        const { get, clock, clicks, flush } = dom;
        const wrapper = get('section');

        clock.tick(200);
        wrapper.remove();
        wrapper.replaceChildren();
        await flush({ tick: 200 });
        expect(clicks).to.have.length(1);
        expect(get('.aff-loading').textContent).to.include('1 of 2 found');
    });
});
