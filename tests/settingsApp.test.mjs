import { expect } from 'chai';
import { defaultSettings, initializeApp } from '../src/index.mjs';
import { activities, createEditorDom, createFeedDom, createManager } from './fixtures/index.mjs';

describe('Applying manager preferences', () => {
    let dom;
    let manager;
    let stop;
    const get = selector => dom.document.querySelector(selector);

    function start(api = manager.api) {
        stop = initializeApp(dom.window, api);
    }

    function startWithStorageAccess(isAvailable) {
        start({
            ...manager.api,
            getValue(key) {
                if (!isAvailable()) {
                    throw new Error('Try again');
                }

                return manager.api.getValue(key);
            },
        });
    }

    beforeEach(() => {
        dom = createFeedDom({ cards: activities.uncommented });
        manager = createManager();
    });

    afterEach(() => {
        stop();
        dom.dispose();
    });

    for (const [status, value, warning] of [
        ['empty', undefined, ''],
        ['unavailable', undefined, 'permissions'],
        ['damaged', '{', 'damaged'],
        ['newer', '{"schemaVersion":999}', 'newer'],
    ]) {
        it('offers the editor without touching the feed or storage when data is ' + status, async () => {
            if (value !== undefined) {
                manager.values.set('activityFeedFilter.settings', value);
            }

            const before = new Map(manager.values);

            start(status === 'unavailable' ? { ...manager.api, setValue: undefined } : manager.api);
            expect(!!get('.aff-configure')).to.equal(status === 'empty');
            expect(get('.aff-state').textContent).to.equal(status === 'empty' ? 'Set up' : 'Needs attention');
            expect(get('.aff-open').title).to.include(warning);
            manager.open();
            manager.open();
            expect(dom.document.querySelectorAll('dialog')).to.have.length(1);
            expect(get('dialog').textContent).to.include(warning);
            expect(get('#aff-tab-filters').getAttribute('aria-selected')).to.equal('true');
            expect(get('.aff-choices, .aff-reset')).to.be.null;

            if (status === 'unavailable' || status === 'newer') {
                get('#aff-tab-defaults').click();
                get('.aff-choices input').click();
                get('.aff-primary').click();
                expect(get('.aff-primary').disabled).to.be.true;
                expect(get('.aff-dismiss')).to.be.null;
                expect(get('.aff-notice').textContent).to.include(warning);
                expect(get('footer .aff-error').textContent).to.be.empty;
            }

            get('.aff-cancel').click();
            await dom.clock.tickAsync(16000);
            expect(manager.values).to.deep.equal(before);
            expect(dom.visibleCards()).to.have.length(1);
            expect(dom.clicks).to.be.empty;
            expect(get('.anilist-feed-cancel')).to.be.null;
        });
    }

    it('re-reads preferences when storage becomes available after startup', () => {
        const saved = defaultSettings();

        saved.shared.groups = [['uncommented']];
        manager.storage.save(saved);
        let available = false;

        startWithStorageAccess(() => available);
        available = true;
        manager.open();
        get('#aff-tab-defaults').click();
        expect(get('.aff-choices input').checked).to.be.true;
        expect(dom.visibleCards()).to.have.length(1);
        get('.aff-cancel').click();
        expect(manager.storage.read().settings).to.deep.equal(saved);
    });

    it('opens Defaults from the manager away from a feed even when all feeds are disabled', async () => {
        const saved = defaultSettings();

        for (const feed of Object.values(saved.feeds)) {
            feed.mode = 'disabled';
        }

        manager.storage.save(saved);
        dom.window.history.replaceState({}, '', '/forum');
        start();
        expect(get('.aff-open')).to.be.null;
        manager.open();
        expect(dom.document.activeElement).to.equal(get('#aff-tab-defaults'));
        expect(get('#aff-tab-defaults').getAttribute('aria-selected')).to.equal('true');
        expect(get('.aff-feed-mode')).to.be.null;
        expect(get('.aff-scope').textContent).to.include('No feeds');
        get('.aff-choices input').click();
        get('#aff-tab-filters').click();
        expect(get('.aff-feed-mode').value).to.equal('disabled');
        expect(get('.aff-summary').textContent).to.include('Disabled');
        expect(get('.aff-breakdown').hidden).to.be.true;
        get('#aff-tab-defaults').click();
        expect(get('.aff-choices input').checked).to.be.true;
        get('.aff-actions .aff-primary').click();
        await Promise.resolve();
        const { settings } = manager.storage.read();

        expect(settings.shared.groups).to.deep.equal([['uncommented']]);
        expect(settings.feeds).to.deep.equal(saved.feeds);
        expect(dom.visibleCards()).to.have.length(1);
    });

    it('distinguishes postponed setup from enabled automatic loading without any rules', async () => {
        start();
        get('.aff-later').click();
        expect(get('.aff-state').textContent).to.equal('Set up');
        expect(get('.aff-banner')).to.be.null;
        stop();
        start();
        expect(get('.aff-later')).not.to.be.null;
        get('.aff-configure').click();
        get('.aff-actions .aff-primary').click();
        await Promise.resolve();
        expect(dom.document.activeElement).to.equal(get('.aff-open'));
        expect(get('.aff-state').textContent).to.include('0 rules').and.to.include('Auto-load');
        expect(get('.aff-open').title).to.include('Automatic loading is on');
        get('.aff-pause').click();
        expect(get('.aff-state').textContent).to.equal('Paused');
        stop();
        start();
        expect(get('.aff-banner')).to.be.null;
        expect(get('.aff-state').textContent).to.include('0 rules');
    });

    it('keeps working filters on a temporary read failure and clears the alert after a successful Resume', () => {
        const saved = defaultSettings();
        let available = true;

        saved.shared.groups = [['uncommented']];
        manager.storage.save(saved);
        startWithStorageAccess(() => available);
        get('.aff-pause').click();
        available = false;
        get('.aff-pause').click();
        expect(dom.visibleCards()).to.be.empty;
        expect(get('.aff-state').textContent).to.equal('Needs attention');
        expect(get('.aff-open').title).to.include('permissions');
        get('.aff-pause').click();
        available = true;
        get('.aff-pause').click();
        expect(get('.aff-state').textContent).to.equal('1 rule');
        expect(dom.visibleCards()).to.be.empty;
    });

    it('keeps old blank keywords recoverable and inactive until the user cleans up the draft and applies', async () => {
        const saved = defaultSettings();

        function focusSharedKeyword(selector) {
            const action = get(selector);

            expect(action.hidden).to.be.false;
            action.click();
            expect(get('#aff-tab-defaults').getAttribute('aria-selected')).to.equal('true');
            expect(dom.document.activeElement).to.equal(get('.aff-keyword'));
            expect(get('.aff-keyword').value).to.equal('   ');
        }

        saved.shared.groups = [['uncommented'], ['containsStrings']];
        saved.shared.keywords = [['   ']];
        saved.feeds.profile.custom = {
            ...saved.shared,
            groups: [['images', 'containsStrings'], ['gifs']],
            keywords: [['\n']],
        };

        manager.values.set('activityFeedFilter.settings', JSON.stringify(saved));
        start();
        await dom.clock.tickAsync(500);
        expect(dom.clicks).to.be.empty;
        expect(dom.visibleCards()).to.have.length(1);
        expect(get('.aff-state').textContent).to.equal('Needs attention');
        manager.open();
        expect(get('.aff-notice').textContent).to.include('Blank keywords');
        expect(get('.aff-keyword')).to.be.null;
        focusSharedKeyword('.aff-go-field');
        get('.aff-remove-blank-keywords').click();
        expect(manager.storage.read().settings).to.deep.equal(saved);
        expect(get('.aff-summary').textContent).to.include('No comments');
        get('.aff-primary').click();
        await Promise.resolve();
        expect(dom.visibleCards()).to.be.empty;
        expect(get('.aff-state').textContent).to.equal('1 rule');
        const { settings, previous } = manager.storage.read();

        expect(settings.shared).to.deep.include({ groups: [['uncommented']], keywords: [] });
        expect(settings.feeds.profile.custom).to.deep.include({ groups: [['gifs']], keywords: [] });
        expect(previous).to.deep.equal(saved);
        manager.open();
        get('#aff-tab-transfer').click();
        get('.aff-restore').click();
        focusSharedKeyword('.aff-fix-field');
        get('.aff-cancel').click();
        expect(manager.storage.read().settings).to.deep.equal(settings);
    });

    it('retains the active filter and open draft until a verified retry succeeds', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['uncommented']];
        manager.storage.save(initial);
        let blocked = true;

        start({
            ...manager.api,
            setValue(key, value) {
                if (!blocked) {
                    manager.api.setValue(key, value);
                }
            },
        });

        expect(dom.visibleCards()).to.be.empty;
        manager.open();
        get('#aff-tab-defaults').click();
        get('.aff-choices input').click();
        get('.aff-primary').click();
        await Promise.resolve();
        expect(get('footer .aff-error').textContent).to.include('verify').and.to.include('permissions').and.not.to.include('previous');
        expect(get('.aff-state').textContent).to.equal('Needs attention');
        expect(get('.aff-choices input').checked).to.be.false;
        expect(manager.storage.read().settings).to.deep.equal(initial);
        expect(dom.visibleCards()).to.be.empty;
        blocked = false;
        get('.aff-primary').click();
        await Promise.resolve();
        expect(get('dialog')).to.be.null;
        expect(manager.storage.read().settings).to.deep.equal(defaultSettings());
        expect(get('.aff-state').textContent).to.include('0 rules');
        expect(dom.visibleCards()).to.have.length(1);
        stop();
        expect(manager.commands.size).to.equal(0);
        expect(get('style')).to.be.null;
        start();
        expect(dom.visibleCards()).to.have.length(1);
    });

    it('keeps routine history out of the editor and compares the previous save only on request', async () => {
        const first = defaultSettings();

        first.targetLoadCount = 5;
        first.shared.groups = [['uncommented']];
        manager.storage.save(first);
        manager.storage.save(defaultSettings());
        const before = new Map(manager.values);

        start();
        manager.open();
        expect(get('.aff-notice, .aff-restore')).to.be.null;
        get('#aff-tab-defaults').click();
        get('.aff-choices input').click();
        get('#aff-tab-transfer').click();
        get('.aff-restore').click();
        expect(get('.aff-review').textContent).to.include('before your last saved change').and.to.include('No comments');
        expect(get('.aff-compare').textContent).to.include('5').and.to.include('Saved · 2');
        expect(dom.visibleCards()).to.have.length(1);
        get('.aff-discard').click();
        get('#aff-tab-defaults').click();
        expect(get('.aff-choices input').checked).to.be.true;
        expect(manager.values).to.deep.equal(before);
        get('#aff-tab-transfer').click();
        get('.aff-restore').click();
        get('.aff-actions .aff-primary').click();
        await Promise.resolve();
        expect(manager.storage.read().settings).to.deep.equal(first);
        expect(manager.storage.read().previous).to.deep.equal(defaultSettings());
        expect(get('.aff-banner')).to.be.null;
        manager.open();
        expect(get('.aff-notice, .aff-restore')).to.be.null;
    });

    it('lets the user dismiss a recovery notice and still find the copy under Import & export', () => {
        manager.storage.save(defaultSettings());
        manager.storage.save({ ...defaultSettings(), targetLoadCount: 4 });
        manager.values.delete('activityFeedFilter.settings');
        const before = new Map(manager.values);

        start();
        expect(get('.aff-state').textContent).to.equal('Needs attention');
        manager.open();
        expect(get('.aff-notice').textContent).to.include('missing');
        get('.aff-dismiss').click();
        expect(get('.aff-notice')).to.be.null;
        expect(dom.document.activeElement).to.equal(get('#aff-tab-filters'));
        get('.aff-cancel').click();
        manager.open();
        expect(get('.aff-notice')).to.be.null;
        get('#aff-tab-transfer').click();
        get('.aff-restore').click();
        expect(get('.aff-review').textContent).to.include('last working copy');
        expect(manager.values).to.deep.equal(before);
    });

    it('lets the user review a recovery copy before committing or cancelling it', async () => {
        const first = defaultSettings();

        first.shared.groups = [['uncommented']];
        manager.storage.save(first);
        manager.storage.save(defaultSettings());
        manager.values.set('activityFeedFilter.settings', 'broken');
        start();
        manager.open();
        get('.aff-restore').click();
        expect(get('.aff-notice').hidden).to.be.true;
        expect(get('.aff-review').textContent).to.include('No comments');
        get('#aff-tab-filters').click();
        expect(get('.aff-choices')).to.be.null;
        get('#aff-tab-defaults').click();
        expect(get('.aff-choices input').checked).to.be.true;
        get('.aff-cancel').click();
        expect(dom.visibleCards()).to.have.length(1);
        expect(manager.storage.read().status).to.equal('damaged');
        manager.open();
        get('.aff-restore').click();
        get('.aff-primary').click();
        await Promise.resolve();
        expect(manager.storage.read().settings).to.deep.equal(first);
        expect(dom.visibleCards()).to.be.empty;
        manager.open();
        expect(get('.aff-notice')).to.be.null;
        get('#aff-tab-transfer').click();
        expect(get('.aff-restore')).to.be.null;
    });
});

