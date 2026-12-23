import { expect } from 'chai';
import { defaultSettings, exportPreferences, setFeedMode } from '../src/index.mjs';
import { activities, createEditorDom, createManager, settings } from './fixtures/index.mjs';

async function chooseFile({ window, get, flush }, source, name = 'settings.txt') {
    const prototype = window.HTMLInputElement.prototype;
    const click = prototype.click;
    let detached = false;

    prototype.click = function () {
        detached = this.type === 'file' && !this.isConnected;
        const files = [{ name, text: async () => source }];

        Object.defineProperty(this, 'files', { value: files });
        this.dispatchEvent(new window.Event('change'));
    };

    try {
        get('.aff-file').click();
    } finally {
        prototype.click = click;
    }

    expect(detached).to.be.true;
    await flush();
}

describe('Setup, import review and recovery', () => {
    let dom;

    afterEach(() => dom.dispose());

    it('dismisses setup across feed replacements without writing defaults or starting a load', async () => {
        dom = createEditorDom({ cards: '<h2 class="section-header">Activity</h2>' + activities.text });
        const { all, feed, get, flush, manager, clicks, clock } = dom;

        feed.replaceWith(feed.cloneNode(true));
        await flush();
        expect(all('.aff-banner')).to.have.length(1);
        get('.aff-configure').click();
        expect(get('#aff-tab-filters').getAttribute('aria-selected')).to.equal('true');
        get('.aff-cancel').click();
        get('.aff-later').click();
        const current = get('.activity-feed');

        current.replaceWith(current.cloneNode(true));
        await flush();
        expect(get('.aff-banner')).to.be.null;
        manager.open();
        get('#aff-tab-transfer').click();
        expect(get('details').textContent).to.include('another browser').and.to.include('cannot recover');
        get('.aff-cancel').click();
        await clock.tickAsync(16000);
        expect(clicks).to.be.empty;
        expect(manager.values.size).to.equal(0);
    });

    it('discards a late file read and explains how to recover if private paste is unavailable', async () => {
        dom = createEditorDom();
        const { get, window, manager, flush } = dom;
        const pending = Promise.withResolvers();

        window.MessageChannel = undefined;
        get('.aff-import').click();
        get('.aff-paste').click();
        expect(get('.aff-body .aff-error').textContent).to.include('text file');
        await chooseFile(dom, pending.promise);
        get('.aff-cancel').click();
        pending.resolve(JSON.stringify(settings()));
        await flush();
        expect(get('dialog')).to.be.null;
        expect(manager.values.size).to.equal(0);
    });

    it('blocks invalid imports and lets the user correct a draft and cancel without changing the feed', async () => {
        const input = settings({
            remove: { images: true, containsStrings: [['猫', 'abc'], 'other'] },
            options: { caseSensitive: true, targetLoadCount: 7, linkedConditions: ['images', 'unliked'] },
        });

        dom = createEditorDom({ initial: defaultSettings(), cards: activities.text + activities.gif + activities.imagesUnliked });
        const { get, open, check, manager, visibleCards } = dom;
        const before = new Map(manager.values);

        expect(get('.aff-banner')).to.be.null;
        open();
        get('#aff-tab-transfer').click();
        await chooseFile(dom, 'const config = { remove: privateExpression() };');
        expect(get('.aff-body .aff-error').textContent).to.include('Line 1').and.not.to.include('privateExpression');
        expect(get('.aff-actions .aff-primary').disabled).to.be.true;
        await chooseFile(dom, JSON.stringify(input));
        expect(get('.aff-source').textContent).to.include('GIFs');
        expect(get('.aff-actions .aff-primary').disabled).to.be.true;
        get('.aff-include').click();
        const review = get('.aff-review').textContent;

        for (const text of ['Images included GIFs', 'GIFs AND No likes', 'Saved · 2', '"猫" AND "abc"', 'Match case', 'Original 1.x settings']) {
            expect(review).to.include(text);
        }

        expect(get('.aff-count').textContent).to.include('2 of 3');
        get('#aff-tab-filters').click();
        check('Text only');
        get('#aff-tab-transfer').click();
        expect(get('.aff-review').textContent).to.include('Text only');
        expect(get('.aff-count').textContent).to.include('1 of 3');
        get('.aff-cancel').click();
        expect(manager.values).to.deep.equal(before);
        expect(visibleCards()).to.have.length(3);
    });

    it('keeps recovery from replacing an import review while editing its draft', async () => {
        const manager = createManager(defaultSettings());

        manager.storage.save({ ...defaultSettings(), targetLoadCount: 5 });
        manager.values.set('activityFeedFilter.settings', 'broken');
        dom = createEditorDom({ manager });
        const { open, get, change } = dom;

        open();
        expect(get('.aff-notice .aff-restore').hidden).to.be.false;
        get('#aff-tab-transfer').click();
        await chooseFile(dom, exportPreferences(defaultSettings()), 'backup.json');
        get('#aff-tab-preferences').click();
        change('input[type="number"]', '17');
        expect(get('.aff-notice .aff-restore').hidden).to.be.true;
        get('#aff-tab-transfer').click();
        expect(get('.aff-review').textContent).to.include('17');
        get('.aff-discard').click();
        get('#aff-tab-filters').click();
        expect(get('.aff-notice .aff-restore').hidden).to.be.false;
        expect(manager.storage.read().status).to.equal('damaged');
    });

    it('commits only a verified import, retries a failed save and offers Undo on replacement', async () => {
        const initial = defaultSettings();
        const manager = createManager(initial);
        const write = manager.api.setValue;
        const source = '// @version 1.8.5\n// private comment\nconst config = ' + JSON.stringify(settings({ remove: { uncommented: true } })) + ';';
        let blocked = true;

        manager.api.setValue = (key, value) => {
            if (!blocked) {
                write(key, value);
            }
        };

        dom = createEditorDom({ manager, cards: activities.uncommented + activities.text });
        const { open, get, visibleCards, apply } = dom;

        open();
        get('#aff-tab-transfer').click();
        await chooseFile(dom, source, 'filters.user.js');
        await apply();
        expect(get('footer .aff-error').textContent).to.include('verify');
        expect(manager.storage.read().settings).to.deep.equal(initial);
        expect(visibleCards()).to.have.length(2);
        expect(get('.aff-undo')).to.be.null;
        expect(get('.aff-review').textContent).to.include('No comments');
        blocked = false;
        await apply();
        expect(visibleCards()).to.have.length(1);
        expect(JSON.stringify([...manager.values])).not.to.include('private comment');
        expect(manager.storage.read().previous).to.deep.equal(initial);
        get('.aff-undo').click();
        expect(manager.storage.read().settings).to.deep.equal(initial);
        expect(visibleCards()).to.have.length(2);
        expect(get('.aff-banner')).to.be.null;
    });

    it('restores a backup from a disabled feed, including its inactive custom choices', async () => {
        const initial = defaultSettings();
        const backup = defaultSettings();

        for (const feed of Object.keys(initial.feeds)) {
            setFeedMode(initial, feed, 'disabled');
        }

        setFeedMode(backup, 'social', 'custom');
        backup.feeds.social.custom.groups = [['uncommented']];
        setFeedMode(backup, 'social', 'disabled');
        backup.shared.mode = 'only';
        backup.shared.groups = [['text']];
        dom = createEditorDom({ initial, cards: activities.uncommented + activities.text });
        const { open, get, apply, manager, visibleCards } = dom;

        open();
        get('#aff-tab-transfer').click();
        await chooseFile(dom, '{"schemaVersion":999}', 'future.json');
        await apply();
        expect(manager.storage.read().settings).to.deep.equal(initial);
        expect(get('.aff-body .aff-error').textContent).to.include('newer');
        await chooseFile(dom, exportPreferences(backup), 'backup.json');
        expect(get('.aff-compare').textContent).to.include('Inactive custom rules').and.to.include('Only show matching');
        expect(visibleCards()).to.have.length(2);
        await apply();
        expect(manager.storage.read().settings).to.deep.equal(backup);
        expect(visibleCards()).to.have.length(1);
        manager.storage.save(defaultSettings());
        get('.aff-undo').click();
        expect(get('.aff-banner').textContent).to.include('changed since import');
        expect(manager.storage.read().settings).to.deep.equal(defaultSettings());
    });
});
