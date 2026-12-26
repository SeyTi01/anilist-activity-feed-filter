import { expect } from 'chai';
import { createRuleFilter, defaultSettings, effectiveRules, validateSettings } from '../src/index.mjs';
import { activities, createFeedDom } from './fixtures/index.mjs';

describe('Versioned settings', () => {
    it('round-trips independent defaults and has no implicit filters', () => {
        const model = defaultSettings();
        const copy = JSON.parse(JSON.stringify(model));

        validateSettings(copy);
        expect(copy).to.deep.equal(model);
        expect(model.schemaVersion).to.equal(1);
        expect(model.targetLoadCount).to.equal(2);
        expect(model.shared).to.deep.equal({ mode: 'hide', groups: [], keywords: [], caseSensitive: false });
        expect(effectiveRules(model, 'home')).to.equal(model.shared);
        expect(effectiveRules(model, 'social')).to.equal(model.shared);
        expect(effectiveRules(model, 'guestHome')).to.be.null;
        expect(effectiveRules(model, 'profile')).to.be.null;
        model.shared.groups.push(['text']);
        expect(defaultSettings()).to.deep.equal(copy);
    });

    it('allows a standalone condition and a combination using that same condition independently', () => {
        const dom = createFeedDom({ cards: activities.images + activities.imagesUnliked + activities.videos });
        const rules = defaultSettings().shared;

        const visible = () => {
            const hide = createRuleFilter(rules);

            return Array.from(dom.feed.children, card => !hide(card));
        };

        try {
            rules.groups = [['images'], ['images', 'unliked']];
            expect(visible()).to.deep.equal([false, false, true]);
            rules.groups.shift();
            expect(visible()).to.deep.equal([true, false, true]);
            rules.mode = 'only';
            expect(visible()).to.deep.equal([false, true, false]);
            rules.groups = [];
            expect(visible()).to.deep.equal([true, true, true]);
            expect(dom.visibleCards()).to.have.length(3);
        } finally {
            dom.dispose();
        }
    });

    for (const [description, invalid, field] of [
        ['future schema', { schemaVersion: 999 }, /schema version/],
        ['missing target', { targetLoadCount: undefined }, /targetLoadCount/],
        ['fractional target', { targetLoadCount: 1.5 }, /targetLoadCount/],
        ['negative target', { targetLoadCount: -1 }, /targetLoadCount/],
        ['additional data', { source: 'discard' }, /settings.source/],
        ['missing feed', { feeds: {} }, /feeds.home/],
        ['unknown feed mode', { feeds: { ...defaultSettings().feeds, home: { mode: 'other', custom: null } } }, /home.mode/],
        ['custom without rules', { feeds: { ...defaultSettings().feeds, home: { mode: 'custom', custom: null } } }, /home.custom/],
        ['damaged inactive rules', { feeds: { ...defaultSettings().feeds, home: { mode: 'disabled', custom: {} } } }, /home.custom/],
    ]) {
        it('reports the affected field for ' + description, () => {
            expect(() => validateSettings({ ...defaultSettings(), ...invalid })).to.throw(field);
        });
    }

    for (const [invalid, field] of [
        [{ mode: 'reverse' }, /shared.mode/],
        [{ caseSensitive: 1 }, /shared.caseSensitive/],
        [{ keywords: ['flat'] }, /keywords\[0\]/],
        [{ keywords: [['']] }, /keywords\[0\]/],
        [{ keywords: [['word', ' \t\u3000\n']] }, /keywords\[0\].*whitespace/],
        [{ keywords: [[]] }, /keywords\[0\]/],
        [{ groups: [[]] }, /groups\[0\]/],
        [{ groups: [['unknown']] }, /unknown condition/],
        [{ groups: [['containsStrings']] }, /requires keywords/],
        [{ groups: [[['images']]] }, /unknown condition/],
    ]) {
        it('requires a correction for ' + JSON.stringify(invalid), () => {
            const model = defaultSettings();

            Object.assign(model.shared, invalid);
            expect(() => validateSettings(model)).to.throw(field);
        });
    }
});
