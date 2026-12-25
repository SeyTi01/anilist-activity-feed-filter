import { createFilterControls } from '../src/controls.mjs';
import { createUi } from '../src/dom.mjs';
import { openEditor } from '../src/editor/editor.mjs';
import { showReview } from '../src/editor/review.mjs';
import { ruleSummary } from '../src/editor/ruleDescriptions.mjs';
import { createRuleFilter } from '../src/filter.mjs';
import { defaultSettings, effectiveRules, feedSettingsChanged } from '../src/settings.mjs';
import { createLoadingPrompt } from '../src/ui.mjs';
import { listActivity, textActivity, youtube } from '../tests/fixtures/activities.mjs';

async function loadTemplate(path) {
    const response = await fetch(new URL(path, import.meta.url));

    if (!response.ok) {
        throw new Error(`Could not load ${path}`);
    }

    return response.text();
}

const templates = await Promise.all([
    loadTemplate('../src/feed.html'),
    loadTemplate('../src/editor/editor.html'),
    loadTemplate('../src/editor/rules.html'),
    loadTemplate('../src/editor/transfer.html'),
    loadTemplate('./demo.html'),
]);

const ui = createUi(document, ...templates);
const route = document.querySelector('#demo-feed');
const feed = document.querySelector('.activity-feed');
const prompt = document.querySelector('#demo-prompt');
const empty = document.querySelector('#demo-empty');
const dark = document.querySelector('#demo-dark');
const loading = createLoadingPrompt(ui, {
    focusFilters: () => controls.focus(),
    onStop: stopSearch,
    onChange: () => editor?.refresh(),
});

const controls = createFilterControls(ui, {
    onOpen: open,
    onPause() {
        paused = !paused;
        stopSearch();
        update();
    },
});

let applied = defaultSettings();
let paused = false;
let editor;

function stopSearch() {
    prompt.value = 'none';
    loading.hide();
}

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
            textActivity('A favorite frame from episode 1.', { replies: 2, likes: 0 }),
            listActivity('Cowboy Bebop', { manga: true, replies: 0, likes: 0 }),
            textActivity(youtube + 'Opening theme live', { replies: 2 }),
            textActivity('A GIF from the opening.', { replies: 0 }),
        ];

        feed.innerHTML = sample.join('');
        const cards = getCards();
        const { still, gif } = ui.view('sample-images');

        cards[2].querySelector('.markdown').append(still);
        cards[5].querySelector('.markdown').append(gif);
        const names = ['Kira', 'Ren', 'Mika', 'Ari', 'Sam', 'Yuki'];

        cards.forEach((card, index) => {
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

function sampleTransfer(options) {
    const { container, getDraft, beginReview, review } = options;
    const { root, show, output } = ui.view('sample-export');

    if (review) {
        showReview(options, applied);
    } else {
        const { fragment, start } = ui.view('sample-import');

        start.onclick = () => {
            const sample = defaultSettings();

            sample.shared.groups = [['images', 'unliked'], ['containsStrings']];
            sample.shared.keywords = [['opening theme']];
            sample.shared.caseSensitive = true;
            sample.targetLoadCount = 4;
            sample.feeds.profile.mode = 'default';
            beginReview(sample, { label: 'sample import', warnings: [] });
        };

        container.append(fragment);
    }

    show.onclick = () => {
        output.value = JSON.stringify(getDraft(), null, 2);
        output.hidden = false;
        output.focus();
    };

    container.append(root);
}

function open() {
    editor = openEditor({
        ui,
        settings: applied,
        feedName: route.value,
        feed: {
            cards: getCards,
            canLoadMore: () => true,
            isPaused: () => paused,
            isSearching: loading.isSearching,
            focusControls: controls.focus,
            stopSearch,
        },
        onClose() {
            editor = null;
        },
        onApply(value) {
            paused = paused && !feedSettingsChanged(applied, value, route.value);
            applied = value;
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

    loading.show({ visible: 0, target: applied.targetLoadCount, newOnly: true }, prompt.value === 'limit' ? resume : null);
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
