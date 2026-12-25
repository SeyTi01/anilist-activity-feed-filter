import { expect } from 'chai';
import { withGlobal } from '@sinonjs/fake-timers';
import { JSDOM } from 'jsdom';
import { setImmediate } from 'node:timers/promises';

export const feedHeading = '<h2 class="section-header">Recent activity</h2>';
export const emptyScroller = '<div class="scroller"></div>';
export const loadMore = '<div class="load-more">Load More</div>';
export const scroller = `<div class="scroller">${loadMore}</div>`;

function trackObservers(window) {
    const observers = [];

    window.MutationObserver = class extends window.MutationObserver {
        constructor(callback) {
            super(callback);
            observers.push(this);
        }
    };

    return observers;
}

export function createFeedDom({ route = '/home', cards = '', after = scroller, runScripts } = {}) {
    const { window } = new JSDOM('<div class="activity-feed">' + cards + '</div>' + after, {
        url: 'https://anilist.co' + route,
        runScripts,
    });

    const { document } = window;
    const get = selector => document.querySelector(selector);
    const all = selector => Array.from(document.querySelectorAll(selector));
    const feed = get('.activity-feed');
    const clock = withGlobal(window).install({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const observers = trackObservers(window);
    const clicks = [];
    const errors = [];

    window.structuredClone ??= structuredClone;
    document.addEventListener('click', (event) => {
        if (event.target.matches('.load-more')) {
            clicks.push(event.target);
        }
    });

    window.addEventListener('error', event => errors.push(event.message));

    function byText(selector, text) {
        const element = all(selector).find(node => node.textContent === text);

        expect(element, `Missing ${selector} with text "${text}"`).to.exist;

        return element;
    }

    async function flush({ tick } = {}) {
        // Deliver AniList's mutations before advancing the loader's fake clock.
        await setImmediate();

        if (tick !== undefined) {
            clock.tick(tick);
        }
    }

    function append(cards, timing) {
        get('.activity-feed').insertAdjacentHTML('beforeend', cards);

        return flush(timing);
    }

    function visibleCards() {
        return all('.activity-entry')
            .filter(entry => window.getComputedStyle(entry).display !== 'none');
    }

    function dispose() {
        // Closing jsdom clears the document and would queue teardown mutations.
        observers.forEach(observer => observer.disconnect());
        window.close();
        clock.uninstall();
        expect(errors).to.be.empty;
    }

    return { window, document, get, all, byText, feed, append, flush, clock, observers, clicks, visibleCards, dispose };
}
