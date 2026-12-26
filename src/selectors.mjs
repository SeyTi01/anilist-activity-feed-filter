export const ACTIVITY = 'div.activity-entry';
export const FILTERED = 'data-anilist-feed-filtered';
export const LOAD_MORE = 'div.load-more';
export const FEED = '.activity-feed';

export function feedHeader(feed, descendant) {
    const selector = ':scope > .section-header' + (descendant ? ' ' + descendant : '');

    return feed.querySelector(selector) || feed.parentElement?.querySelector(selector);
}

export function inFeed(feed, card) {
    return card.closest(FEED) === feed && !card.closest('.reply-wrap');
}
