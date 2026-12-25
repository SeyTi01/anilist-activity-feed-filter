import { expect } from 'chai';
import { defaultSettings } from '../src/settings.mjs';
import { activities, createEditorDom } from './fixtures/index.mjs';

describe('Rule guidance and examples', () => {
    let dom;

    afterEach(() => dom.dispose());

    it('warns about impossible, reordered duplicate and covered rules without changing them or blocking Apply', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['text', 'gifs'], ['images', 'unliked'], ['unliked', 'images'], ['images']];
        dom = createEditorDom({ initial });
        const { open, get, check, apply, manager } = dom;

        open();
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

        open();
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

    it('previews Keep discussions and can undo the example without losing unsaved edits', async () => {
        const initial = defaultSettings();

        initial.shared.mode = 'only';
        initial.shared.groups = [['images', 'containsStrings']];
        initial.shared.keywords = [['Star']];
        dom = createEditorDom({ initial, cards: activities.uncommented + activities.text, after: '' });
        const { open, get, check, apply, manager, visibleCards } = dom;

        open();
        check('No likes');
        get('.aff-keep-discussions').click();
        expect(get('.aff-count').textContent).to.include('1 of 2');
        expect(get('.aff-choices :checked').parentElement.textContent).to.equal('No comments');
        expect(get('.aff-phrases').hidden).to.be.false;
        expect(visibleCards()).to.be.empty;
        expect(manager.storage.read().settings).to.deep.equal(initial);
        get('.aff-keep-discussions').click();
        expect(get('.aff-undo-draft').closest('[hidden]')).to.be.null;
        get('.aff-undo-draft').click();
        expect(get('.aff-choices :checked').parentElement.textContent).to.equal('No likes');
        expect(get('.aff-mode :checked').value).to.equal('only');
        expect(get('.aff-keyword').value).to.equal('Star');
        get('.aff-keep-discussions').click();
        await apply();
        expect(manager.storage.read().settings.shared).to.deep.include({
            mode: 'hide',
            groups: [['uncommented']],
            keywords: [['Star']],
        });

        expect(visibleCards()).to.have.length(1);
    });

    it('offers to clear saved phrases only once all keyword rules are off, with draft undo', async () => {
        const initial = defaultSettings();

        initial.shared.groups = [['containsStrings'], ['text', 'containsStrings'], ['videos']];
        initial.shared.keywords = [['Moon', 'Star']];
        dom = createEditorDom({ initial });
        const { open, get, check, apply, manager } = dom;

        open();
        check('Keywords');
        expect(get('.aff-keyword').closest('section').textContent).to.include('share this list');
        expect(get('.aff-phrases').hidden).to.be.true;
        get('[aria-label="Remove group 1"]').click();
        expect(get('.aff-phrases').hidden).to.be.false;
        expect(get('.aff-phrases').textContent).to.include('settings and backups');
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
