import { expect } from 'chai';
import { withGlobal } from '@sinonjs/fake-timers';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import pkg from '../package.json' with { type: 'json' };
import { config, initializeApp } from '../src/index.mjs';
import { activities, image, listActivity, textActivity, video, youtube, loadMore, scroller, settings } from './fixtures.mjs';

const script = fs.readFileSync(path.join(import.meta.dirname, '../out/activityFeedFilter.user.js'), 'utf8');
const { uncommented: liked, unliked } = activities;
const flush = () => new Promise(resolve => setImmediate(resolve));

describe('Activity feed app', () => {
    let dom;
    let document;
    let feed;
    let clock;
    let clicks;
    let scrolls;
    let errors;
    let observers;

    function start({
        route = '/home',
        cards = '',
        after = scroller,
        remove = { unliked: true },
        options,
        runOn,
        useBundle = false,
    } = {}) {
        dom = new JSDOM('<body><div class="activity-feed">' + cards + '</div>' + after, {
            url: 'https://anilist.co' + route,
            runScripts: 'outside-only',
        });
        const { window } = dom;

        document = window.document;
        feed = document.querySelector('.activity-feed');
        clock = withGlobal(window).install({ toFake: ['setTimeout', 'clearTimeout'] });
        errors = [];
        observers = [];
        window.MutationObserver = class extends window.MutationObserver {
            constructor(callback) {
                super(callback);
                observers.push(this);
            }
        };
        clicks = [];
        scrolls = 0;
        document.addEventListener('click', (event) => {
            if (event.target.matches('.load-more')) {
                clicks.push(event.target);
            }
        });
        window.addEventListener('scroll', () => scrolls++);
        window.addEventListener('error', event => errors.push(event.message));

        if (useBundle) {
            window.eval(script);
        } else {
            initializeApp(window, settings({ remove, options, runOn }));
        }
    }

    function visibleCards() {
        return Array.from(document.querySelectorAll('.activity-entry'))
            .filter(entry => dom.window.getComputedStyle(entry).display !== 'none');
    }

    async function append(html) {
        feed.insertAdjacentHTML('beforeend', html);
        await flush();
    }

    async function loadTenPages(card, lastPage = card) {
        for (let page = 1; page <= 10; page++) {
            clock.tick(200);
            await append(page === 10 ? lastPage : card);
        }

        clock.tick(200);
    }

    function continueButton() {
        return document.querySelector('.anilist-feed-limit button');
    }

    function cancelDisplay() {
        return dom.window.getComputedStyle(document.querySelector('.cancel-button')).display;
    }

    afterEach(() => {
        // Closing jsdom clears the document and would queue teardown mutations.
        observers.forEach(observer => observer.disconnect());
        dom.window.close();
        clock.uninstall();
        expect(errors).to.deep.equal([]);
    });

    it('ships a browser entry point with the package version and no active rules by default', async () => {
        start({ useBundle: true });
        expect(script).to.match(/^\/\/ ==UserScript==/);
        expect(script.match(/^\/\/ @version\s+(\S+)/m)[1]).to.equal(pkg.version);
        expect(script).not.to.match(/require\(|module\.exports|^\s*(import|export)\s/m);
        const target = config.options.targetLoadCount;

        for (let count = 1; count <= target; count++) {
            await append(count === 1 ? unliked : liked);
            clock.tick(200);
            expect(visibleCards()).to.have.length(count);
            expect(clicks).to.have.length(Math.min(count, target - 1));
        }
    });

    it('shows a temporary error and leaves the feed untouched for invalid settings', () => {
        start({ cards: unliked, options: { targetLoadCount: 0 } });
        const error = document.querySelector('.config-error-message');

        expect(error.textContent).to.include('options.targetLoadCount');
        expect(dom.window.getComputedStyle(error).position).to.equal('fixed');
        expect(observers).to.be.empty;
        expect(visibleCards()).to.have.length(1);
        clock.tick(5000);
        expect(error.isConnected).to.be.false;
        expect(document.querySelector('style')).to.be.null;
        expect(clicks).to.have.length(0);
    });

    it('combines reversed linked rules with case-insensitive strings', async () => {
        start({
            remove: { containsStrings: ['READ CHAPTER'] },
            options: {
                reverseConditions: true,
                linkedConditions: [['unliked', 'containsStrings'], ['images']],
            },
        });
        const manga = listActivity('Example manga', { manga: true, likes: 0 });

        await append(manga + liked + unliked + activities.images);
        const kept = visibleCards();

        expect(kept).to.have.length(2);
        expect(kept[0].textContent).to.include('Read chapter');
        expect(kept[1].querySelector('img')).to.exist;
    });

    for (const [kind, markup] of [
        ['native video', video],
        ['YouTube embed', youtube],
        ['legacy YouTube embed', '<span class="youtube"></span>'],
    ]) {
        it('stops treating the card as text when delayed markdown adds a ' + kind, async () => {
            start({ remove: { text: true }, cards: textActivity('') });
            expect(visibleCards()).to.be.empty;
            feed.querySelector('.markdown').innerHTML = markup;
            await flush();
            expect(visibleCards()).to.have.length(1);
        });
    }

    for (const [route, runOn, filters] of [
        ['/home?x=1', {}, true],
        ['/anime/1/Cowboy-Bebop/social', {}, true],
        ['/manga/1/social/', {}, true],
        ['/social', {}, false],
        ['/social/', { guestHome: true }, true],
        ['/user/name/', {}, false],
        ['/user/name', { profile: true }, true],
        ['/user/name/social', { profile: true }, false],
        ['/homework', {}, false],
        ['/forum/?go=/home', {}, false],
    ]) {
        it('respects route settings on ' + route, async () => {
            start({ route, runOn });
            await append(liked + unliked);
            expect(visibleCards()).to.have.length(filters ? 1 : 2);
            expect(visibleCards()[0].querySelector('.likes .count')).to.exist;
        });
    }

    it('filters existing entries and nested batches, ignoring text and unrelated elements', async () => {
        start({ cards: unliked + liked });
        expect(visibleCards()).to.have.length(1);
        await append('text<aside></aside><section>' + liked + unliked + '</section>');
        expect(visibleCards()).to.have.length(2);
        expect(feed.querySelectorAll('.likes .count')).to.have.length(2);
    });

    it('keeps hidden nodes in place for AniList and restores them on a disabled route', async () => {
        start({ cards: unliked });
        const card = feed.firstElementChild;

        expect(card).to.exist;
        expect(visibleCards()).to.be.empty;
        dom.window.history.pushState({}, '', '/forum');
        document.body.append('navigation');
        await flush();
        expect(visibleCards()).to.deep.equal([card]);
    });

    it('rescans after navigation and replacement of the feed', async () => {
        start({ route: '/social', cards: unliked });
        expect(visibleCards()).to.have.length(1);
        dom.window.history.pushState({}, '', '/home');
        document.body.append('navigation');
        await flush();
        expect(visibleCards()).to.have.length(0);
        feed.outerHTML = '<div class="activity-feed">' + liked + unliked + '</div>';
        await flush();
        expect(visibleCards()).to.have.length(1);
    });

    it('finds a late feed on an enabled route and restores it on back navigation', async () => {
        start({ route: '/forum' });
        feed.remove();
        dom.window.history.pushState({}, '', '/home');
        await flush();
        feed.innerHTML = unliked;
        document.body.prepend(feed);
        await flush();
        expect(visibleCards()).to.be.empty;
        dom.window.history.replaceState({}, '', '/forum');
        dom.window.dispatchEvent(new dom.window.PopStateEvent('popstate'));
        expect(visibleCards()).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
    });

    for (const [rule, first, second] of [['images', 'gif', 'png'], ['gifs', 'jpg', 'GIF?v=1']]) {
        it('checks every image for ' + rule + ' in delayed markdown', async () => {
            start({ remove: { [rule]: true } });
            await append(textActivity(''));
            feed.querySelector('.markdown').innerHTML = '<img src="/a.' + first + '">';
            await flush();
            expect(visibleCards()).to.have.length(1);
            feed.querySelector('.markdown').insertAdjacentHTML('beforeend', '<img src="/b.' + second + '">');
            await flush();
            expect(visibleCards()).to.have.length(0);
        });
    }

    it('waits for new cards despite unrelated mutations and expires a stalled click', async () => {
        start({ cards: liked + liked });
        clock.tick(200);
        const load = document.querySelector('.load-more');

        load.click();
        await flush();

        for (let i = 0; i < 3; i++) {
            document.body.append(document.createElement('aside'));
            await flush();
            clock.tick(200);
        }

        expect(clicks).to.have.length(1);
        expect(scrolls).to.equal(0);
        clock.tick(15000);
        expect(cancelDisplay()).to.equal('none');
        await append(unliked);
        clock.tick(200);
        expect(clicks).to.have.length(1);
    });

    it('keeps waiting when delayed markdown updates a card seen before the click', async () => {
        start({ remove: { images: true }, cards: textActivity('') + activities.text });
        clock.tick(200);
        document.querySelector('.load-more').click();
        feed.querySelector('.markdown').innerHTML = image;
        await flush();
        clock.tick(200);

        expect(visibleCards()).to.have.length(1);
        expect(clicks).to.have.length(1);
        expect(cancelDisplay()).to.equal('block');
    });

    it('uses the adjacent guest scroller and counts unique cards across clicks and scrolls', async () => {
        start({ route: '/social', runOn: { guestHome: true }, cards: unliked });
        clock.tick(200);
        expect(clicks).to.have.length(1);
        document.querySelector('.scroller').replaceChildren();
        await append(liked);
        feed.firstElementChild.append(document.createElement('div'));
        await flush();
        clock.tick(200);
        expect(scrolls).to.equal(1);
        document.querySelector('.scroller').innerHTML = loadMore;
        await append(liked);
        clock.tick(200);
        expect(clicks).to.have.length(1);
        expect(cancelDisplay()).to.equal('none');
        expect(clock.countTimers()).to.equal(0);
    });

    it('uses the nested media scroller and ignores the forum control', async () => {
        start({ route: '/anime/1/Cowboy-Bebop/social', cards: unliked + scroller, after: '<aside>' + scroller + '</aside>' });
        clock.tick(200);
        expect(clicks).to.deep.equal([feed.querySelector('.load-more')]);
        document.querySelector('.cancel-button').click();
        document.querySelector('aside .load-more').click();
        await append(unliked);
        clock.tick(200);
        expect(clicks).to.have.length(2);
        expect(clock.countTimers()).to.equal(0);
    });

    it('cancels a manual load without disabling filtering or a subsequent click', async () => {
        start({ cards: liked + liked });
        clock.tick(200);
        const load = document.querySelector('.load-more');

        load.click();
        const cancel = document.querySelector('.cancel-button');

        cancel.click();
        await append(unliked);
        clock.tick(200);
        expect(visibleCards()).to.have.length(2);
        expect(clicks).to.have.length(1);
        load.click();
        expect(document.querySelectorAll('.cancel-button')).to.have.length(1);
        expect(cancelDisplay()).to.equal('block');
        await append(unliked);
        clock.tick(200);
        expect(clicks).to.have.length(3);
    });

    it('does not restart a cancelled load when the first card arrives late', async () => {
        start();
        document.querySelector('.load-more').click();
        document.querySelector('.cancel-button').click();
        await append(unliked);
        clock.tick(200);
        expect(visibleCards()).to.be.empty;
        expect(clicks).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
    });

    it('does not restart a timed-out load when the first card arrives late', async () => {
        start();
        document.querySelector('.load-more').click();
        clock.tick(15000);
        await append(unliked);
        clock.tick(200);
        expect(clicks).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
    });

    it('drops the previous load when AniList replaces the feed during a request', async () => {
        start({ cards: unliked });
        clock.tick(200);
        expect(clicks).to.have.length(1);
        const old = feed;

        feed = document.createElement('div');
        feed.className = 'activity-feed';
        old.replaceWith(feed);
        await flush();
        expect(old.querySelector('[data-anilist-feed-filtered]')).to.be.null;
        expect(clock.countTimers()).to.equal(0);
        await append(liked + liked);
        clock.tick(200);
        expect(clicks).to.have.length(1);
    });

    it('stops a queued load when leaving the feed', async () => {
        start({ cards: unliked });
        dom.window.history.pushState({}, '', '/forum');
        clock.tick(200);
        expect(clicks).to.have.length(0);
        expect(clock.countTimers()).to.equal(0);
    });

    it('keeps progress through a scroll-only pause and stops when the original target is met', async () => {
        start({
            route: '/anime/1/Cowboy-Bebop/social',
            remove: { uncommented: true },
            cards: activities.text + '<div class="scroller"></div>',
            after: '<aside>' + scroller + '</aside>',
        });
        const first = feed.firstElementChild;

        await loadTenPages(activities.uncommented);
        expect(scrolls).to.equal(10);
        expect(document.querySelector('.anilist-feed-limit').textContent).to.include('Search limit reached');
        expect(continueButton().textContent).to.equal('Continue loading');
        expect(cancelDisplay()).to.equal('none');
        expect(clock.countTimers()).to.equal(0);

        continueButton().click();
        expect(continueButton()).to.be.null;
        expect(scrolls).to.equal(11);
        expect(clicks).to.be.empty;
        expect(cancelDisplay()).to.equal('block');
        await append(activities.text + activities.uncommented);
        clock.tick(200);
        expect(visibleCards()).to.deep.equal([first, feed.lastElementChild.previousElementSibling]);
        expect(scrolls).to.equal(11);
        expect(continueButton()).to.be.null;
        expect(clock.countTimers()).to.equal(0);
    });

    it('counts the immediate click against each fresh ten-attempt budget', async () => {
        start({ cards: unliked });
        await loadTenPages(unliked);
        expect(clicks).to.have.length(10);
        const controls = document.querySelector('.scroller');

        controls.innerHTML = loadMore;
        continueButton().click();
        expect(clicks).to.have.length(11);
        expect(clicks.at(-1)).to.equal(controls.firstElementChild);
        await loadTenPages(unliked);
        expect(clicks).to.have.length(20);
        expect(clock.countTimers()).to.equal(0);
        continueButton().click();
        expect(clicks).to.have.length(21);
        document.querySelector('.cancel-button').click();
        await append(unliked);
        clock.tick(200);
        expect(clicks).to.have.length(21);
        expect(continueButton()).to.be.null;
        expect(clock.countTimers()).to.equal(0);
    });

    it('expires a continued request without offering another attempt on a late response', async () => {
        start({ cards: unliked });
        await loadTenPages(unliked);
        continueButton().click();
        clock.tick(15000);
        expect(cancelDisplay()).to.equal('none');
        await append(unliked);
        clock.tick(200);
        expect(continueButton()).to.be.null;
        expect(clicks).to.have.length(11);
    });

    it('skips the prompt when page ten meets the target', async () => {
        start({ cards: liked });
        await loadTenPages(unliked, liked);
        expect(clicks).to.have.length(10);
        expect(continueButton()).to.be.null;
        expect(clock.countTimers()).to.equal(0);
    });

    it('skips the prompt when the feed ends on page ten', async () => {
        start({ cards: unliked });
        document.addEventListener('click', () => {
            if (clicks.length === 10) {
                document.querySelector('.scroller').remove();
            }
        });
        await loadTenPages(unliked);
        expect(clicks).to.have.length(10);
        expect(continueButton()).to.be.null;
    });

    it('dismisses the prompt if later cards fill the target without another click', async () => {
        start({ cards: liked });
        await loadTenPages(unliked);
        await append(unliked);
        expect(continueButton()).to.exist;
        expect(clock.countTimers()).to.equal(0);
        await append(liked);
        expect(continueButton()).to.be.null;
        expect(clicks).to.have.length(10);
    });

    it('dismisses the prompt for a native Load More click or a feed replacement', async () => {
        start({ cards: unliked });
        await loadTenPages(unliked);
        const previous = continueButton();

        document.querySelector('.load-more').click();
        expect(continueButton()).to.be.null;
        previous.click();
        expect(clicks).to.have.length(11);
        await append(unliked);
        await loadTenPages(unliked);
        expect(continueButton()).to.exist;
        feed.replaceWith(feed.cloneNode(false));
        await flush();
        expect(continueButton()).to.be.null;
        expect(clock.countTimers()).to.equal(0);
    });
});
