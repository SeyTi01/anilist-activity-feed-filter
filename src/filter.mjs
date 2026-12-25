import { booleanConditions } from './conditions.mjs';
import { hasActiveBlankKeyword } from './settings.mjs';

// innerText depends on visibility. A hidden activity still needs the same preview.
function contentText(node) {
    if (node.nodeType === node.TEXT_NODE) {
        return node.data;
    }

    if (node.nodeType !== node.ELEMENT_NODE || node.matches('button, [role="button"], lite-youtube, video, script, style, [hidden]')) {
        return '';
    }

    const text = Array.from(node.childNodes, contentText).join('');
    const separate = node.matches('p, br, hr, div, center, blockquote, li, pre, td, th, h1, h2, h3, h4, h5, h6, .status .title');

    return separate ? ` ${text} ` : text;
}

function keywordFilter(keywords, caseSensitive) {
    function normalize(value) {
        const text = value.normalize('NFC').replace(/\s+/g, ' ');

        return caseSensitive ? text : text.toLowerCase();
    }

    const groups = keywords.map(group => group.map(normalize));

    return (node) => {
        const body = node.querySelector('.status, .markdown') ?? node.querySelector('.activity-markdown');
        const text = body ? normalize(contentText(body)).trim() : '';

        return groups.some(group => group.every(keyword => text.includes(keyword)));
    };
}

export function createRuleFilter(rules) {
    if (!rules?.groups.length || hasActiveBlankKeyword(rules)) {
        return () => false;
    }

    const { groups, keywords, caseSensitive, mode } = rules;
    const checks = {
        ...booleanConditions,
        containsStrings: keywordFilter(keywords, caseSensitive),
        always: () => true,
        never: () => false,
    };

    return (node) => {
        const cardResults = Object.create(null);
        // Opening a discussion must not change the original post's match.
        const content = node.querySelector(':scope > .wrap') ?? node;
        const matches = name => cardResults[name] ??= checks[name](content, node);
        const matchesAnyGroup = groups.some(group => group.every(matches));

        return mode === 'only' ? !matchesAnyGroup : matchesAnyGroup;
    };
}
