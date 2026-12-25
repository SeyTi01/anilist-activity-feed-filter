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

function activityContent(node) {
    // Opening a discussion must not change the original post's match.
    return node.querySelector(':scope > .wrap') ?? node;
}

function activityText(content) {
    const body = content.querySelector('.status, .markdown') ?? content.querySelector('.activity-markdown');

    return body ? contentText(body).trim() : '';
}

export function activityExcerpt(card) {
    const text = activityText(activityContent(card)).replace(/\s+/g, ' ');
    const start = /^.{0,60}/u.exec(text)[0];

    return start.length < text.length ? start + '…' : start;
}

function keywordSearch(keywords, caseSensitive) {
    function normalize(value) {
        const text = value.normalize('NFC').replace(/\s+/g, ' ');

        return caseSensitive ? text : text.toLowerCase();
    }

    const groups = keywords.map(group => group.map(normalize));

    return (node) => {
        const text = normalize(activityText(node));

        return groups.findIndex(group => group.every(keyword => text.includes(keyword)));
    };
}

export function createRuleMatcher(rules, detailed = false) {
    if (!rules?.groups.length || hasActiveBlankKeyword(rules)) {
        return () => ({ hidden: false, matched: false });
    }

    const { groups, keywords, caseSensitive, mode } = rules;
    const findPhrase = keywordSearch(keywords, caseSensitive);
    const checks = {
        ...booleanConditions,
        always: () => true,
        never: () => false,
    };

    return (node) => {
        const cardResults = Object.create(null);
        const content = activityContent(node);
        let phrase;

        function matches(name) {
            if (name === 'containsStrings') {
                phrase ??= findPhrase(content);

                return phrase >= 0;
            }

            return cardResults[name] ??= checks[name](content, node);
        }

        // The live feed stops at the first match. Only an expanded preview needs all hits.
        const test = group => group.every(matches);
        const groupMatches = detailed ? groups.map(test) : null;
        const matched = groupMatches ? groupMatches.some(Boolean) : groups.some(test);

        return { hidden: mode === 'only' ? !matched : matched, matched, groupMatches, phrase };
    };
}

export function createRuleFilter(rules) {
    const match = createRuleMatcher(rules);

    return node => match(node).hidden;
}
