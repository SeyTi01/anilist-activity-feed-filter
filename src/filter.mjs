const VIDEO = 'video, lite-youtube, span.youtube';

function hasImage(node, gif) {
    for (const image of node.querySelectorAll('img')) {
        if (/\.gif(?:[?#]|$)/i.test(image.src) === gif) return true;
    }
    return false;
}

// These keys also define the boolean remove settings accepted by validation.
export const switches = {
    uncommented: node => !node.querySelector('div.action.replies')?.querySelector('span.count'),
    unliked: node => !node.querySelector('div.action.likes')?.querySelector('span.count'),
    text: node => node.matches('.activity-text, .activity-message') && !node.querySelector('img, ' + VIDEO),
    images: node => hasImage(node, false),
    gifs: node => hasImage(node, true),
    videos: node => !!node.querySelector(VIDEO),
};

export const conditionNames = [...Object.keys(switches), 'containsStrings'];

function asGroup(item) {
    return Array.isArray(item) ? item.slice() : [item];
}

function conditionGroups(remove, linkedConditions) {
    const linked = new Set(linkedConditions.flat());
    let groups = [];

    // A flat list requires every condition. In a mixed list, bare names stand alone.
    if (linked.size) {
        groups = linkedConditions.some(Array.isArray) ? linkedConditions.map(asGroup) : [[...linked]];
    }

    // A linked name participates only in its groups, even with its switch on.
    for (const name of conditionNames) {
        if (linked.has(name)) continue;
        const enabled = name === 'containsStrings' ? remove[name].flat().length > 0 : remove[name];
        if (enabled) groups.push([name]);
    }
    return groups;
}

function keywordFilter(keywords, caseSensitive) {
    const normalize = value => caseSensitive ? value : value.toLowerCase();
    // Unlike linked conditions, a flat keyword list matches any single term.
    const groups = keywords.map(item => asGroup(item).map(normalize));
    return node => {
        const text = normalize(node.textContent);
        return groups.some(group => group.every(keyword => text.includes(keyword)));
    };
}

export function createFilter({ remove, options }) {
    const { linkedConditions, reverseConditions, caseSensitive } = options;
    const groups = conditionGroups(remove, linkedConditions);
    if (!groups.length) return () => false;

    const checks = { ...switches, containsStrings: keywordFilter(remove.containsStrings, caseSensitive) };
    return node => {
        // Overlapping groups share results only until the next DOM update.
        const results = Object.create(null);
        const matches = name => results[name] ??= checks[name](node);
        const matched = groups.some(group => group.every(matches));
        return reverseConditions ? !matched : matched;
    };
}
