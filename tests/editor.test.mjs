import { expect } from 'chai';
import { defaultSettings } from '../src/settings.mjs';
import { activities, createEditorDom, image, markCopies, textActivity } from './fixtures/index.mjs';

describe('In-feed filter editor', () => {
    let dom;

    afterEach(() => dom.dispose());

    it('returns to the unfinished group in Defaults or the custom feed without confusing identical fields', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['text', 'unliked']];
        dom = createEditorDom({ initial, after: '' });
        const { open, get, change, apply, manager, document } = dom;
        const first = '[aria-label="Group 1, condition 1"]';
        const second = '[aria-label="Group 1, condition 2"]';

        open();
        change('.aff-feed-mode', 'custom');
        change(first, 'images');
        dom.selectTab('defaults');
        change(second, '');
        dom.selectTab('filters');
        expect(get(first).value).to.equal('images');
        expect(get(second).value).to.equal('unliked');
        expect(get('[aria-invalid]')).to.be.null;
        expect(get('.aff-go-field').hidden).to.be.false;
        get('.aff-go-field').click();
        expect(get('#aff-tab-defaults').getAttribute('aria-selected')).to.equal('true');
        expect(document.activeElement).to.equal(get(second));
        change(second, 'uncommented');
        dom.selectTab('filters');
        change(first, '');
        dom.selectTab('defaults');
        expect(get(first).value).to.equal('text');
        expect(get(second).value).to.equal('uncommented');
        expect(get('[aria-invalid]')).to.be.null;
        await apply();
        expect(get('#aff-tab-filters').getAttribute('aria-selected')).to.equal('true');
        expect(document.activeElement).to.equal(get(first));
        expect(manager.storage.read().settings).to.deep.equal(initial);
        change(first, 'gifs');
        await apply();
        const { settings } = manager.storage.read();

        expect(settings.shared.groups).to.deep.equal([['text', 'uncommented']]);
        expect(settings.feeds.home.custom.groups).to.deep.equal([['gifs', 'unliked']]);
    });

    it('describes and undoes both reset scopes without changing the saved copy or losing prior edits', async () => {
        const initial = defaultSettings();

        initial.targetLoadCount = 8;
        initial.shared.groups = [['containsStrings']];
        initial.shared.keywords = [['Sky']];
        dom = createEditorDom({ initial, cards: activities.text, after: '' });
        const { open, get, check, change, apply, manager } = dom;

        open('defaults');
        check('Images');
        expect(get('#aff-reset-scope').textContent).to.include('shared defaults');
        get('.aff-reset').click();
        expect(get('.aff-summary').textContent).to.include('No rules');
        get('.aff-undo-draft').click();
        expect(get('.aff-keyword').value).to.equal('Sky');
        expect(get('.aff-summary').textContent).to.include('Images');
        dom.selectTab('preferences');
        change('[aria-label="Signed-out home"]', 'custom');
        expect(get('#aff-reset-scope').textContent).to.include('all feeds');
        get('.aff-reset').click();
        expect(get('input[type="number"]').value).to.equal('2');
        expect(get('[aria-label="Signed-out home"]').value).to.equal('disabled');
        get('.aff-undo-draft').click();
        expect(get('input[type="number"]').value).to.equal('8');
        expect(get('[aria-label="Signed-out home"]').value).to.equal('custom');
        expect(manager.storage.read().settings).to.deep.equal(initial);
        await apply();
        const { settings } = manager.storage.read();

        expect(settings.feeds.guestHome.custom).to.deep.equal(settings.shared);
        expect(settings.shared.groups).to.deep.equal([['containsStrings'], ['images']]);
    });

    it('keeps stopping the search separate from discarding an open draft and restores focus', async () => {
        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text });
        const { get, open, check, manager, document, clock, clicks } = dom;

        open('defaults');
        expect(get('.aff-stop-search').hidden).to.be.true;
        clock.tick(200);
        expect(get('.aff-stop-search').hidden).to.be.false;
        check('Images');
        expect(get('.aff-cancel').textContent).to.equal('Discard changes');
        get('.aff-cancel').click();
        expect(get('.aff-loading')).to.exist;
        open('defaults');
        check('Keywords');
        get('.aff-stop-search').focus();
        get('.aff-stop-search').click();
        expect(get('.aff-loading')).to.be.null;
        expect(get('.aff-stop-search').hidden).to.be.true;
        expect(document.activeElement).to.equal(get('#aff-tab-defaults'));
        expect(get('.aff-keyword')).to.exist;
        await dom.append(activities.images);
        clock.tick(500);
        expect(clicks).to.have.length(1);
        expect(manager.storage.read().settings).to.deep.equal(defaultSettings());
    });

    it('never counts replies, their media, keywords or likes as part of the parent post', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['images'], ['containsStrings']];
        initial.shared.keywords = [['spoiler']];
        dom = createEditorDom({ initial, cards: textActivity('Opening', { likes: 0 }) });
        const { get, open, check, flush, apply, visibleCards } = dom;

        get('.reply-wrap').innerHTML = '<div class="reply">' + image + 'spoiler<div class="action likes"><span class="count">2</span></div></div>';
        await flush();
        open();
        expect(get('.aff-count').textContent).to.include('1 of 1');
        await apply();
        expect(visibleCards()).to.have.length(1);
        open('defaults');
        check('No likes');
        expect(get('.aff-count').textContent).to.include('0 of 1');
        check('No likes');
        check('Text only');
        await apply();
        expect(visibleCards()).to.be.empty;
    });

    it('replaces cloned fallback controls when a feed has no heading', async () => {
        dom = createEditorDom();
        const { feed, document, get, all, flush } = dom;
        const wrapper = document.createElement('section');

        document.body.prepend(wrapper);
        wrapper.append(get('.aff-banner'), get('.aff-controls'), feed);
        await flush();
        wrapper.replaceWith(wrapper.cloneNode(true));
        await flush();
        expect(all('.aff-controls')).to.have.length(1);
        expect(all('.aff-banner')).to.have.length(1);
        get('.aff-open').click();
        expect(get('dialog')).to.exist;
    });

    it('updates preview from hidden and delayed activities without touching the current batch or storage', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['images']];
        dom = createEditorDom({ initial, cards: activities.images + activities.uncommented + activities.text });
        const { get, feed, open, check, manager, flush, visibleCards, clock, clicks } = dom;
        const before = new Map(manager.values);

        open('defaults');
        expect(get('.aff-count').textContent).to.include('2 of 3');
        check('Images');
        expect(get('.aff-count').textContent).to.include('3 of 3');
        check('No comments');
        expect(get('.aff-summary').textContent).to.include('No comments');
        expect(visibleCards()).to.deep.equal([feed.children[1], feed.children[2]]);
        await dom.append(textActivity(''));
        expect(get('.aff-count').textContent).to.include('3 of 4');
        feed.lastElementChild.querySelector('.markdown').innerHTML = image;
        await flush();
        expect(visibleCards()).to.have.length(2);
        feed.firstElementChild.remove();
        await flush();
        expect(get('.aff-count').textContent).to.include('2 of 3');
        get('.aff-cancel').click();
        clock.tick(200);
        expect(clicks).to.be.empty;
        expect(manager.values).to.deep.equal(before);
        expect(visibleCards()).to.have.length(2);
    });

    it('shows distinct empty, no-match and no-rule states and discards Reset and Escape', async () => {
        dom = createEditorDom({ after: '' });
        const { open, get, check, window, document, manager } = dom;

        open('defaults');
        expect(get('.aff-count').textContent).to.include('No activities loaded');
        check('Only show matching');
        await dom.append(activities.text);
        expect(get('.aff-count').textContent).to.include('1 of 1');
        expect(get('.aff-summary').textContent).to.include('No rules');
        check('Videos & YouTube');
        expect(get('.aff-count').textContent).to.include('0 of 1 visible · No matches');
        get('.aff-reset').click();
        expect(get('.aff-count').textContent).to.include('1 of 1');
        check('Text only');
        expect(get('.aff-count').textContent).to.include('0 of 1 visible · None visible');
        get('dialog').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
        expect(get('dialog')).to.be.null;
        expect(document.activeElement).to.equal(get('.aff-open'));
        expect(manager.values.size).to.equal(0);
    });

    it('offers to search only when Apply can load more and the draft is below its minimum', async () => {
        dom = createEditorDom();
        const { open, get, check, change, feed, flush, clock, clicks, apply, manager } = dom;
        const action = () => get('.aff-actions .aff-primary').textContent;

        open('defaults');
        check('Only show matching');
        check('Images');
        expect(action()).to.equal('Apply & search');
        await dom.append(activities.text);
        expect(get('.aff-count').textContent).to.equal('0 of 1 visible so far');
        expect(action()).to.equal('Apply & search');
        const trigger = get('.scroller');

        trigger.remove();
        await flush();
        expect(action()).to.equal('Apply');
        feed.after(trigger);
        await flush();
        expect(action()).to.equal('Apply & search');
        await dom.append(activities.images);
        expect(get('.aff-count').textContent).to.equal('1 of 2 visible so far');
        dom.selectTab('preferences');
        change('input[type="number"]', '1');
        expect(action()).to.equal('Apply');
        change('input[type="number"]', '3');
        change('[aria-label="Home"]', 'disabled');
        expect(action()).to.equal('Apply');
        change('[aria-label="Home"]', 'default');
        expect(action()).to.equal('Apply & search');
        clock.tick(200);
        expect(clicks).to.be.empty;
        expect(manager.values.size).to.equal(0);
        await apply();
        clock.tick(200);
        expect(clicks).to.have.length(1);
        expect(get('.aff-loading [role="status"]').textContent).to.include('1 of 3 found');
        await dom.append(activities.images);
        clock.tick(200);
        expect(get('.aff-loading [role="status"]').textContent).to.include('2 of 3 found');
        get('.anilist-feed-cancel').click();
        expect(get('.aff-loading')).to.be.null;
    });

    it('uses the same unique activity count for the preview and the first search', async () => {
        dom = createEditorDom({ cards: activities.text + activities.text });
        const { open, all, get, apply, clock, clicks } = dom;

        markCopies(all('.activity-entry'));
        open();
        expect(get('.aff-count').textContent).to.equal('1 of 1 visible so far');
        expect(get('.aff-primary').textContent).to.equal('Apply & search');
        await apply();
        clock.tick(200);
        expect(clicks).to.have.length(1);
        expect(get('.aff-loading').textContent).to.include('1 of 2 found');
    });

    it('edits independent standalone choices and AND groups with OR alternatives', async () => {
        dom = createEditorDom({ cards: activities.images + activities.imagesUnliked + activities.videosUncommented });
        const { open, get, all, check, change, apply, manager } = dom;

        open('defaults');
        const add = () => dom.byText('button', '+ Add group').click();

        add();
        expect(get('.aff-count').textContent).to.include('Finish the rule');
        expect(get('.aff-or')).to.be.null;
        change('[aria-label="Group 1, condition 1"]', 'images');
        expect(get('.aff-summary').textContent).to.include('Choose every condition');
        expect(get('[aria-label="Group 1, condition 2"]').getAttribute('aria-invalid')).to.equal('true');
        await apply();
        expect(dom.document.activeElement).to.equal(get('[aria-label="Group 1, condition 2"]'));
        expect(manager.values.size).to.equal(0);
        change('[aria-label="Group 1, condition 2"]', 'unliked');
        expect(get('[aria-invalid]')).to.be.null;
        expect(get('.aff-count').textContent).to.include('2 of 3');
        check('Images');
        expect(get('.aff-count').textContent).to.include('1 of 3');
        add();
        expect(get('.aff-error').textContent).to.be.empty;
        expect(all('.aff-or, .aff-join').map(node => node.textContent)).to.deep.equal(['AND', 'OR', 'AND']);
        change('[aria-label="Group 2, condition 1"]', 'videos');
        change('[aria-label="Group 2, condition 2"]', 'uncommented');
        expect(get('.aff-count').textContent).to.include('0 of 3');
        check('Images');
        await apply();
        expect(dom.visibleCards()).to.have.length(1);
        expect(manager.storage.read().settings.shared.groups).to.deep.equal([['images', 'unliked'], ['videos', 'uncommented']]);
        open('defaults');
        get('[aria-label="Remove group 1"]').click();
        expect(get('.aff-or')).to.be.null;
        change('[aria-label="Group 1, condition 1"]', 'text');
        await apply();
        expect(dom.visibleCards()).to.have.length(3);
    });

    it('closes unused keyword fields without losing phrases or letting empty fields block Apply', async () => {
        dom = createEditorDom({ cards: activities.text });
        const { open, get, check, change, apply, manager } = dom;
        const field = '[aria-label="Keyword 1, term 1"]';

        open('defaults');
        check('Keywords');
        expect(get('.aff-error').textContent).to.be.empty;
        check('Keywords');
        expect(get(field)).to.be.null;
        expect(get('.aff-error').textContent).to.equal('');
        expect(get('.aff-actions .aff-primary').disabled).to.be.false;
        check('Keywords');
        change(field, 'Text');
        check('Match case');
        get('[aria-label="Add required term to keyword 1"]').click();
        check('Keywords');
        expect(get(field)).to.be.null;
        await apply();
        const { shared } = manager.storage.read().settings;

        expect(shared.groups).to.be.empty;
        expect(shared.keywords).to.deep.equal([['Text']]);
        open('defaults');
        expect(get(field)).to.be.null;
        check('Keywords');
        expect(get(field).value).to.equal('Text');
        expect(get('.aff-count').textContent).to.include('0 of 1 visible so far');
        get('[aria-label="Remove keyword 1"]').click();
        expect(dom.document.activeElement.parentElement.textContent).to.equal('Keywords');
    });

    it('keeps the keyword editor open until the last combination using it is removed or changed', () => {
        const initial = defaultSettings();

        initial.shared.groups = [['containsStrings'], ['text', 'containsStrings']];
        initial.shared.keywords = [['Text']];
        dom = createEditorDom({ initial, cards: activities.text });
        const { open, get, check, change } = dom;
        const field = '[aria-label="Keyword 1, term 1"]';
        const condition = '[aria-label="Group 1, condition 2"]';

        open('defaults');
        check('Keywords');
        expect(get(field).value).to.equal('Text');
        expect(get('.aff-count').textContent).to.include('0 of 1 visible so far');
        change(condition, 'unliked');
        expect(get(field)).to.be.null;
        change(condition, 'containsStrings');
        expect(get(field).value).to.equal('Text');
        get('[aria-label="Remove group 1"]').click();
        expect(get(field)).to.be.null;
    });

    it('focuses one empty keyword after removing the last phrase required by a combination', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['text', 'containsStrings']];
        initial.shared.keywords = [['Text']];
        dom = createEditorDom({ initial });
        const { open, get, all, change, apply, manager, document } = dom;
        const field = '[aria-label="Keyword 1, term 1"]';

        open('defaults');
        get('[aria-label="Remove keyword 1"]').click();
        expect(get('.aff-error').textContent).to.be.empty;
        dom.selectTab('preferences');
        await apply();
        expect(get('#aff-tab-defaults').getAttribute('aria-selected')).to.equal('true');
        expect(document.activeElement).to.equal(get(field));
        expect(all('.aff-keyword')).to.have.length(1);
        change(field, 'New phrase');
        await apply();
        expect(manager.storage.read().settings.shared.keywords).to.deep.equal([['New phrase']]);
    });

    it('edits phrases, case, required terms and alternatives without interpreting punctuation', async () => {
        dom = createEditorDom({ cards: textActivity('Hello, world! 日') + textActivity('Hello, world!') + textActivity('αβ') });
        const { open, get, all, check, change, apply, manager } = dom;

        open('defaults');
        check('Keywords');
        expect(get('.aff-summary').textContent).to.include('keyword');
        dom.selectTab('preferences');
        expect(get('.aff-go-field').hidden).to.be.false;
        get('.aff-go-field').click();
        expect(dom.document.activeElement).to.equal(get('[aria-label="Keyword 1, term 1"]'));
        await apply();
        expect(get('.aff-summary').textContent).to.include('keyword');
        expect(dom.document.activeElement).to.equal(get('[aria-label="Keyword 1, term 1"]'));
        expect(manager.values.size).to.equal(0);
        change('[aria-label="Keyword 1, term 1"]', 'hello, world!');
        expect(get('.aff-error').textContent).to.be.empty;
        expect(get('.aff-count').textContent).to.include('1 of 3');
        check('Match case');
        expect(get('.aff-count').textContent).to.include('3 of 3');
        change('[aria-label="Keyword 1, term 1"]', 'Hello, world!');
        get('[aria-label="Add required term to keyword 1"]').click();
        change('[aria-label="Keyword 1, term 2"]', '日');
        expect(get('.aff-count').textContent).to.include('2 of 3');
        dom.byText('button', '+ Add phrase').click();
        expect(all('.aff-or, .aff-join').map(node => node.textContent)).to.deep.equal(['AND', 'OR']);
        change('[aria-label="Keyword 2, term 1"]', 'αβ');
        expect(get('.aff-count').textContent).to.include('1 of 3');
        await apply();
        expect(manager.storage.read().settings.shared.keywords).to.deep.equal([['Hello, world!', '日'], ['αβ']]);
        open('defaults');
        get('[aria-label="Remove keyword 2"]').click();
        expect(get('.aff-or')).to.be.null;
        get('[aria-label="Remove term 2 in keyword 1"]').click();
        expect(get('.aff-count').textContent).to.include('1 of 3');
        get('[aria-label="Remove keyword 1"]').click();
        expect(get('.aff-count').textContent).to.include('3 of 3');
    });

    it('pauses and resumes locally, rebuilding only the current loader on Apply', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['uncommented']];
        dom = createEditorDom({ initial, cards: activities.uncommented });
        const { get, all, open, check, apply, manager, visibleCards, clock } = dom;
        const before = new Map(manager.values);

        clock.tick(200);
        const oldCancel = get('.anilist-feed-cancel');

        expect(oldCancel).to.exist;
        get('.aff-pause').click();
        expect(get('.aff-state').textContent).to.equal('Paused');
        expect(oldCancel.isConnected).to.be.false;
        expect(visibleCards()).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
        await dom.append(activities.uncommented);
        expect(visibleCards()).to.have.length(2);
        get('.aff-pause').click();
        expect(visibleCards()).to.be.empty;
        expect(manager.values).to.deep.equal(before);

        for (let attempt = 0; attempt < 3; attempt++) {
            open('defaults');
            manager.open();
            expect(all('dialog')).to.have.length(1);
            check('No comments');
            await apply();
            expect(all('.aff-controls')).to.have.length(1);
            expect(manager.commands.size).to.equal(1);
            expect(visibleCards()).to.have.length(attempt === 1 ? 0 : 2);
            expect(clock.countTimers()).to.be.at.most(1);
        }

        clock.tick(200);
        expect(clock.countTimers()).to.equal(0);
        expect(get('.anilist-feed-cancel')).to.be.null;
    });

    it('keeps setup announcements and restored focus on the active feed when other controls remain on the page', async () => {
        dom = createEditorDom({ cards: '<h2 class="section-header">Activity</h2>' + activities.text });
        const { document, feed, get, flush } = dom;
        const other = get('.aff-controls').cloneNode(true);
        const open = feed.querySelector('.aff-open');

        document.body.prepend(other);
        get('.aff-later').click();
        expect(document.activeElement).to.equal(open);
        expect(other.querySelector('.aff-announcement').textContent).to.be.empty;
        expect(feed.querySelector('.aff-announcement').textContent).to.include('Filters');
        open.click();
        const replacement = feed.cloneNode(true);

        feed.replaceWith(replacement);
        await flush();
        get('.aff-cancel').click();
        expect(document.activeElement).to.equal(replacement.querySelector('.aff-open'));
    });

    it('keeps the active draft through a same-page remount but releases it on navigation', async () => {
        const header = '<h2 class="section-header">Recent Activity<span class="feed-select">All</span></h2>';

        dom = createEditorDom({ initial: defaultSettings(), cards: header + activities.uncommented });
        const { window, document, feed, get, all, open, check, flush, clock, manager } = dom;
        const stale = get('.aff-open');

        get('h2').outerHTML = header;
        await flush();
        expect(get('h2 .aff-open')).to.equal(stale);
        expect(get('.feed-select').textContent).to.equal('All');
        open('defaults');
        check('No comments');
        const dialog = get('dialog');
        const replacement = feed.cloneNode(true);

        replacement.insertAdjacentHTML('beforeend', activities.text);
        expect(get('.aff-count').textContent).to.include('0 of 1');
        feed.remove();
        await flush();
        expect(get('dialog')).to.equal(dialog);
        expect(get('.aff-count').textContent).to.include('No activities loaded');
        document.body.prepend(replacement);
        await flush();
        expect(get('dialog')).to.equal(dialog);
        expect(get('.aff-count').textContent).to.include('1 of 2');
        expect(all('.aff-open')).to.have.length(1);
        get('.aff-cancel').click();
        expect(document.activeElement).to.equal(get('.aff-open'));
        stale.click();
        expect(get('dialog')).to.be.null;
        open('defaults');
        check('No comments');
        window.history.pushState({}, '', '/user/example/');
        document.body.append('navigation');
        await flush();
        expect(get('dialog')).to.be.null;
        expect(get('.aff-state').textContent).to.equal('Disabled');
        expect(get('.aff-pause').hidden).to.be.true;
        expect(clock.countTimers()).to.equal(0);
        open();
        expect(get('dialog')).to.exist;
        window.history.pushState({}, '', '/forum');
        document.body.append('navigation');
        await flush();
        expect(get('.aff-controls, dialog')).to.be.null;
        manager.open();
        expect(get('dialog')).to.exist;
        expect(get('#aff-tab-defaults').getAttribute('aria-selected')).to.equal('true');
        expect(get('.aff-rules')).to.exist;
        dom.stop();
        expect(get('dialog, style, .aff-controls')).to.be.null;
    });
});
