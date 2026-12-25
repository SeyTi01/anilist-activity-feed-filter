import { activityKey } from '../activities.mjs';
import { showText } from '../dom.mjs';
import { activityExcerpt, createRuleMatcher } from '../filter.mjs';
import { effectiveRules, shouldRestartFeed } from '../settings.mjs';
import { feedLabels } from './preferences.mjs';
import { describe, ruleSummary } from './ruleDescriptions.mjs';

const PAGE_SIZE = 3;

function evaluate(cards, rules, detailed) {
    const match = createRuleMatcher(rules, detailed);
    const positions = new Map();
    const shown = new Set();
    const hits = new Map();
    const counts = detailed ? rules.groups.map(() => 0) : [];
    let hasMatches = false;

    for (const card of cards) {
        const key = activityKey(card);
        const { hidden, matched, groupMatches, phrase } = match(card);

        hasMatches ||= matched;

        if (!positions.has(key)) {
            positions.set(key, positions.size + 1);
        }

        if (!hidden) {
            shown.add(key);
        }

        if (!matched || !groupMatches) {
            continue;
        }

        const hit = hits.get(key) ?? { card, position: positions.get(key), byRule: new Map() };

        for (const [index, matches] of groupMatches.entries()) {
            if (matches && !hit.byRule.has(index)) {
                // A single excerpt cannot explain rules contributed by different copies.
                if (hit.card !== card) {
                    hit.card = null;
                }

                hit.byRule.set(index, phrase);
                counts[index]++;
            }
        }

        hits.set(key, hit);
    }

    return { loaded: positions.size, visible: shown.size, hasMatches, counts, hits: [...hits.values()] };
}

function createBreakdown({ document, view }, getCards) {
    const { root: panel, heading, results, counts, total, reasons, why, list, controls, previous, range, next } = view('breakdown');
    let rules;
    let hits = [];
    let page = 0;

    function explain({ card, position, byRule }) {
        const example = view('match-example');
        const snippet = card && activityExcerpt(card);

        example.title.prepend(`Activity ${position}`);

        if (snippet) {
            example.snippet.before(' · ');
            example.snippet.textContent = snippet;
        } else {
            example.snippet.replaceWith(card ? '' : ' · Matches across copies');
        }

        const labels = Array.from(byRule, ([index, phrase]) => {
            const group = rules.groups[index];
            const label = describe(group);

            return group.includes('containsStrings') && rules.keywords.length > 1 ? `${label} (phrase ${phrase + 1})` : label;
        });

        example.labels.textContent = labels.join(' · ');

        return example.root;
    }

    function showPage(index) {
        // Only copy snippets for the activities the reader explicitly asks to see.
        if (!panel.open || !reasons.open || !hits.length) {
            list.replaceChildren();
            range.textContent = '';
            controls.hidden = true;
            page = 0;

            return;
        }

        const last = Math.ceil(hits.length / PAGE_SIZE) - 1;

        page = Math.min(index, last);
        list.replaceChildren(...hits.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(explain));
        range.textContent = `Page ${page + 1} of ${last + 1}`;
        const focus = document.activeElement;

        controls.hidden = last === 0;
        previous.disabled = page === 0;
        next.disabled = page === last;

        if ((focus === previous || focus === next) && focus.disabled) {
            (controls.hidden ? why : next.disabled ? previous : next).focus();
        }
    }

    function collapse() {
        reasons.open = false;
        hits = [];
        counts.replaceChildren();
        total.textContent = '';
        showPage(0);
    }

    function clear() {
        rules = null;
        panel.hidden = true;
        panel.open = false;
        collapse();
    }

    function update(value) {
        if (value?.groups.length) {
            rules = value;
            panel.hidden = false;
        } else {
            clear();
        }

        const result = evaluate(getCards(), value, panel.open);

        if (panel.open) {
            hits = result.hits;
            counts.replaceChildren(...rules.groups.map((group, index) => {
                const item = view('match-count');

                item.label.textContent = describe(group);
                item.count.textContent = result.counts[index];

                return item.root;
            }));

            total.textContent = `${hits.length} ${hits.length === 1 ? 'activity' : 'activities'} matched. Overlapping matches count once.`;

            if (!hits.length && reasons.contains(document.activeElement)) {
                heading.focus();
            }

            reasons.hidden = !hits.length;
            showPage(page);
        }

        return { loaded: result.loaded, visible: result.visible, hasMatches: result.hasMatches, summary: ruleSummary(value) };
    }

    previous.onclick = () => showPage(page - 1);
    next.onclick = () => showPage(page + 1);
    panel.ontoggle = () => panel.open && rules ? update(rules) : collapse();

    reasons.ontoggle = () => {
        showPage(page);

        if (reasons.open) {
            // Reveal the examples even if a long list of counts already fills the panel.
            results.scrollTop = reasons.offsetTop - 8;
        }
    };

    return { element: panel, results, update, clear };
}

export function createPreview(ui, editor, { feed, feedName, appliedSettings, saveUnavailable, focusTab }) {
    const { stop, apply } = editor;
    const breakdown = createBreakdown(ui, feed.cards);

    editor.preview.append(breakdown.element);
    stop.onclick = feed.stopSearch;

    function applyText(review, search, resume) {
        if (saveUnavailable) {
            return 'Saving unavailable';
        }

        const action = review ? 'Apply to all feeds' : 'Apply';

        if (resume) {
            return action + ' & resume';
        }

        return search ? action + ' & search' : action;
    }

    function update({ settings, page, editing, review }, problem) {
        const wasFocused = ui.document.activeElement === stop;
        const searching = feed.isSearching();

        stop.hidden = !searching;

        if (wasFocused && stop.hidden) {
            focusTab();
        }

        if (problem) {
            breakdown.clear();
            showText(editor.count, problem.page === 'preferences' ? 'Check the minimum to preview' : 'Finish the rule to preview');
            showText(editor.summary, problem.message);
            showText(apply, applyText(review, false, false));

            return;
        }

        // Even while editing another feed, only this page has cards to preview.
        const previewFeed = feedName ?? (page === 'filters' ? editing : null);
        const rules = previewFeed ? effectiveRules(settings, previewFeed) : settings.shared;
        const { loaded, visible, hasMatches, summary: description } = breakdown.update(rules);
        const paused = feed.isPaused() && !!rules;
        const restart = shouldRestartFeed(appliedSettings, settings, feedName, { paused, searching });
        const resume = paused && restart;
        const search = rules && restart && visible < settings.targetLoadCount && feed.canLoadMore(loaded > 0);
        const noMatches = rules?.groups.length && !hasMatches;
        const result = search ? ' so far' : noMatches ? ' · No matches' : !visible ? ' · None visible' : '';
        const here = feedLabels[feedName];
        const elsewhere = page === 'defaults' ? rules !== settings.shared : feedName !== editing;
        const prefix = paused ? `${here} after resuming · ` : here && elsewhere ? `${here} preview · ` : '';

        showText(apply, applyText(review, search, resume));
        showText(editor.count, prefix + (loaded ? `${visible} of ${loaded} visible${result}` : 'No activities loaded'));
        showText(editor.summary, description);
    }

    return { update, results: breakdown.results, clear: breakdown.clear };
}
