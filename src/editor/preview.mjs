import { activityExcerpt, createRuleMatcher } from '../filter.mjs';
import { activityKey } from '../loader.mjs';
import { elements } from './controls.mjs';
import { describe, ruleSummary } from './rules.mjs';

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

export function createPreview(document, getCards) {
    const { element, button } = elements(document);
    const counts = element('ol', 'aff-rule-counts');
    const total = element('div', 'aff-hint');
    const list = element('ul', 'aff-hits');
    const previous = button('Previous', () => showPage(page - 1), 'aff-link', 'Previous matches');
    const next = button('Next', () => showPage(page + 1), 'aff-link', 'Next matches');
    const range = element('span', '');
    const controls = element('div', 'aff-hit-controls', previous, range, next);
    const why = element('summary', '', 'Why this matched');
    const reasons = element('details', 'aff-reasons', why, list, controls);
    const heading = element('summary', '', 'Matches by rule');
    const results = element('div', 'aff-results', counts, total, reasons);
    const panel = element('details', 'aff-breakdown', heading, results);
    let rules;
    let hits = [];
    let page = 0;

    function explain({ card, position, byRule }) {
        const title = element('strong', '', `Activity ${position}`);
        const snippet = card && activityExcerpt(card);

        if (!card) {
            title.append(' · Matches across copies');
        } else if (snippet) {
            title.append(' · ', element('bdi', '', snippet));
        }

        const labels = Array.from(byRule, ([index, phrase]) => {
            const group = rules.groups[index];
            const label = describe(group);

            return group.includes('containsStrings') && rules.keywords.length > 1 ? `${label} (phrase ${phrase + 1})` : label;
        });

        return element('li', '', title, element('div', 'aff-hint', labels.join(' · ')));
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
                return element('li', '', element('span', '', describe(group)), ' ', element('strong', '', result.counts[index]));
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

    range.setAttribute('role', 'status');
    panel.hidden = true;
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
