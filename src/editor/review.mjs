import { hasBlankKeywords } from '../settings.mjs';
import { feedLabels, modes } from './preferences.mjs';
import { describe } from './ruleDescriptions.mjs';

function describeRules(rules) {
    if (!rules) {
        return 'None';
    }

    const mode = rules.mode === 'only' ? 'Only show matching' : 'Hide matching';
    const groups = rules.groups.map(describe).join(' OR ') || 'No rules, show all';
    const keywords = rules.keywords.map(group => group.map(term => JSON.stringify(term)).join(' AND ')).join(' OR ');
    const sensitivity = rules.caseSensitive ? 'Match case' : 'Ignore case';

    return `${mode} · ${groups}\nKeywords · ${keywords || 'None'} · ${sensitivity}`;
}

function compare({ view }, draft, saved, recovery) {
    const { root, summary, list } = view('review-comparison');
    let changed = false;

    function row(name, value, before) {
        const { term, description, previous } = view('review-row');

        term.textContent = name;
        description.prepend(value);

        if (saved && value !== before) {
            changed = true;
            previous.textContent = 'Saved · ' + before;
        } else {
            previous.remove();
        }

        list.append(term, description);
    }

    row('Minimum visible', draft.targetLoadCount, saved?.targetLoadCount);
    row('Shared defaults', describeRules(draft.shared), describeRules(saved?.shared));

    for (const [name, label] of Object.entries(feedLabels)) {
        const feed = draft.feeds[name];
        const old = saved?.feeds[name];

        row(label, modes[feed.mode], modes[old?.mode]);

        if (feed.custom || old?.custom) {
            const heading = feed.mode === 'custom' ? 'Custom rules' : 'Inactive custom rules';

            row(heading, describeRules(feed.custom), describeRules(old?.custom));
        }
    }

    if (saved) {
        summary.textContent = changed ? 'Changed values show the saved version below.' : 'These match your saved preferences.';
    } else if (recovery) {
        return list;
    }

    return root;
}

function reviewIssue({ ui, problem, focusProblem, clearBlankKeywords }, blankKeywords) {
    const { root, fix, blankHelp, clear } = ui.view('review-issue');
    const message = problem?.message ?? 'A keyword contains only whitespace.';

    root.prepend('Incomplete draft. ' + message);

    if (problem?.field) {
        fix.onclick = () => focusProblem(problem);
    } else {
        fix.remove();
    }

    if (blankKeywords) {
        clear.onclick = clearBlankKeywords;
    } else {
        blankHelp.remove();
        clear.remove();
    }

    return root;
}

export function showReview(options, saved) {
    const { ui, container, review, problem, showPage, discardReview } = options;
    const { root, title, recoveryHelp, linked, details, defaults, preferences, discard } = ui.view('review');
    const { original, warnings, recovery } = review;
    const draft = options.getDraft();
    const blankKeywords = hasBlankKeywords(draft);

    title.textContent = 'Review ' + review.label;
    defaults.onclick = () => showPage('defaults');
    preferences.onclick = () => showPage('preferences');
    discard.onclick = discardReview;

    if (recovery) {
        discard.textContent = 'Discard review';

        if (!saved) {
            recoveryHelp.textContent = 'This is the last working copy kept by your userscript manager.';
        }
    } else {
        recoveryHelp.remove();
    }

    for (const message of warnings) {
        const warning = ui.view('warning').root;

        warning.textContent = message;
        linked.before(warning);
    }

    if (!original?.options.linkedConditions.flat().length) {
        linked.remove();
    }

    if (problem || blankKeywords) {
        details.before(reviewIssue(options, blankKeywords));
    }

    if (!problem) {
        details.before(compare(ui, draft, saved, recovery));
    }

    if (original) {
        for (const [name, values] of Object.entries(original)) {
            const { heading, fields } = ui.view('original-settings');
            const lines = Object.entries(values).map(([field, value]) => `${field} = ${JSON.stringify(value)}`);

            heading.textContent = name;
            fields.textContent = lines.join('\n');
            details.append(heading, fields);
        }
    } else {
        details.remove();
    }

    container.replaceChildren(root);
    container.scrollTop = 0;
}
