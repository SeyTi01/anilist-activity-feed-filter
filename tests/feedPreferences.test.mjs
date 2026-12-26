import { expect } from 'chai';
import { defaultSettings } from '../src/settings.mjs';
import { activities, createEditorDom, createFeedDom, createManager } from './fixtures/index.mjs';
import { initializeApp } from '../src/app.mjs';

const social = '/anime/1/Cowboy-Bebop/social';
const cards = activities.gif + activities.uncommented + activities.text;
const mode = '.aff-scope select';
const choices = ['Default', 'Custom', 'Disabled'];

describe('Choosing filters for each feed', () => {
    let dom;

    afterEach(() => dom.dispose());

    function navigate(path) {
        dom.window.history.pushState({}, '', path);
        dom.window.dispatchEvent(new dom.window.PopStateEvent('popstate'));
    }

    it('shows individual rules only for Custom and keeps all four selectors stable across mode changes', () => {
        dom = createEditorDom({ cards });
        const { open, get, all, change, document } = dom;

        open('preferences');
        const feeds = all('.aff-feed-mode').map(select => select.getAttribute('aria-label'));

        expect(feeds).to.deep.equal(['Home', 'Anime & manga Social', 'User profiles', 'Signed-out home']);

        for (const feed of feeds) {
            const selector = `[aria-label="${feed}"]`;

            for (const value of ['custom', 'disabled', 'default', 'custom']) {
                change(selector, value);
                const select = get(selector);
                const row = select.closest('.aff-feed-row');

                expect(document.activeElement).to.equal(select);
                expect(Array.from(select.options, option => option.textContent)).to.deep.equal(choices);
                expect(!!row.querySelector('.aff-edit-feed')).to.equal(value === 'custom');
                expect(!!row.querySelector('.aff-copy-defaults')).to.equal(value === 'custom');
            }

            get(`[aria-label="Edit ${feed} filters"]`).click();
            expect(document.activeElement).to.equal(get(mode));
            expect(get('.aff-scope .aff-copy-defaults').textContent).to.equal('Copy defaults');
            expect(get('.aff-rules')).to.exist;

            for (const value of ['default', 'disabled']) {
                change(mode, value);
                expect(all(mode + ' option').map(option => option.textContent)).to.deep.equal(choices);
                expect(get('.aff-rules, .aff-reset, .aff-copy-defaults')).to.be.null;
                expect(!!get('.aff-edit-defaults')).to.equal(value === 'default');
            }

            dom.selectTab('preferences');
        }
    });

    it('opens shared rules explicitly and applies changes only to feeds set to Default', async () => {
        dom = createEditorDom({ cards, initial: defaultSettings() });
        const { open, get, check, change, apply, manager, document, visibleCards } = dom;

        open();
        expect(get(mode).value).to.equal('default');
        expect(get('.aff-rules, .aff-reset, .aff-copy-defaults')).to.be.null;
        expect(get('.aff-shared').textContent).to.include('Changes apply to Home and Anime & manga Social.');
        get('.aff-edit-defaults').focus();
        get('.aff-edit-defaults').click();
        expect(document.activeElement).to.equal(get('#aff-tab-defaults'));
        expect(get('.aff-changes').textContent).to.equal('Feeds using defaults · Home and Anime & manga Social');
        expect(get('.aff-feed-mode, .aff-copy-defaults')).to.be.null;
        check('GIFs');
        dom.selectTab('preferences');
        change('[aria-label="Home"]', 'custom');
        change('[aria-label="User profiles"]', 'default');
        dom.selectTab('defaults');
        expect(get('.aff-changes').textContent).to.equal('Feeds using defaults · User profiles and Anime & manga Social');
        check('No comments');
        expect(get('.aff-count').textContent).to.include('Home preview').and.to.include('2 of 3');
        expect(visibleCards()).to.have.length(3);
        await apply();
        const { settings } = manager.storage.read();

        expect(settings.shared.groups).to.deep.equal([['gifs'], ['uncommented']]);
        expect(settings.feeds.home.custom.groups).to.deep.equal([['gifs']]);
        expect(visibleCards()).to.have.length(2);
        navigate('/user/Example/');
        expect(visibleCards()).to.have.length(1);
        navigate(social);
        expect(visibleCards()).to.have.length(1);
        navigate('/social');
        expect(visibleCards()).to.have.length(3);
    });

    it('keeps the same shared scope in both matching modes when Home has pending custom settings', () => {
        dom = createEditorDom({ cards, initial: defaultSettings() });
        const { open, get, check, change, selectTab } = dom;

        open();
        change(mode, 'custom');
        selectTab('defaults');
        expect(get('.aff-scope').textContent).to.equal('These rules apply to all feeds set to Default in Preferences.');

        for (const choice of ['Hide matching', 'Only show matching', 'Hide matching']) {
            check(choice);
            expect(get('.aff-count').textContent).to.include('Home preview');
            expect(get('.aff-changes').textContent).to.equal('Feeds using defaults · Anime & manga Social');
        }

        selectTab('preferences');
        expect(get('.aff-changes').textContent).to.equal('Affected feeds · Home');
    });

    it('previews the current Home feed while editing and saving signed-out Home', async () => {
        dom = createEditorDom({ cards, initial: defaultSettings() });
        const { get, open, check, change, apply, manager, visibleCards } = dom;

        open('preferences');
        expect(get('[aria-label="Signed-out home"]').value).to.equal('disabled');
        change('[aria-label="Signed-out home"]', 'custom');
        get('[aria-label="Edit Signed-out home filters"]').click();
        expect(get('.aff-title').textContent).to.include('Signed-out home');
        expect(get(mode).value).to.equal('custom');
        check('GIFs');
        expect(get('.aff-count').textContent).to.include('Home preview').and.to.include('3 of 3');
        expect(get('.aff-changes').textContent).to.equal('Affected feeds · Signed-out home');
        expect(manager.storage.read().settings.feeds.guestHome.mode).to.equal('disabled');
        await apply();
        expect(visibleCards()).to.have.length(3);
        navigate('/social');
        expect(visibleCards()).to.have.length(2);
        expect(get('.aff-state').textContent).to.equal('1 rule');
    });

    it('offers the retained custom rules and a fresh copy separately, with Undo before applying a replacement', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['uncommented']];
        initial.feeds.profile.custom = { ...defaultSettings().shared, groups: [['gifs']] };
        dom = createEditorDom({ cards, initial });
        const { get, open, change, check, apply, manager } = dom;

        open('preferences');
        const profiles = '[aria-label="User profiles"]';

        expect(get(profiles + ' [value="custom"]').textContent).to.equal('Custom');
        expect(get(profiles + ' [value="copy"]')).to.be.null;
        change(profiles, 'custom');
        get('[aria-label="Edit User profiles filters"]').click();
        expect(get('.aff-choices :checked').parentElement.textContent).to.equal('GIFs');
        check('Images');
        get('.aff-copy-defaults').click();
        expect(get('.aff-choices :checked').parentElement.textContent).to.equal('No comments');
        expect(dom.document.activeElement).to.equal(get('.aff-undo-draft'));
        get('.aff-undo-draft').click();
        expect(dom.all('.aff-choices :checked').map(node => node.parentElement.textContent)).to.deep.equal(['Images', 'GIFs']);
        dom.selectTab('preferences');
        get('[aria-label="Copy defaults to User profiles"]').click();
        expect(get('.aff-undo-bar').textContent).to.include('Copied defaults to User profiles');
        expect(manager.storage.read().settings).to.deep.equal(initial);
        await apply();
        expect(manager.storage.read().settings.feeds.profile.custom).to.deep.equal(initial.shared);
    });

    it('keeps Pause for other feeds and announces a resume when the active feed changes', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['gifs']];
        dom = createEditorDom({ cards, initial, after: '' });
        const { get, open, change, check, apply, visibleCards } = dom;

        get('.aff-pause').click();
        open();
        expect(get('.aff-count').textContent).to.include('Home after resuming').and.to.include('2 of 3');
        dom.selectTab('preferences');
        change('[aria-label="User profiles"]', 'custom');
        expect(get('.aff-primary').textContent).to.equal('Apply');
        await apply();
        expect(get('.aff-state').textContent).to.equal('Paused');
        expect(visibleCards()).to.have.length(3);
        dom.open('defaults');
        check('No comments');
        expect(get('.aff-primary').textContent).to.equal('Apply & resume');
        expect(get('.aff-changes').textContent).to.equal('Feeds using defaults · Home and Anime & manga Social');
        await apply();
        expect(get('.aff-state').textContent).to.equal('2 rules');
        expect(visibleCards()).to.have.length(1);
    });

    it('leaves searches alone when editing another feed and retries a stopped search on reapply', async () => {
        dom = createEditorDom({ cards, initial: defaultSettings() });
        const { get, open, change, apply, feed, flush, clock, clicks } = dom;

        clock.tick(200);
        get('.load-more').click();
        open('preferences');
        change('[aria-label="User profiles"]', 'custom');
        await apply();
        expect(get('.aff-loading').textContent).to.include('0 of 2 found · new');
        await dom.append(activities.text, { tick: 200 });
        expect(clicks).to.have.length(2);
        expect(get('.aff-loading').textContent).to.include('1 of 2 found · new');
        get('.anilist-feed-cancel').click();
        feed.replaceChildren(feed.lastElementChild);
        await flush();
        open('preferences');
        change('[aria-label="User profiles"]', 'disabled');
        expect(get('.aff-primary').textContent).to.equal('Apply');
        await apply();
        clock.tick(200);
        expect(clicks).to.have.length(2);
        open();
        expect(get('.aff-primary').textContent).to.equal('Apply & search');
        await apply();
        clock.tick(200);
        expect(clicks).to.have.length(3);
    });

    it('links to unfinished rules while keeping unrelated modes editable and prevents copying partial defaults', () => {
        dom = createEditorDom({ cards });
        const { get, open, check, change, document } = dom;

        open();
        change(mode, 'custom');
        dom.selectTab('defaults');
        check('Keywords');
        dom.selectTab('preferences');
        expect(get('.aff-count').textContent).to.include('Finish the rule');
        expect(get('[aria-label="Copy defaults to Home"]').disabled).to.be.true;
        get('[aria-label="Edit Home filters"]').click();
        expect(get('.aff-copy-defaults').disabled).to.be.true;
        dom.selectTab('preferences');
        const profiles = '[aria-label="User profiles"]';

        expect(get(profiles).disabled).to.be.false;
        expect(get(profiles + ' [value="custom"]').disabled).to.be.true;
        change(profiles, 'default');
        get('.aff-go-field').click();
        expect(document.activeElement).to.equal(get('.aff-keyword'));
        change('.aff-keyword', 'post');
        expect(get('.aff-changes').textContent).to.include('User profiles');
        dom.selectTab('preferences');
        expect(get(profiles + ' [value="custom"]').disabled).to.be.false;
        expect(get('[aria-label="Copy defaults to Home"]').disabled).to.be.false;
    });

    it('returns keyboard focus to an unfinished Custom field when its mode is locked', () => {
        dom = createEditorDom({ cards });
        const { get, open, check, change, document } = dom;

        open();
        change(mode, 'custom');
        check('Keywords');
        dom.selectTab('preferences');
        expect(get('[aria-label="Home"]').disabled).to.be.true;
        const edit = get('[aria-label="Edit Home filters"]');

        edit.focus();
        edit.click();
        expect(document.activeElement).to.equal(get('.aff-keyword'));
        change('.aff-keyword', 'post');
        expect(get(mode).disabled).to.be.false;
    });

    it('can repair a retained custom keyword from Preferences when selecting Custom locks the selector', async () => {
        const manager = createManager();
        const settings = defaultSettings();

        settings.feeds.profile.custom = { ...settings.shared, groups: [['containsStrings']], keywords: [[' ']] };
        manager.values.set('activityFeedFilter.settings', JSON.stringify(settings));
        dom = createEditorDom({ cards, manager });
        const { get, open, change, document, apply } = dom;

        open('preferences');
        change('[aria-label="User profiles"]', 'custom');
        expect(document.activeElement).to.equal(get('[aria-label="Edit User profiles filters"]'));
        document.activeElement.click();
        expect(document.activeElement).to.equal(get('.aff-keyword'));
        change('.aff-keyword', 'post');
        await apply();
        expect(manager.storage.read().settings.feeds.profile.custom.keywords).to.deep.equal([['post']]);
    });

    it('copies shared defaults once and keeps custom rules through Default, Disabled, reload and navigation', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['gifs']];
        const manager = createManager(initial);

        dom = createEditorDom({ cards, route: social, manager });
        const { open, get, check, change, apply, visibleCards, feed } = dom;
        const [gif, uncommented, text] = feed.children;

        open();
        expect(get('.aff-hint').textContent).to.include('Social');
        expect(get('.aff-scope').textContent).to.include('Shared defaults');
        change(mode, 'custom');
        expect(get('.aff-scope').textContent).to.include('Only changes Anime & manga Social');
        expect(get('.aff-count').textContent).to.include('2 of 3');
        check('GIFs');
        check('No comments');
        expect(visibleCards()).to.deep.equal([uncommented, text]);
        await apply();
        expect(visibleCards()).to.deep.equal([gif, text]);
        navigate('/home');
        expect(visibleCards()).to.deep.equal([uncommented, text]);
        dom.open('defaults');
        expect(get('.aff-changes').textContent).to.equal('Feeds using defaults · Home');
        check('Text only');
        await apply();
        expect(visibleCards()).to.deep.equal([uncommented]);
        navigate('/manga/30002/Berserk/social/');
        expect(visibleCards()).to.deep.equal([gif, text]);
        open();
        change(mode, 'default');
        expect(get('.aff-count').textContent).to.include('1 of 3');
        await apply();
        expect(visibleCards()).to.deep.equal([uncommented]);
        open();
        change(mode, 'disabled');
        await apply();
        expect(visibleCards()).to.have.length(3);
        dom.dispose();
        dom = createEditorDom({ cards, route: social, manager });
        expect(dom.get('.aff-state').textContent).to.equal('Disabled');
        dom.open();
        dom.change(mode, 'custom');
        expect(dom.get('.aff-summary').textContent).to.include('No comments');
        await dom.apply();
        expect(dom.visibleCards()).to.deep.equal([dom.feed.children[0], dom.feed.children[2]]);
    });

    it('keeps both ways to reopen the editor after disabling every feed and cancels pending loading', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['uncommented']];
        dom = createEditorDom({ initial, cards: activities.uncommented });
        const { open, get, all, manager, change, apply, clock, visibleCards } = dom;

        clock.tick(200);
        expect(get('.anilist-feed-cancel').hidden).to.be.false;
        open('preferences');
        expect(all('.aff-feed-mode')).to.have.length(4);
        change('[aria-label="Home"]', 'disabled');
        change('[aria-label="Anime & manga Social"]', 'disabled');
        expect(get('.aff-count').textContent).to.include('1 of 1');
        expect(visibleCards()).to.be.empty;
        await apply();
        expect(visibleCards()).to.have.length(1);
        expect(clock.countTimers()).to.equal(0);
        expect(get('.anilist-feed-cancel, .anilist-feed-limit')).to.be.null;
        await dom.append(activities.uncommented, { tick: 200 });
        expect(dom.clicks).to.have.length(1);
        expect(visibleCards()).to.have.length(2);

        for (const path of ['/home', '/social', '/user/example/', social]) {
            navigate(path);
            expect(all('.aff-controls')).to.have.length(1);
            expect(get('.aff-state').textContent).to.equal('Disabled');
            open();
            expect(get(mode).value).to.equal('disabled');
            get('.aff-cancel').click();
            manager.open();
            expect(get(mode).value).to.equal('disabled');
            get('.aff-cancel').click();
        }

        open();
        change(mode, 'default');
        await apply();
        expect(visibleCards()).to.be.empty;
        expect(get('.aff-state').textContent).to.equal('1 rule');
    });

    it('validates the shared target and uses only new visible results on manual batches', async () => {
        dom = createEditorDom({ cards: activities.text + activities.gif, route: social });
        const { get, open, check, apply, change, clock, clicks, manager } = dom;
        const target = 'input[type="number"]';

        open('defaults');
        check('No comments');
        dom.selectTab('preferences');
        expect(get(target).value).to.equal('2');
        expect(get('.aff-body').textContent).to.include('all enabled feeds');

        for (const invalid of ['', '0', '-1', '1.5']) {
            change(target, invalid);
            expect(get('.aff-summary').textContent).to.include('whole numbers');
            expect(get('.aff-feed-mode:disabled')).to.be.null;
            await apply();
            expect(dom.document.activeElement).to.equal(get(target));
        }

        expect(manager.values.size).to.equal(0);
        change(target, '3');
        await apply();
        expect(manager.storage.read().settings.targetLoadCount).to.equal(3);
        clock.tick(200);
        expect(clicks).to.have.length(1);
        await dom.append(activities.text + activities.uncommented, { tick: 200 });
        expect(clock.countTimers()).to.equal(0);
        get('.load-more').click();
        await dom.append(activities.text + activities.text, { tick: 200 });
        expect(clicks).to.have.length(3);
        await dom.append(activities.text, { tick: 200 });
        expect(clock.countTimers()).to.equal(0);
        expect(clicks).to.have.length(3);
    });

    it('handles a navigation event with no DOM changes and removes the listener on disposal', () => {
        const initial = defaultSettings();

        initial.shared.groups = [['gifs']];
        dom = createFeedDom({ cards });
        const { window, document, visibleCards } = dom;

        window.navigation = new window.EventTarget();
        const stop = initializeApp(window, createManager(initial).api);

        expect(visibleCards()).to.have.length(2);
        document.querySelector('.aff-open').click();
        window.history.pushState({}, '', '/social');
        window.navigation.dispatchEvent(new window.Event('currententrychange'));
        expect(document.querySelector('dialog')).to.be.null;
        expect(visibleCards()).to.have.length(3);
        stop();
        window.history.pushState({}, '', '/home');
        window.navigation.dispatchEvent(new window.Event('currententrychange'));
        expect(document.querySelector('.aff-open')).to.be.null;
        expect(visibleCards()).to.have.length(3);
    });
});
