import { JSDOM } from 'jsdom';
import { createUi } from '../../src/dom.mjs';
import { createActivityCards } from './cards.mjs';
import templates from './cards.html';

const ui = createUi(JSDOM.fragment('').ownerDocument, templates);
const cards = createActivityCards(ui);

function listActivity(title, options) {
    return cards.listActivity(title, options).outerHTML;
}

function textActivity(markdown, options) {
    return cards.textActivity(JSDOM.fragment(markdown), options).outerHTML;
}

function markCopies(cards, id = '123') {
    for (const card of cards) {
        card.dataset.activityId = id;
    }
}

const image = '<p><img src="https://example.org/still.png" alt=""></p>';
const video = '<center><video muted loop autoplay controls><source src="https://example.org/clip.webm"></video></center>';
const youtube = ui.view('activity-youtube').root.outerHTML;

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

export { activities, listActivity, textActivity, markCopies, image, video, youtube };
