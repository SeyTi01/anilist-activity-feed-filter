import { expect } from 'chai';
import { resolveObjectURL } from 'node:buffer';
import { defaultSettings, exportPreferences, setFeedMode } from '../src/index.mjs';
import { activities, createEditorDom, createManager, feedHeading, settings, withPasteFrame } from './fixtures/index.mjs';

async function chooseFile({ window, get, flush }, source, name = 'settings.txt', selector = '.aff-file') {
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
        get(selector).click();
    } finally {
        prototype.click = click;
    }

    expect(detached).to.be.true;
    await flush();
}

function chooseBackup(dom, backup = defaultSettings(), selector) {
    return chooseFile(dom, exportPreferences(backup), 'backup.json', selector);
}

async function downloadBackup({ window, get, clock }) {
    let link;

    window.Blob = Blob;
    window.URL.createObjectURL = URL.createObjectURL;
    window.URL.revokeObjectURL = URL.revokeObjectURL;

    window.HTMLAnchorElement.prototype.click = function () {
        link = this;
    };

    get('.aff-export').click();
    expect(link.download).to.equal('anilist-activity-filters.json');
    const file = resolveObjectURL(link.href);

    expect(file.type).to.equal('application/json');
    clock.runAll();
    expect(resolveObjectURL(link.href)).to.be.undefined;

    return JSON.parse(await file.text());
}

function damagedManager() {
    const manager = createManager(defaultSettings());

    manager.storage.save({ ...defaultSettings(), targetLoadCount: 5 });
    manager.values.set('activityFeedFilter.settings', 'broken');

    return manager;
}

