import { expect } from 'chai';
import { withGlobal } from '@sinonjs/fake-timers';
import { JSDOM } from 'jsdom';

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

    const feed = document.querySelector('.activity-feed');
    const clock = withGlobal(window).install({ toFake: ['setTimeout', 'clearTimeout'] });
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

    function visibleCards() {
        return Array.from(document.querySelectorAll('.activity-entry'))
            .filter(entry => window.getComputedStyle(entry).display !== 'none');
    }

    function dispose() {
        // Closing jsdom clears the document and would queue teardown mutations.
        observers.forEach(observer => observer.disconnect());
        window.close();
        clock.uninstall();
        expect(errors).to.be.empty;
    }

    return { window, document, feed, clock, observers, clicks, visibleCards, dispose };
}
