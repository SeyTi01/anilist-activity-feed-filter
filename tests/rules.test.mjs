import { expect } from 'chai';
import { defaultSettings } from '../src/settings.mjs';
import { activities, createEditorDom } from './fixtures/index.mjs';

describe('Rule guidance and editing', () => {
    let dom;

    afterEach(() => dom.dispose());

    it('warns about impossible, reordered duplicate and covered rules without changing them or blocking Apply', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['text', 'gifs'], ['images', 'unliked'], ['unliked', 'images'], ['images']];
        dom = createEditorDom({ initial });
        const { open, get, check, apply, manager } = dom;

        open('defaults');
        const warnings = get('.aff-rule-warnings').textContent;

        expect(warnings).to.include('Text only AND GIFs').and.to.include('cannot match');
        expect(warnings).to.include('No likes AND Images').and.to.include('duplicates');
        expect(warnings).to.include('already covers').and.to.include('Images AND No likes');
        check('No comments');
        await apply();
        expect(manager.storage.read().settings.shared.groups).to.deep.equal([...initial.shared.groups, ['uncommented']]);
    });

    it('updates advice as conditions change and allows mixed media and overlapping combinations', () => {
        const initial = defaultSettings();

        initial.shared.groups = [['images', 'gifs'], ['unliked', 'gifs']];
        dom = createEditorDom({ initial });
        const { open, get, change, check } = dom;
        const warnings = () => get('.aff-rule-warnings').textContent;

        open('defaults');
        expect(warnings()).to.equal('');
        change('[aria-label="Group 1, condition 1"]', 'text');
        expect(warnings()).to.include('cannot match');
        change('[aria-label="Group 1, condition 2"]', 'videos');
        expect(warnings()).to.include('Text only AND Videos');
        change('[aria-label="Group 1, condition 2"]', '');
        expect(warnings()).to.equal('');
        change('[aria-label="Group 1, condition 2"]', 'unliked');
        check('No likes');
        expect(get('.aff-rule-warnings').children).to.have.length(2);
        check('No likes');
        expect(warnings()).to.equal('');
    });

    it('ignores replaced group buttons and fields from a previous tab', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['text', 'unliked'], ['gifs', 'uncommented']];
        dom = createEditorDom({ initial });
        const { open, get, window, selectTab, apply, manager } = dom;

        open('preferences');
        const minimum = get('input[type="number"]');

        selectTab('defaults');
        const remove = get('[aria-label="Remove group 1"]');

        remove.click();
        remove.click();
        minimum.value = '15';
        minimum.dispatchEvent(new window.Event('input'));
        await apply();
        const { settings } = manager.storage.read();

        expect(settings.shared.groups).to.deep.equal([['gifs', 'uncommented']]);
        expect(settings.targetLoadCount).to.equal(initial.targetLoadCount);
    });

    it('previews No comments alongside an existing keyword group and keeps both rules on Apply', async () => {
        const initial = defaultSettings();

        initial.shared.mode = 'only';
        initial.shared.groups = [['text', 'containsStrings']];
        initial.shared.keywords = [['Text']];
        dom = createEditorDom({ initial, cards: activities.uncommented + activities.text + activities.images, after: '' });
        const { open, get, check, apply, manager, visibleCards, feed } = dom;

        open('defaults');
        check('Hide matching');
        expect(get('.aff-count').textContent).to.include('2 of 3');
        check('No comments');
        expect(get('.aff-count').textContent).to.include('1 of 3');
        expect(visibleCards()).to.deep.equal([feed.children[1]]);
        expect(manager.storage.read().settings).to.deep.equal(initial);
        await apply();
        expect(visibleCards()).to.deep.equal([feed.children[2]]);
        expect(manager.storage.read().settings.shared).to.deep.include({
            mode: 'hide',
            groups: [['text', 'containsStrings'], ['uncommented']],
            keywords: [['Text']],
        });
    });

    it('offers to clear saved phrases only once all keyword rules are off, with draft undo', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['containsStrings'], ['text', 'containsStrings'], ['videos']];
        initial.shared.keywords = [['Moon', 'Star']];
        dom = createEditorDom({ initial });
        const { open, get, check, apply, manager } = dom;

        open('defaults');
        check('Keywords');
        expect(get('.aff-keyword').closest('section').textContent).to.include('share this list');
        expect(get('.aff-phrases').hidden).to.be.true;
        const oldAdd = get('.aff-add-phrase');

        get('[aria-label="Remove group 1"]').click();
        oldAdd.click();
        expect(get('.aff-go-field').hidden).to.be.true;
        expect(get('.aff-phrases').hidden).to.be.false;
        const description = get('.aff-clear-phrases').getAttribute('aria-describedby');

        expect(dom.document.getElementById(description).textContent).to.include('settings and backups');
        get('.aff-clear-phrases').click();
        expect(get('.aff-phrases').hidden).to.be.true;
        expect(manager.storage.read().settings).to.deep.equal(initial);
        get('.aff-undo-draft').click();
        check('Keywords');
        expect(get('[aria-label="Keyword 1, term 2"]').value).to.equal('Star');
        check('Keywords');
        get('.aff-clear-phrases').click();
        await apply();
        expect(manager.storage.read().settings.shared).to.deep.include({ groups: [['videos']], keywords: [] });
    });
});