describe('Settings shared between two tabs', () => {
    let first;
    let second;
    let manager;

    beforeEach(() => {
        const initial = defaultSettings();

        initial.targetLoadCount = 1;
        initial.shared.groups = [['uncommented']];
        manager = createManager(initial);
        const options = { manager, cards: activities.uncommented + activities.images + activities.text, after: '' };

        first = createEditorDom(options);
        second = createEditorDom(options);
    });

    afterEach(() => {
        first.dispose();
        second.dispose();
    });

    it('keeps the second draft when two tabs try to save during the same commit', async () => {
        const held = new Set();
        const locks = {
            async request(name, options, action) {
                if (held.has(name) && options.ifAvailable) {
                    return action(null);
                }

                held.add(name);

                try {
                    return action({ name });
                } finally {
                    held.delete(name);
                }
            },
        };

        first.window.navigator.locks = locks;
        second.window.navigator.locks = locks;
        first.openDefaults();
        second.openDefaults();
        first.check('Images');
        second.check('GIFs');
        const write = manager.values.set.bind(manager.values);

        manager.values.set = (key, value) => {
            if (key === 'activityFeedFilter.previous') {
                manager.values.set = write;
                second.get('.aff-primary').click();
            }

            return write(key, value);
        };

        await first.apply();
        expect(first.get('dialog')).to.be.null;
        expect(second.get('footer .aff-error').textContent).to.include('Another tab');
        expect(second.get('.aff-summary').textContent).to.include('GIFs');
        const saved = manager.storage.read();

        expect(saved.settings.shared.groups).to.deep.equal([['uncommented'], ['images']]);
        expect(saved.previous.shared.groups).to.deep.equal([['uncommented']]);
        await second.apply();
        expect(second.get('.aff-reload')).not.to.be.null;
        expect(manager.storage.read()).to.deep.equal(saved);
    });

    it('retains a stale draft without overwriting another tab’s minimum and explicitly reloads before retry', async () => {
        first.openDefaults();
        second.open();
        first.check('Images');
        second.get('#aff-tab-preferences').click();
        second.change('input[type="number"]', '7');
        await second.apply();
        const latest = new Map(manager.values);

        await first.apply();
        expect(manager.values).to.deep.equal(latest);
        expect(first.get('.aff-summary').textContent).to.include('Images');
        expect(first.visibleCards()).to.have.length(2);
        first.get('#aff-tab-preferences').click();
        expect(first.get('input[type="number"]').value).to.equal('1');
        first.get('.aff-reload').click();
        expect(first.get('.aff-summary').textContent).not.to.include('Images');
        first.get('#aff-tab-preferences').click();
        expect(first.get('input[type="number"]').value).to.equal('7');
        first.get('#aff-tab-defaults').click();
        first.check('Images');
        await first.apply();
        expect(first.visibleCards()).to.have.length(1);
        expect(manager.storage.read().settings.targetLoadCount).to.equal(7);
        expect(manager.storage.read().previous.targetLoadCount).to.equal(7);
    });

    it('does not replace a newer save with a stale recovery review', async () => {
        manager.storage.save({ ...defaultSettings(), targetLoadCount: 6 });
        first.open();
        first.get('#aff-tab-transfer').click();
        first.get('.aff-restore').click();
        second.openDefaults();
        second.check('Images');
        await second.apply();
        const latest = new Map(manager.values);

        await first.apply();
        expect(first.get('.aff-review').textContent).to.include('No comments');
        expect(first.get('.aff-reload')).not.to.be.null;
        first.get('#aff-tab-preferences').click();
        first.change('input[type="number"]', '');
        first.get('#aff-tab-transfer').click();
        first.get('.aff-fix-field').click();
        first.change('input[type="number"]', '6');
        expect(first.get('.aff-reload')).not.to.be.null;
        expect(first.get('.aff-primary').disabled).to.be.true;
        expect(manager.values).to.deep.equal(latest);
    });

    it('reads the newest rules on Resume so the feed and editor agree without another save', async () => {
        first.get('.aff-pause').click();
        expect(first.visibleCards()).to.have.length(3);
        second.openDefaults();
        second.check('Images');
        await second.apply();
        const latest = new Map(manager.values);

        first.get('.aff-pause').click();
        expect(first.get('.aff-state').textContent).to.equal('2 rules');
        expect(first.visibleCards()).to.have.length(1);
        first.open();
        expect(first.get('.aff-count').textContent).to.include('1 of 3');
        first.get('.aff-cancel').click();
        expect(first.visibleCards()).to.have.length(1);
        expect(manager.values).to.deep.equal(latest);
    });

    it('does not resume stale filters after their saved configuration was cleared', () => {
        first.get('.aff-pause').click();
        manager.values.clear();
        first.get('.aff-pause').click();
        expect(first.get('.aff-pause').hidden).to.be.true;
        expect(first.get('.aff-state').textContent).to.equal('Set up');
        expect(first.visibleCards()).to.have.length(3);
        first.open();
        expect(first.get('.aff-count').textContent).to.include('3 of 3');
        expect(manager.values.size).to.equal(0);
    });
});
