import { showText } from '../dom.mjs';
import { feedNames, hasActiveBlankKeyword, hasBlankKeywords, validTargetLoadCount } from '../settings.mjs';
import { feedLabels } from './preferences.mjs';

export function ruleProblem(rules) {
    if (rules.groups.some(group => group.includes(''))) {
        return { field: '.aff-group select', message: 'Choose every condition in the group or remove it.' };
    }

    if (hasActiveBlankKeyword(rules)) {
        return { field: '.aff-keyword', message: 'Enter a keyword with more than whitespace or remove the blank field.' };
    }
}

export function draftProblem(settings) {
    const shared = ruleProblem(settings.shared);

    if (shared) {
        return { ...shared, page: 'defaults', message: `Shared defaults · ${shared.message}` };
    }

    for (const feed of feedNames) {
        const { mode, custom } = settings.feeds[feed];
        const problem = mode === 'custom' && ruleProblem(custom);

        if (problem) {
            return { ...problem, page: 'filters', feed, message: `${feedLabels[feed]} · ${problem.message}` };
        }
    }

    if (!validTargetLoadCount(settings.targetLoadCount)) {
        return { page: 'preferences', field: 'input[type="number"]', message: 'Enter a minimum of 1 or more in whole numbers.' };
    }

    if (hasBlankKeywords(settings)) {
        return { page: 'repair', message: 'Remove blank keywords from inactive lists before applying.' };
    }
}

export function problemField(body, issue) {
    const fields = Array.from(body.querySelectorAll(issue.field));

    return fields.find(input => !input.value.trim()) ?? fields[0];
}

export function showProblem({ body, summary, fix }, problem, draft, currentPage, editing, review) {
    const here = problem && currentPage === problem.page && (!problem.feed || problem.feed === editing);
    const field = here ? problemField(body, problem) : null;

    for (const control of body.querySelectorAll('[aria-invalid]')) {
        if (control !== field) {
            control.removeAttribute('aria-invalid');
            control.removeAttribute('aria-describedby');
        }
    }

    if (field) {
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', summary.id);
    }

    fix.hidden = !problem || here || (currentPage === 'transfer' && !!review);
    showText(fix, problem?.page === 'repair' ? 'Review blank keywords' : 'Go to field');

    // A feed must stay in Custom until its unfinished fields can be saved.
    const unfinishedDefaults = problem?.page === 'defaults';

    for (const control of body.querySelectorAll('.aff-feed-mode')) {
        const feed = draft.feeds[control.dataset.feed];

        control.disabled = feed.mode === 'custom' && !!ruleProblem(feed.custom);
        control.querySelector('[value="custom"]').disabled = unfinishedDefaults && !feed.custom;
    }

    for (const copy of body.querySelectorAll('.aff-copy-defaults')) {
        copy.disabled = unfinishedDefaults;
    }
}
