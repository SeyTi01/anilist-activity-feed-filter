const VIDEO = 'video, lite-youtube, span.youtube';

function hasImage(node, isGif) {
    for (const image of node.querySelectorAll('img')) {
        if (/\.gif(?:[?#]|$)/i.test(image.src) === isGif) {
            return true;
        }
    }

    return false;
}

export const booleanConditions = {
    uncommented: node => !node.querySelector('div.action.replies')?.querySelector('span.count'),
    unliked: node => !node.querySelector('div.action.likes')?.querySelector('span.count'),
    text: (node, card) => card.matches('.activity-text, .activity-message') && !node.querySelector('img, ' + VIDEO),
    images: node => hasImage(node, false),
    gifs: node => hasImage(node, true),
    videos: node => !!node.querySelector(VIDEO),
};

export const conditionNames = [...Object.keys(booleanConditions), 'containsStrings'];
