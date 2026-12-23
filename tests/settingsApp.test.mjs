import { expect } from 'chai';
import { defaultSettings, initializeApp } from '../src/index.mjs';
import { activities, createFeedDom, createManager } from './fixtures/index.mjs';

describe('Applying manager preferences', () => {
    let dom;
    let manager;
    let stop;
    const get = selector => dom.document.querySelector(selector);

    function start(api = manager.api) {
        stop = initializeApp(dom.window, api);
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
            manager.open();
            manager.open();
            expect(dom.document.querySelectorAll('dialog')).to.have.length(1);
            expect(get('dialog').textContent).to.include(warning);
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

        start({
            ...manager.api,
            getValue(key) {
                if (!available) {
                    throw new Error('Try again');
                }

                return manager.api.getValue(key);
            },
        });

        available = true;
        manager.open();
        expect(get('.aff-choices input').checked).to.be.true;
        expect(dom.visibleCards()).to.have.length(1);
        get('.aff-cancel').click();
        expect(manager.storage.read().settings).to.deep.equal(saved);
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
        get('.aff-choices input').click();
        get('.aff-primary').click();
        await Promise.resolve();
        expect(get('.aff-error').textContent).to.include('verify');
        expect(get('.aff-choices input').checked).to.be.false;
        expect(manager.storage.read().settings).to.deep.equal(initial);
        expect(dom.visibleCards()).to.be.empty;
        blocked = false;
        get('.aff-primary').click();
        await Promise.resolve();
        expect(get('dialog')).to.be.null;
        expect(manager.storage.read().settings).to.deep.equal(defaultSettings());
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
        get('.aff-choices input').click();
        get('#aff-tab-transfer').click();
        get('.aff-restore').click();
        expect(get('.aff-review').textContent).to.include('before your last saved change').and.to.include('No comments');
        expect(get('.aff-compare').textContent).to.include('5').and.to.include('Saved · 2');
        expect(dom.visibleCards()).to.have.length(1);
        get('.aff-discard').click();
        get('#aff-tab-filters').click();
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
        expect(get('.aff-notice')).to.be.null;
        expect(get('.aff-review').textContent).to.include('No comments');
        get('#aff-tab-filters').click();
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
