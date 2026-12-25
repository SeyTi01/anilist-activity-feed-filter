import { createRuleFilter } from '../src/filter.mjs';
import { defaultSettings, effectiveRules } from '../src/settings.mjs';
import { listActivity, textActivity, youtube } from '../tests/fixtures/activities.mjs';
import { createFilterControls, elements } from '../src/editor/controls.mjs';
import { openEditor } from '../src/editor/editor.mjs';
import { ruleSummary } from '../src/editor/rules.mjs';
import { createLoadingPrompt } from '../src/ui.mjs';

const route = document.querySelector('#demo-feed');
const feed = document.querySelector('.activity-feed');
const prompt = document.querySelector('#demo-prompt');
const empty = document.querySelector('#demo-empty');
const dark = document.querySelector('#demo-dark');
const loading = createLoadingPrompt(document, () => {
    prompt.value = 'none';
    updatePrompt();
});

const controls = createFilterControls(document, {
    onOpen: open,
    onPause() {
        paused = !paused;
        update();
    },
});

let applied = defaultSettings();
let paused = false;

function getCards() {
    return feed.querySelectorAll('.activity-entry');
}

function drawCards() {
    if (empty.checked) {
        feed.textContent = 'No activities yet.';
    } else {
        const sample = [
            listActivity('Cowboy Bebop', { replies: 0, likes: 3 }),
            textActivity('That opening theme is unforgettable.', { replies: 4, likes: 6 }),
            textActivity('A favorite frame from episode 1.<img src="./twilight.svg" alt="Mountain sunset">', { replies: 2, likes: 0 }),
            listActivity('Cowboy Bebop', { manga: true, replies: 0, likes: 0 }),
            textActivity(youtube + 'Opening theme live', { replies: 2 }),
            textActivity('A GIF from the opening.<img src="./twilight.svg?format=gif" alt="Sample GIF">', { replies: 0 }),
        ];

        feed.innerHTML = sample.join('');
        const names = ['Kira', 'Ren', 'Mika', 'Ari', 'Sam', 'Yuki'];

        getCards().forEach((card, index) => {
            card.querySelector('.name').textContent = names[index];
            card.querySelector('.time').textContent = `${index * 5 + 2} minutes ago`;
        });
    }

    update();
}

function update() {
    const rules = effectiveRules(applied, route.value);
    const hide = createRuleFilter(paused ? null : rules);
    const cards = [...getCards()];

    controls.update({ rules, paused });
    document.querySelector('#demo-count').textContent = cards.length
        ? `${cards.filter(card => !hide(card)).length} of ${cards.length} would be visible`
        : 'No activities loaded';

    document.querySelector('#demo-summary').textContent = paused ? 'Paused until you resume or switch feeds.' : ruleSummary(rules);
}

function sampleTransfer({ container, getDraft, replaceDraft, showPage }) {
    const { element, button } = elements(document);
    const review = element('div', 'demo-review');
    const before = getDraft();
    const sample = defaultSettings();

    sample.shared.groups = [['images', 'unliked'], ['containsStrings']];
    sample.shared.keywords = [['opening theme']];
    sample.shared.caseSensitive = true;
    sample.targetLoadCount = 4;
    sample.feeds.profile.mode = 'default';
    container.append(
        element('h3', '', 'Import 1.x settings'),
        element('p', '', 'Try a sample 1.8.5 backup.'),
        button('Review sample import', () => {
            replaceDraft(sample);
            review.replaceChildren(
                element('h3', '', 'Review before applying'),
                element('p', '', `Current draft · ${ruleSummary(effectiveRules(before, route.value))}`),
                element('p', '', 'Sample · Hide images with no likes or posts containing “opening theme” with matching case.'),
                element('p', '', 'Home, Anime & manga Social and User profiles use Default. Signed-out home is disabled. The minimum is 4.'),
                element('p', '', 'Images and No likes were linked in 1.8.5, so neither is a standalone rule.'),
                button('Edit imported rules', () => showPage('filters'), 'aff-link'),
            );
        }, 'aff-primary'),
        review,
        element('section', '', element('h3', '', 'Export preferences'), element('p', '', 'Preview the data a backup would contain.'), button('Show sample JSON', () => {
            const output = element('textarea', '');

            output.readOnly = true;
            output.rows = 7;
            output.setAttribute('aria-label', 'Sample preferences');
            output.value = JSON.stringify(getDraft(), null, 2);
            container.querySelector('textarea')?.remove();
            container.append(output);
            output.focus();
        }, 'aff-link')),
    );
}

function open() {
    openEditor({
        document,
        settings: applied,
        feedName: route.value,
        getCards,
        canLoadMore: () => true,
        onApply(value) {
            applied = value;
            paused = false;
            update();
            updatePrompt();
        },
        renderTransfer: sampleTransfer,
    });
}

function updatePrompt() {
    if (prompt.value === 'none') {
        loading.hide();

        return;
    }

    const resume = () => {
        prompt.value = 'cancel';
        updatePrompt();
    };

    loading.show(0, applied.targetLoadCount, prompt.value === 'limit' ? resume : null);
}

document.querySelector('.section-header').append(controls.element);
document.querySelector('#demo-menu').onclick = open;

route.onchange = () => {
    paused = false;
    update();
};

dark.onchange = () => document.body.classList.toggle('site-theme-dark', dark.checked);
empty.onchange = drawCards;
prompt.onchange = updatePrompt;

drawCards();
updatePrompt();
