import { expect } from 'chai';
import { withGlobal } from '@sinonjs/fake-timers';
import { JSDOM } from 'jsdom';
import { config } from '../src/index.mjs';

function count(value) {
    return value ? `<span class="count">${value}</span>` : '';
}

function activityCard(type, content, { replies = 1, likes = 1 } = {}) {
    return `<div class="activity-entry activity-${type}">
        <div class="wrap">
            ${content}
            <div class="time">1 minute ago</div>
            <div class="actions">
                <div class="action replies">${count(replies)}</div>
                <div class="action likes">
                    <div class="like-wrap activity">
                        <div class="users"></div>
                        <div class="button">${count(likes)}</div>
                    </div>
                </div>
            </div>
        </div>
        <div class="reply-wrap"></div>
    </div>`;
}

function listActivity(title, { manga = false, ...counts } = {}) {
    const status = manga ? 'Read chapter 1 of' : 'Watched episode 1 of';

    return activityCard(manga ? 'manga_list' : 'anime_list', `
        <div class="list">
            <a class="cover"></a>
            <div class="details">
                <a class="name">Example</a>
                <div class="status">${status} <a class="title">${title}</a></div>
                <a class="avatar"></a>
            </div>
        </div>`, counts);
}

function textActivity(markdown, { message = false, ...counts } = {}) {
    return activityCard(message ? 'message' : 'text', `
        <div class="text">
            <div class="header"><a class="avatar"></a><a class="name">Example</a></div>
            <div class="activity-markdown">
                <div class="markdown">${markdown}</div>
            </div>
        </div>`, counts);
}

const image = '<p><img src="https://example.org/still.png" alt=""></p>';
const video = '<center><video muted loop autoplay controls><source src="https://example.org/clip.webm"></video></center>';
const youtube = '<p><lite-youtube class="youtube" videoid="example"><button type="button"></button></lite-youtube></p>';

const activities = {
    unliked: listActivity('Example anime', { likes: 0 }),
    uncommented: listActivity('Example anime', { replies: 0 }),
    text: textActivity('<p>Text post</p>'),
    message: textActivity('<p>Message</p>', { message: true }),
    images: textActivity(image),
    imagesUnliked: textActivity(image, { likes: 0 }),
    imagesVideos: textActivity(image + video),
    gif: textActivity('<center><img src="https://example.org/animation.gif" alt=""></center>'),
    videos: textActivity(video),
    videosYoutube: textActivity(youtube),
    videosUncommented: textActivity(video, { replies: 0 }),
    containsString1: listActivity('String1'),
    containsString2: listActivity('String2', { manga: true }),
    containsStrings: listActivity('String1 String2'),
};

const loadMore = '<div class="load-more">Load More</div>';
const scroller = `<div class="scroller">${loadMore}</div>`;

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

function settings({ remove, options, runOn } = {}) {
    const defaults = structuredClone(config);

    return {
        remove: { ...defaults.remove, ...remove },
        options: { ...defaults.options, ...options },
        runOn: { ...defaults.runOn, ...runOn },
    };
}

export { activities, listActivity, textActivity, image, video, youtube, loadMore, scroller, settings };