describe('Setup, import review and recovery', () => {
    let dom;

    afterEach(() => dom.dispose());

    it('dismisses setup across feed replacements without writing defaults or starting a load', async () => {
        dom = createEditorDom({ cards: feedHeading + activities.text });
        const { all, feed, get, flush, manager, clicks, clock } = dom;

        feed.replaceWith(feed.cloneNode(true));
        await flush();
        expect(all('.aff-banner')).to.have.length(1);
        get('.aff-configure').click();
        expect(get('#aff-tab-filters').getAttribute('aria-selected')).to.equal('true');
        get('.aff-cancel').click();
        get('.aff-later').click();
        expect(dom.document.activeElement).to.equal(get('.aff-open'));
        expect(get('.aff-announcement').textContent).to.include('Filters').and.to.include('reload');
        const current = get('.activity-feed');

        current.replaceWith(current.cloneNode(true));
        await flush();
        expect(get('.aff-banner')).to.be.null;
        manager.open();
        dom.selectTab('transfer');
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

    it('keeps the paste outline until focus leaves the frame', () => {
        dom = createEditorDom();
        dom.get('.aff-import').click();
        withPasteFrame(dom, (child, input) => {
            const outline = () => child.getComputedStyle(input).outline;

            input.blur();
            const inactive = outline();

            child.document.hasFocus = () => true;
            child.document.dispatchEvent(new child.FocusEvent('focus'));
            expect(outline()).not.to.equal(inactive);
            input.dispatchEvent(new child.FocusEvent('blur'));
            expect(outline()).not.to.equal(inactive);
            child.document.hasFocus = () => false;
            child.document.dispatchEvent(new child.FocusEvent('blur'));
            expect(outline()).to.equal(inactive);
        });
    });

    it('keeps Choose file available during private paste and cancels the frame timeout on replacement', async () => {
        dom = createEditorDom();
        const { get, window, clock, manager } = dom;

        window.MessageChannel = MessageChannel;
        get('.aff-import').click();
        get('.aff-paste').click();
        const host = get('.aff-paste-host');

        expect(host.shadowRoot).to.be.null;
        expect(get('.aff-file').disabled).to.be.false;
        expect(get('.aff-file').closest('[hidden]')).to.be.null;
        await chooseBackup(dom);
        expect(host.isConnected).to.be.false;
        expect(clock.countTimers()).to.equal(0);
        expect(get('.aff-review')).to.exist;
        expect(manager.values.size).to.equal(0);
    });

    it('returns from the GIF question or chooses a different file without losing the earlier draft', async () => {
        dom = createEditorDom();
        const { open, get, change, document, manager } = dom;
        const source = JSON.stringify(settings({ remove: { images: true } }));
        const minimum = 'input[type="number"]';

        open('preferences');
        change(minimum, '17');
        dom.selectTab('transfer');
        await chooseFile(dom, source);
        const include = get('.aff-include');

        get('.aff-back').click();
        include.click();
        expect(document.activeElement).to.equal(get('.aff-file'));
        expect(get('.aff-include')).to.be.null;
        expect(get('.aff-paste').closest('[hidden]')).to.be.null;
        await chooseFile(dom, source);
        await chooseBackup(dom, defaultSettings(), '.aff-another-file');
        expect(get('.aff-review h3').textContent).to.include('2.0 backup');
        get('.aff-discard').click();
        dom.selectTab('preferences');
        expect(get(minimum).value).to.equal('17');
        expect(manager.values.size).to.equal(0);
    });

    it('restores the original Undo action when an edited import is discarded', async () => {
        dom = createEditorDom();
        const { get, open, selectTab, check, manager } = dom;

        open('defaults');
        check('Images');
        get('.aff-reset').click();
        selectTab('transfer');
        await chooseBackup(dom);
        expect(get('.aff-undo-bar').hidden).to.be.true;
        selectTab('preferences');
        get('.aff-reset').click();
        expect(get('.aff-undo-bar').textContent).to.include('Reset all preferences');
        selectTab('transfer');
        get('.aff-discard').click();
        expect(get('.aff-undo-bar').textContent).to.include('Reset filters');
        get('.aff-undo-draft').click();
        expect(get('#aff-tab-defaults').getAttribute('aria-selected')).to.equal('true');
        expect(get('.aff-summary').textContent).to.include('Images');
        get('.aff-reset').click();
        check('No likes');
        expect(get('.aff-undo-bar').hidden).to.be.true;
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
        open('transfer');
        await chooseFile(dom, 'const config = { remove: privateExpression() };');
        expect(get('.aff-body .aff-error').textContent).to.include('Line 1').and.not.to.include('privateExpression');
        expect(get('.aff-actions .aff-primary').disabled).to.be.true;
        expect(get('.aff-reviewing').hidden).to.be.true;
        const retry = Promise.withResolvers();

        await chooseFile(dom, retry.promise);
        expect(get('.aff-body .aff-error').textContent).to.include('Line 1');
        retry.resolve(JSON.stringify(input));
        await dom.flush();
        expect(get('.aff-body .aff-error').textContent).to.be.empty;
        expect(get('.aff-source').textContent).to.include('GIFs');
        expect(get('.aff-actions .aff-primary').disabled).to.be.true;
        get('.aff-include').click();
        const review = get('.aff-review').textContent;

        for (const text of ['Images included GIFs', 'GIFs AND No likes', 'Saved · 2', '"猫" AND "abc"', 'Match case', 'Original 1.x settings']) {
            expect(review).to.include(text);
        }

        expect(get('.aff-count').textContent).to.include('2 of 3');
        expect(get('.aff-reviewing').hidden).to.be.false;
        expect(get('.aff-reviewing button').hidden).to.be.true;
        dom.byText('.aff-review button', 'Edit defaults').click();
        expect(dom.document.activeElement).to.equal(get('#aff-tab-defaults'));
        check('Text only');
        expect(get('.aff-reviewing').textContent).to.include('Editing import');
        expect(get('.aff-actions .aff-primary').textContent).to.equal('Apply to all feeds & search');
        const back = get('.aff-reviewing button');

        expect(back.textContent).to.equal('Back to review');
        expect(back.hidden).to.be.false;
        back.click();
        expect(dom.document.activeElement).to.equal(get('.aff-review h3'));
        expect(get('.aff-review').textContent).to.include('Text only');
        expect(get('.aff-count').textContent).to.include('1 of 3');
        get('.aff-cancel').click();
        expect(manager.values).to.deep.equal(before);
        expect(visibleCards()).to.have.length(3);
    });

    it('keeps recovery from replacing an import review while editing its draft', async () => {
        const manager = damagedManager();

        dom = createEditorDom({ manager });
        const { open, get, change } = dom;

        open();
        expect(get('.aff-notice .aff-restore').hidden).to.be.false;
        dom.selectTab('transfer');
        await chooseBackup(dom);
        dom.selectTab('preferences');
        change('input[type="number"]', '17');
        expect(get('.aff-notice .aff-restore').hidden).to.be.true;
        dom.selectTab('transfer');
        expect(get('.aff-review').textContent).to.include('17');
        get('.aff-discard').click();
        dom.selectTab('filters');
        expect(get('.aff-notice .aff-restore').hidden).to.be.false;
        expect(manager.storage.read().status).to.equal('damaged');
    });

    it('restores the unresolved recovery notice and earlier draft after discarding a review', () => {
        const manager = damagedManager();

        dom = createEditorDom({ manager, after: '' });
        const { open, get, check, document } = dom;
        const before = new Map(manager.values);

        open('defaults');
        check('Images');
        get('.aff-notice .aff-restore').click();
        expect(document.activeElement).to.equal(get('.aff-review h3'));
        dom.byText('.aff-review button', 'Edit preferences').click();
        expect(document.activeElement).to.equal(get('#aff-tab-preferences'));
        expect(get('.aff-reviewing').hidden).to.be.false;
        expect(get('.aff-reviewing').textContent).to.include('Reviewing previous settings');
        expect(get('.aff-actions .aff-primary').textContent).to.equal('Apply to all feeds');
        get('.aff-reviewing button').click();
        get('.aff-discard').click();
        expect(get('.aff-reviewing').hidden).to.be.true;
        dom.selectTab('defaults');
        expect(get('.aff-notice').hidden).to.be.false;
        expect(get('.aff-notice').textContent).to.include('damaged');
        expect(get('.aff-notice .aff-restore').hidden).to.be.false;
        expect(get('.aff-summary').textContent).to.include('Images');
        get('.aff-dismiss').click();
        dom.selectTab('transfer');
        get('.aff-restore').click();
        get('.aff-discard').click();
        dom.selectTab('filters');
        expect(get('.aff-notice')).to.be.null;
        expect(manager.values).to.deep.equal(before);
    });

    it('links incomplete review edits to the exact field and compares only a complete draft', async () => {
        dom = createEditorDom();
        const { get, document, change, manager } = dom;
        const minimum = 'input[type="number"]';
        const second = '[aria-label="Group 1, condition 2"]';

        get('.aff-import').click();
        await chooseBackup(dom);
        dom.selectTab('preferences');
        change(minimum, '');
        dom.selectTab('transfer');
        expect(get('.aff-compare')).to.be.null;
        expect(get('.aff-review').textContent).to.include('Incomplete').and.to.include('minimum');
        get('.aff-fix-field').click();
        expect(document.activeElement).to.equal(get(minimum));
        expect(get(minimum).value).to.equal('');
        change(minimum, '17');
        dom.selectTab('defaults');
        dom.byText('button', '+ Add group').click();
        change('[aria-label="Group 1, condition 1"]', 'images');
        dom.selectTab('filters');
        dom.selectTab('transfer');
        expect(get('.aff-compare')).to.be.null;
        expect(get('.aff-review').textContent).to.include('Incomplete').and.to.include('condition');
        get('.aff-fix-field').click();
        expect(get('#aff-tab-defaults').getAttribute('aria-selected')).to.equal('true');
        expect(document.activeElement).to.equal(get(second));
        change(second, 'unliked');
        dom.selectTab('transfer');
        expect(get('.aff-compare').textContent).to.include('17').and.to.include('Images AND No likes');
        expect(get('.aff-fix-field')).to.be.null;
        expect(manager.values.size).to.equal(0);
    });

    it('focuses a new import once and keeps arrow navigation on the tabs when revisiting it', async () => {
        dom = createEditorDom();
        const { get, window, document } = dom;

        get('.aff-import').click();
        await chooseBackup(dom);
        expect(document.activeElement).to.equal(get('.aff-review h3'));
        get('#aff-tab-preferences').focus();
        dom.selectTab('preferences');

        const keys = [
            ['ArrowRight', 'transfer'],
            ['ArrowLeft', 'preferences'],
            ['ArrowLeft', 'defaults'],
            ['ArrowLeft', 'filters'],
            ['End', 'transfer'],
            ['ArrowRight', 'filters'],
            ['ArrowRight', 'defaults'],
        ];

        for (const [key, page] of keys) {
            document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
            expect(document.activeElement).to.equal(get('#aff-tab-' + page));
            expect(document.activeElement.getAttribute('aria-selected')).to.equal('true');
        }
    });

    it('commits only a verified import, retries a failed save and offers Undo on replacement', async () => {
        const initial = defaultSettings();
        const manager = createManager(initial);
        const source = '// @version 1.8.5\n// private comment\nconst config = ' + JSON.stringify(settings({ remove: { uncommented: true } })) + ';';

        manager.faults.ignoreWrites = true;
        dom = createEditorDom({ manager, cards: activities.uncommented + activities.text });
        const { open, get, visibleCards, apply } = dom;

        open('transfer');
        await chooseFile(dom, source, 'filters.user.js');
        await apply();
        expect(get('footer .aff-error').textContent).to.include('verify');
        expect(manager.storage.read().settings).to.deep.equal(initial);
        expect(visibleCards()).to.have.length(2);
        expect(get('.aff-undo')).to.be.null;
        expect(get('.aff-review').textContent).to.include('No comments');
        manager.faults.ignoreWrites = false;
        await apply();
        expect(visibleCards()).to.have.length(1);
        expect(JSON.stringify([...manager.values])).not.to.include('private comment');
        expect(manager.storage.read().previous).to.deep.equal(initial);
        get('.aff-undo').click();
        expect(manager.storage.read().settings).to.deep.equal(initial);
        expect(visibleCards()).to.have.length(2);
        expect(get('.aff-banner')).to.be.null;
    });

    it('retires the import Undo action when the app is disposed without Web Locks', async () => {
        const initial = defaultSettings();
        const imported = { ...initial, targetLoadCount: 6 };

        dom = createEditorDom({ initial, after: '' });
        dom.open('transfer');
        await chooseBackup(dom, imported);
        await dom.apply();
        const undo = dom.get('.aff-undo');

        dom.stop();
        undo.click();
        await dom.flush();
        expect(dom.manager.storage.read().settings).to.deep.equal(imported);
    });

    it('keeps import Undo available when another tab is saving', async () => {
        const initial = defaultSettings();
        const imported = { ...initial, targetLoadCount: 6 };

        dom = createEditorDom({ initial, after: '' });
        const { get, open, apply, manager, window, flush } = dom;

        open('transfer');
        await chooseBackup(dom, imported);
        await apply();
        const before = new Map(manager.values);

        window.navigator.locks = { request: async (name, options, action) => action(null) };
        get('.aff-undo').click();
        await flush();
        expect(manager.values).to.deep.equal(before);
        expect(get('.aff-banner').textContent).to.include('Another tab');
        window.navigator.locks.request = async (name, options, action) => action({ name });
        get('.aff-undo').click();
        await flush();
        expect(manager.storage.read().settings).to.deep.equal(initial);
        expect(get('.aff-banner')).to.be.null;
    });

    async function importOverBlankKeywords() {
        const manager = createManager();
        const before = defaultSettings();

        before.shared.groups = [['uncommented'], ['containsStrings']];
        before.shared.keywords = [['   ']];
        manager.values.set('activityFeedFilter.settings', JSON.stringify(before));
        dom = createEditorDom({ manager, cards: activities.uncommented, after: '' });
        dom.open('transfer');
        await chooseBackup(dom);
        await dom.apply();
        expect(manager.storage.read().previous).to.deep.equal(before);
        expect(dom.get('.aff-undo')).to.be.null;
    }

    it('offers repair before restoring previous blank keywords after an import', async () => {
        await importOverBlankKeywords();
        const { get, apply, manager, document, visibleCards } = dom;
        const imported = new Map(manager.values);

        get('.aff-review-previous').click();
        expect(document.activeElement).to.equal(get('.aff-review h3'));
        expect(get('.aff-review .aff-warning').textContent).to.include('blank');
        get('.aff-remove-blank-keywords').click();
        expect(manager.values).to.deep.equal(imported);
        expect(visibleCards()).to.have.length(1);
        await apply();
        expect(visibleCards()).to.be.empty;
        expect(manager.storage.read().settings.shared).to.deep.include({ groups: [['uncommented']], keywords: [] });
        expect(manager.storage.read().previous).to.deep.equal(defaultSettings());
        expect(get('.aff-banner')).to.be.null;
    });

    it('does not open the wrong recovery copy after a later save in another tab', async () => {
        await importOverBlankKeywords();
        const { get, manager } = dom;

        manager.storage.save({ ...defaultSettings(), targetLoadCount: 7 });
        const latest = new Map(manager.values);

        get('.aff-review-previous').click();
        expect(get('.aff-banner').textContent).to.include('changed since import');
        expect(get('dialog')).to.be.null;
        expect(manager.values).to.deep.equal(latest);
    });

    it('retains the import review if another tab saves before Apply', async () => {
        dom = createEditorDom({ initial: defaultSettings() });
        const { open, get, apply, manager } = dom;
        const backup = { ...defaultSettings(), targetLoadCount: 6 };

        open('transfer');
        await chooseBackup(dom, backup);
        manager.storage.save({ ...defaultSettings(), targetLoadCount: 7 });
        const before = new Map(manager.values);

        await apply();
        expect(manager.values).to.deep.equal(before);
        expect(get('.aff-review').textContent).to.include('6');
        expect(get('.aff-reload')).not.to.be.null;
        expect(get('.aff-undo')).to.be.null;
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

        open('transfer');
        await chooseFile(dom, '{"schemaVersion":999}', 'future.json');
        await apply();
        expect(manager.storage.read().settings).to.deep.equal(initial);
        expect(get('.aff-body .aff-error').textContent).to.include('newer script').and.not.to.include('1.8');
        await chooseBackup(dom, backup);
        expect(get('.aff-compare').textContent).to.include('Inactive custom rules').and.to.include('Only show matching');
        expect(visibleCards()).to.have.length(2);
        await apply();
        expect(manager.storage.read().settings).to.deep.equal(backup);
        expect(visibleCards()).to.have.length(1);
        manager.storage.save(defaultSettings());
        get('.aff-pause').click();
        get('.aff-pause').click();
        expect(visibleCards()).to.have.length(2);
        get('.aff-undo').click();
        expect(get('.aff-banner').textContent).to.include('changed since import');
        expect(manager.storage.read().settings).to.deep.equal(defaultSettings());
        dom.byText('.aff-banner button', 'Dismiss').click();
        expect(dom.document.activeElement).to.equal(get('.aff-open'));
        expect(get('.aff-announcement').textContent).to.include('Import & export');
    });

    it('preserves imported line endings through edits and exports only saved phrases', async () => {
        const backup = defaultSettings();

        backup.shared.groups = [['containsStrings']];
        backup.shared.keywords = [['Text\npost'], ['Star\r\nmoon', ' 月 ']];
        dom = createEditorDom({ cards: activities.text + activities.message, after: '' });
        const { get, change, apply, manager } = dom;

        get('.aff-import').click();
        expect(get('.aff-export')).to.be.null;
        await chooseBackup(dom, backup);
        const count = get('.aff-count').textContent;

        expect(count).to.include('1 of 2');
        dom.selectTab('defaults');

        for (const [index, phrase] of ['Text\npost', 'Star\nmoon'].entries()) {
            const field = '[aria-label="Keyword ' + (index + 1) + ', term 1"]';

            expect(get(field).value).to.equal(phrase);
            change(field, phrase + '!');
            change(field, phrase);
        }

        dom.selectTab('transfer');
        expect(get('.aff-count').textContent).to.equal(count);
        expect(get('.aff-compare').textContent).to.include('"Text\\npost"').and.to.include('"Star\\r\\nmoon"');
        dom.selectTab('defaults');
        change('[aria-label="Keyword 2, term 1"]', 'Star\nmoon!');
        await apply();
        backup.shared.keywords[1][0] = 'Star\r\nmoon!';
        expect(manager.storage.read().settings).to.deep.equal(backup);
        dom.open('defaults');
        change('[aria-label="Keyword 1, term 1"]', 'Unsaved change');
        dom.selectTab('transfer');
        expect(await downloadBackup(dom)).to.deep.equal(backup);
    });

    it('flags a blank required term before saving or searching and preserves spaces in real phrases', async () => {
        dom = createEditorDom({ cards: activities.text });
        const { open, get, check, change, apply, document, manager, clock, clicks } = dom;
        const second = '[aria-label="Keyword 1, term 2"]';

        open('defaults');
        check('Keywords');
        change('[aria-label="Keyword 1, term 1"]', ' Text ');
        get('[aria-label="Add required term to keyword 1"]').click();
        change(second, '  \n\u3000');
        expect(get('.aff-summary').textContent).to.include('keyword');
        await apply();
        expect(document.activeElement).to.equal(get(second));
        expect(manager.values.size).to.equal(0);
        await clock.tickAsync(1000);
        expect(clicks).to.be.empty;
        change(second, 'post');
        await apply();
        expect(manager.storage.read().settings.shared.keywords).to.deep.equal([[' Text ', 'post']]);
    });

    it('warns about blank 1.x terms and changes the draft only on request', async () => {
        const legacy = settings({ remove: { containsStrings: ['  ', [' Star ', '\t']] } });

        dom = createEditorDom();
        const { get, manager, apply } = dom;

        get('.aff-import').click();
        await chooseFile(dom, JSON.stringify(legacy));
        expect(get('.aff-review .aff-warning').textContent).to.include('blank');
        dom.selectTab('defaults');
        expect(get('.aff-keyword').value).to.equal('  ');
        dom.selectTab('transfer');
        get('.aff-remove-blank-keywords').click();
        expect(get('.aff-compare').textContent).to.include('" Star "');
        expect(manager.values.size).to.equal(0);
        await apply();
        expect(manager.storage.read().settings.shared.keywords).to.deep.equal([[' Star ']]);
    });

    it('repairs imported defaults directly even when every feed is custom or disabled', async () => {
        const backup = defaultSettings();

        setFeedMode(backup, 'home', 'custom');
        setFeedMode(backup, 'social', 'disabled');
        backup.feeds.home.custom.groups = [['images']];
        backup.shared.groups = [['containsStrings']];
        backup.shared.keywords = [['  ']];
        dom = createEditorDom({ cards: activities.text, after: '' });
        const { get, document, change, apply, manager } = dom;

        get('.aff-import').click();
        await chooseBackup(dom, backup);
        get('.aff-fix-field').click();
        expect(get('#aff-tab-defaults').getAttribute('aria-selected')).to.equal('true');
        expect(document.activeElement).to.equal(get('.aff-keyword'));
        change('.aff-keyword', 'Text');
        get('.aff-reviewing button').click();
        expect(get('.aff-compare').textContent).to.include('"Text"').and.to.include('Images');
        expect(manager.values.size).to.equal(0);
        await apply();
        backup.shared.keywords = [['Text']];
        expect(manager.storage.read().settings).to.deep.equal(backup);
        expect(dom.visibleCards()).to.have.length(1);
    });

    it('can repair a backup with blank keywords on another feed without clearing other rules', async () => {
        const backup = defaultSettings();

        setFeedMode(backup, 'profile', 'custom');
        backup.feeds.profile.custom.groups = [['images', 'containsStrings'], ['text']];
        backup.feeds.profile.custom.keywords = [['\n']];
        dom = createEditorDom();
        const { get, manager, apply } = dom;

        get('.aff-import').click();
        await chooseBackup(dom, backup);
        expect(get('.aff-review .aff-warning').textContent).to.include('blank');
        dom.selectTab('filters');
        expect(get('.aff-summary').textContent).to.include('User profiles');
        get('.aff-go-field').click();
        expect(get('.aff-title').textContent).to.include('User profiles');
        expect(dom.document.activeElement).to.equal(get('.aff-keyword'));
        await apply();
        expect(manager.values.size).to.equal(0);
        expect(get('.aff-error').textContent).to.be.empty;
        dom.selectTab('transfer');
        get('.aff-remove-blank-keywords').click();
        await apply();
        const { custom } = manager.storage.read().settings.feeds.profile;

        expect(custom.groups).to.deep.equal([['text']]);
        expect(custom.keywords).to.be.empty;
    });

    it('links to review when a blank term belongs only to an inactive imported list', async () => {
        const backup = defaultSettings();

        backup.feeds.profile.custom = { ...backup.shared, keywords: [['  '], ['Star']] };
        dom = createEditorDom();
        const { get, document, apply, manager } = dom;

        get('.aff-import').click();
        await chooseBackup(dom, backup);
        dom.selectTab('preferences');
        expect(get('.aff-summary').textContent).to.include('inactive');
        expect(get('[aria-label="Home"]').disabled).to.be.false;
        get('.aff-go-field').click();
        expect(document.activeElement).to.equal(get('.aff-review .aff-remove-blank-keywords'));
        expect(manager.values.size).to.equal(0);
        document.activeElement.click();
        await apply();
        expect(manager.storage.read().settings.feeds.profile.custom.keywords).to.deep.equal([['Star']]);
    });
});
