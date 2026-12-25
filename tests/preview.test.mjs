import { expect } from 'chai';
import { activityKey } from '../src/loader.mjs';
import { defaultSettings } from '../src/settings.mjs';
import { activities, createEditorDom, image, listActivity, textActivity } from './fixtures/index.mjs';

async function toggle(details) {
    const changed = new Promise(resolve => details.addEventListener('toggle', resolve, { once: true }));

    details.querySelector(':scope > summary').click();
    await changed;
}

function simulateLayout(window) {
    let resize;

    window.ResizeObserver = class {
        constructor(callback) {
            resize = callback;
        }

        observe() {}
        disconnect() {}
    };

    window.requestAnimationFrame = callback => window.setTimeout(callback, 0);
    window.cancelAnimationFrame = window.clearTimeout;

    return target => resize([{ target }]);
}

describe('Rule match details', () => {
    let dom;

    afterEach(() => dom.dispose());

    it('distinguishes a short disabled panel from a cramped screen and cancels pending layout on close', () => {
        dom = createEditorDom({ cards: activities.text, after: '' });
        const { window, get, open, change, clock } = dom;
        const resize = simulateLayout(window);

        window.HTMLElement.prototype.scrollIntoView = () => {};

        open();
        change('.aff-feed-mode', 'disabled');
        const dialog = get('dialog');

        // The small panel takes 390px, but there is space for the Custom editor to grow.
        Object.defineProperty(dialog, 'clientHeight', { value: 390 });
        Object.defineProperty(get('header'), 'offsetHeight', { value: 78 });
        Object.defineProperty(get('.aff-tabs'), 'offsetHeight', { value: 40 });
        Object.defineProperty(get('footer'), 'offsetHeight', { value: 165 });
        dialog.style.maxHeight = '548px';
        resize(dialog);
        clock.tick(0);
        expect(dialog.classList.contains('aff-scroll-dialog')).to.be.false;
        change('.aff-feed-mode', 'custom');
        dialog.style.maxHeight = '400px';
        resize(dialog);
        expect(dialog.classList.contains('aff-scroll-dialog')).to.be.false;
        clock.tick(0);
        expect(dialog.classList.contains('aff-scroll-dialog')).to.be.true;
        dialog.style.maxHeight = '548px';
        resize(dialog);
        get('.aff-cancel').click();
        expect(clock.countTimers()).to.equal(0);
    });

    it('reveals examples inside the results without scrolling the dialog to the toggle', async () => {
        dom = createEditorDom({ cards: activities.uncommented, after: '' });
        const { window, document, get, openDefaults, check, clock } = dom;
        const scrolled = [];
        const resize = simulateLayout(window);

        window.HTMLElement.prototype.scrollIntoView = function () {
            scrolled.push(this);
        };

        openDefaults();
        check('No comments');
        const panel = get('.aff-breakdown');
        const heading = panel.querySelector('summary');
        const results = get('.aff-results');
        const reasons = get('.aff-reasons');

        heading.focus();
        await toggle(panel);
        resize(results);
        clock.tick(0);
        expect(document.activeElement).to.equal(heading);
        // jsdom has no layout. Put the examples below the visible rule counts.
        Object.defineProperty(reasons, 'offsetTop', { value: 240 });
        reasons.querySelector('summary').focus();
        await toggle(reasons);
        expect(results.scrollTop).to.be.greaterThan(0).and.at.most(reasons.offsetTop);
        expect(get('.aff-hits').textContent).to.include('Activity 1');
        heading.focus();
        await toggle(panel);
        resize(results);
        clock.tick(0);
        expect(scrolled).to.be.empty;
        expect(document.activeElement).to.equal(heading);
        expect(reasons.open).to.be.false;
    });

    it('counts all hits per rule but each activity only once, including hidden cards and repeated IDs in both modes', async () => {
        const initial = defaultSettings();
        const post = textActivity('Star 月' + image, { likes: 0 });

        initial.shared.groups = [['images'], ['images', 'unliked'], ['unliked'], ['containsStrings']];
        initial.shared.keywords = [['other'], ['Star', '月']];
        dom = createEditorDom({ initial, cards: post + post + textActivity('Star 月', { message: true }) + listActivity('Star'), after: '' });
        const { get, all, openDefaults, check, apply, manager, visibleCards } = dom;
        const before = new Map(manager.values);

        for (const card of all('.activity-entry').slice(0, 2)) {
            card.dataset.activityId = '123';
        }

        openDefaults();
        expect(get('.aff-count').textContent).to.include('1 of 3');
        expect(get('.aff-summary').textContent).to.include('1 more');
        expect(all('.aff-rule-counts li')).to.be.empty;
        await toggle(get('.aff-breakdown'));
        expect(all('.aff-rule-counts li span').map(node => node.textContent)).to.deep.equal(['Images', 'Images AND No likes', 'No likes', 'Keywords']);
        expect(all('.aff-rule-counts strong').map(node => node.textContent)).to.deep.equal(['1', '1', '1', '2']);
        expect(get('.aff-breakdown').textContent).to.include('2 activities matched');
        expect(get('.aff-hits').textContent).to.be.empty;
        await toggle(get('.aff-reasons'));
        expect(all('.aff-hits li')).to.have.length(2);
        expect(get('.aff-hits li').textContent).to.include('Star 月').and.to.include('Images AND No likes').and.to.include('Keywords (phrase 2)');
        expect(get('.aff-hits li:last-child').textContent).to.include('Activity 2');
        check('Only show matching');
        expect(get('.aff-count').textContent).to.include('2 of 3');
        expect(get('.aff-breakdown').textContent).to.include('2 activities matched');
        expect(visibleCards()).to.have.length(1);
        expect(manager.values).to.deep.equal(before);
        await apply();
        expect(new Set(visibleCards().map(activityKey)).size).to.equal(2);
    });

    it('shows short plain-text excerpts only on request, pages locally and updates on removal', async () => {
        const post = textActivity('&lt;img src=x&gt; 🌙' + 'Long excerpt '.repeat(8) + 'private ending');

        dom = createEditorDom({ cards: post.repeat(7) });
        const { get, all, openDefaults, check, flush, clicks, manager, document, feed } = dom;

        openDefaults();
        check('Text only');
        const panel = get('.aff-breakdown');

        await toggle(panel);
        expect(panel.textContent).not.to.include('🌙');
        await toggle(get('.aff-reasons'));
        expect(all('.aff-hits li')).to.have.length(3);
        expect(panel.textContent).to.include('<img src=x> 🌙').and.not.to.include('private ending');
        expect(get('.aff-hits img')).to.be.null;
        await toggle(get('.aff-reasons'));
        expect(panel.textContent).not.to.include('🌙');
        await toggle(get('.aff-reasons'));
        const next = get('[aria-label="Next matches"]');

        next.focus();
        next.click();
        expect(get('.aff-hits').textContent).to.include('Activity 4');
        next.click();
        expect(get('.aff-hits').textContent).to.include('Activity 7');
        expect(document.activeElement).to.equal(get('[aria-label="Previous matches"]'));
        feed.replaceChildren(feed.firstElementChild);
        await flush();
        expect(get('.aff-hits').textContent).to.include('Activity 1');
        expect(get('.aff-hit-controls').hidden).to.be.true;
        expect(document.activeElement).to.equal(get('.aff-reasons summary'));
        feed.replaceChildren();
        await flush();
        expect(document.activeElement).to.equal(get('.aff-breakdown > summary'));
        await toggle(panel);
        expect(panel.textContent).not.to.include('🌙');
        expect(clicks).to.be.empty;
        expect(manager.values.size).to.equal(0);
    });

    it('reports a matching copy even when another rendering of that same activity remains visible', async () => {
        dom = createEditorDom({ cards: activities.text + activities.images, after: '' });
        const { get, all, openDefaults, check } = dom;

        for (const card of all('.activity-entry')) {
            card.dataset.activityId = '123';
        }

        openDefaults();
        check('Images');
        expect(get('.aff-count').textContent).to.include('1 of 1 visible').and.not.to.include('No matches');
        await toggle(get('.aff-breakdown'));
        expect(get('.aff-rule-counts strong').textContent).to.equal('1');
    });

    it('keeps the first matching phrase for each rule when different copies contribute different hits', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['containsStrings'], ['images', 'containsStrings']];
        initial.shared.keywords = [['Alpha'], ['Beta']];
        dom = createEditorDom({ initial, cards: textActivity('Alpha') + textActivity('Beta' + image), after: '' });
        const { get, all, open, flush } = dom;

        for (const card of all('.activity-entry')) {
            card.dataset.activityId = '123';
        }

        open();
        await toggle(get('.aff-breakdown'));
        await toggle(get('.aff-reasons'));
        expect(all('.aff-hits li')).to.have.length(1);
        expect(all('.aff-rule-counts strong').map(node => node.textContent)).to.deep.equal(['1', '1']);
        expect(get('.aff-hits .aff-hint').textContent).to.include('Keywords (phrase 1)').and.to.include('Images AND Keywords (phrase 2)');
        expect(get('.aff-hits strong').textContent).not.to.include('Alpha').and.not.to.include('Beta');
        get('.markdown').innerHTML = 'Beta' + image;
        await flush();
        expect(get('.aff-hits strong').textContent).to.include('Beta');
        expect(get('.aff-hits .aff-hint').textContent).not.to.include('phrase 1');
    });

    it('updates zero counts as matching activities arrive and clears explanations for incomplete drafts', async () => {
        dom = createEditorDom({ cards: activities.text, after: '' });
        const { get, openDefaults, check, feed, flush } = dom;

        openDefaults();
        expect(get('.aff-breakdown').hidden).to.be.true;
        check('Images');
        await toggle(get('.aff-breakdown'));
        expect(get('.aff-rule-counts strong').textContent).to.equal('0');
        expect(get('.aff-reasons').hidden).to.be.true;
        feed.insertAdjacentHTML('beforeend', textActivity('Later' + image));
        await flush();
        expect(get('.aff-rule-counts strong').textContent).to.equal('1');
        expect(get('.aff-reasons').hidden).to.be.false;
        await toggle(get('.aff-reasons'));
        expect(get('.aff-hits').textContent).to.include('Later');
        check('Keywords');
        expect(get('.aff-breakdown').hidden).to.be.true;
        expect(get('.aff-hits').textContent).to.be.empty;
    });
});
