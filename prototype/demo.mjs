import { createRuleFilter } from '../src/filter.mjs';
import { defaultSettings, effectiveRules, feedSettingsChanged } from '../src/settings.mjs';
import { listActivity, textActivity, youtube } from '../tests/fixtures/activities.mjs';
import { createFilterControls, elements } from '../src/editor/controls.mjs';
import { openEditor } from '../src/editor/editor.mjs';
import { ruleSummary } from '../src/editor/rules.mjs';
import { renderTransfer } from '../src/editor/transfer.mjs';
import { createLoadingPrompt } from '../src/ui.mjs';

const route = document.querySelector('#demo-feed');
const feed = document.querySelector('.activity-feed');
const prompt = document.querySelector('#demo-prompt');
const empty = document.querySelector('#demo-empty');
const dark = document.querySelector('#demo-dark');
const loading = createLoadingPrompt(document, {
    onStop: stopSearch,
    onChange: () => editor?.refresh(),
});

const controls = createFilterControls(document, {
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

function sampleTransfer(options) {
    const { container, getDraft, replaceDraft, review, openReview } = options;
    const { element, button } = elements(document);

    if (review) {
        renderTransfer(options, applied);
    } else {
        container.append(
            element('h3', '', 'Import 1.x settings'),
            element('p', '', 'Try a sample 1.8.5 backup.'),
            button('Review sample import', () => {
                const sample = defaultSettings();

                sample.shared.groups = [['images', 'unliked'], ['containsStrings']];
                sample.shared.keywords = [['opening theme']];
                sample.shared.caseSensitive = true;
                sample.targetLoadCount = 4;
                sample.feeds.profile.mode = 'default';
                replaceDraft(sample, { label: 'sample import', warnings: [] });
                openReview();
            }, 'aff-primary'),
        );
    }

    container.append(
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
    editor = openEditor({
        document,
        settings: applied,
        feedName: route.value,
        getCards,
        canLoadMore: () => true,
        isPaused: () => paused,
        isSearching: loading.isSearching,
        stopSearch,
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
