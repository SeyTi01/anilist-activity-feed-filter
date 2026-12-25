export const conditionLabels = {
    uncommented: 'No comments',
    unliked: 'No likes',
    images: 'Images',
    gifs: 'GIFs',
    videos: 'Videos & YouTube',
    text: 'Text only',
    containsStrings: 'Keywords',
};

export const importedLabels = { always: 'All activities', never: 'No activities' };

const disjunction = new Intl.ListFormat('en', { type: 'disjunction' });

export function describe(group) {
    return group.map(name => conditionLabels[name] ?? importedLabels[name]).join(' AND ');
}

export function ruleSummary(rules) {
    if (!rules) {
        return 'Disabled on this feed. All activities stay visible.';
    }

    if (!rules.groups.length) {
        return 'No rules selected. All activities stay visible.';
    }

    const mode = rules.mode === 'only' ? 'Only show' : 'Hide';
    const alternatives = rules.groups.slice(0, 3).map(describe);

    if (rules.groups.length > 3) {
        alternatives.push(`${rules.groups.length - 3} more`);
    }

    return `${mode} activities matching ${disjunction.format(alternatives)}.`;
}

export function ruleWarnings(groups) {
    const warnings = new Set();
    const unique = new Map();

    for (const group of groups) {
        if (group.includes('')) {
            continue;
        }

        const label = describe(group);
        const conditions = [...new Set(group.filter(name => name !== 'always'))].sort();
        const key = conditions.join(',');

        if (conditions.includes('never')) {
            warnings.add(`“${label}” never matches an activity.`);
        } else if (conditions.includes('text') && conditions.some(name => ['images', 'gifs', 'videos'].includes(name))) {
            warnings.add(`“${label}” cannot match. Text only excludes images, GIFs and videos.`);
        } else if (unique.has(key)) {
            warnings.add(`“${label}” duplicates another rule.`);
        } else {
            unique.set(key, { conditions, label });
        }
    }

    const alternatives = [...unique.values()];

    for (const rule of alternatives) {
        const broader = alternatives.find(other => other !== rule && other.conditions.every(name => rule.conditions.includes(name)));

        if (broader) {
            warnings.add(`“${broader.label}” already covers “${rule.label}”.`);
        }
    }

    return [...warnings];
}
