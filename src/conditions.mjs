const VIDEO = 'video, lite-youtube, span.youtube';

function gifSource(image) {
    const source = image.currentSrc || image.src;

    if (/^data:/i.test(source)) {
        return /^data:image\/gif[;,]/i.test(source);
    }

    const [path, query] = source.split('#', 1)[0].split('?', 2);
    const format = query && new URLSearchParams(query).get('format');

    return format ? /^gif$/i.test(format) : /\.gif$/i.test(path);
}

function hasImage(node, isGif) {
    for (const image of node.querySelectorAll('img')) {
        if (gifSource(image) === isGif) {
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

// Converted empty 1.x alternatives can match every activity or none.
export const ruleChecks = {
    ...booleanConditions,
    always: () => true,
    never: () => false,
};

export function isRuleCondition(name) {
    return name === 'containsStrings' || (typeof name === 'string' && Object.hasOwn(ruleChecks, name));
}
