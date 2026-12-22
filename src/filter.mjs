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
    text: node => node.matches('.activity-text, .activity-message') && !node.querySelector('img, ' + VIDEO),
    images: node => hasImage(node, false),
    gifs: node => hasImage(node, true),
    videos: node => !!node.querySelector(VIDEO),
};

export const conditionNames = [...Object.keys(booleanConditions), 'containsStrings'];

function asGroup(item) {
    return Array.isArray(item) ? item.slice() : [item];
}

function conditionGroups(remove, linkedConditions) {
    const linkedNames = new Set(linkedConditions.flat());
    let groups = [];

    if (linkedNames.size) {
        groups = linkedConditions.some(Array.isArray) ? linkedConditions.map(asGroup) : [[...linkedNames]];
    }

    for (const name of conditionNames) {
        if (linkedNames.has(name)) {
            continue;
        }

        const enabled = name === 'containsStrings' ? remove[name].flat().length > 0 : remove[name];

        if (enabled) {
            groups.push([name]);
        }
    }

    return groups;
}

function keywordFilter(keywords, caseSensitive) {
    const normalize = value => caseSensitive ? value : value.toLowerCase();
    const groups = keywords.map(item => asGroup(item).map(normalize));

    return (node) => {
        const text = normalize(node.textContent);

        return groups.some(group => group.every(keyword => text.includes(keyword)));
    };
}

export function createFilter({ remove, options }) {
    const { linkedConditions, reverseConditions, caseSensitive } = options;
    const groups = conditionGroups(remove, linkedConditions);

    if (!groups.length) {
        return () => false;
    }

    const checks = { ...booleanConditions, containsStrings: keywordFilter(remove.containsStrings, caseSensitive) };

    return (node) => {
        const cardResults = Object.create(null);
        const matches = name => cardResults[name] ??= checks[name](node);
        const matchesAnyGroup = groups.some(group => group.every(matches));

        return reverseConditions ? !matchesAnyGroup : matchesAnyGroup;
    };
}
