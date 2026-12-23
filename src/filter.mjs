import { booleanConditions } from './conditions.mjs';

function keywordFilter(keywords, caseSensitive) {
    const normalize = value => caseSensitive ? value : value.toLowerCase();
    const groups = keywords.map(group => group.map(normalize));

    return (node) => {
        const text = normalize(node.textContent);

        return groups.some(group => group.every(keyword => text.includes(keyword)));
    };
}

export function createRuleFilter(rules) {
    if (!rules?.groups.length) {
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
