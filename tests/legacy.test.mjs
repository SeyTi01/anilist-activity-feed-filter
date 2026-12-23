import { expect } from 'chai';
import { convertLegacy, createRuleFilter, validateSettings } from '../src/index.mjs';
import { activities, createFeedDom, settings, textActivity } from './fixtures/index.mjs';

describe('1.x settings conversion', () => {
    for (const version of ['1.8.3', '1.8.4', '1.8.5', '1.8.6']) {
        it(`keeps all 15 original fields for review and converts effective rules in ${version}`, () => {
            const source = settings({
                remove: { images: true, gifs: true, text: true, containsStrings: ['日本語', ['My phrase', '∞']] },
                options: {
                    linkedConditions: [['images', 'unliked'], 'videos', ['gifs', 'containsStrings']],
                    caseSensitive: true,
                    reverseConditions: true,
                    targetLoadCount: 7,
                },
                runOn: { home: false, social: false, profile: true, guestHome: true },
            });

            const before = structuredClone(source);
            const { settings: model, original, warnings } = convertLegacy(source, version);

            expect(model.shared).to.deep.equal({
                mode: 'only',
                groups: [['images', 'unliked'], ['videos'], ['gifs', 'containsStrings'], ['text']],
                keywords: [['日本語'], ['My phrase', '∞']],
                caseSensitive: true,
            });

            expect(model.targetLoadCount).to.equal(7);
            expect(model.feeds.home.mode).to.equal('disabled');
            expect(model.feeds.social.mode).to.equal('disabled');
            expect(model.feeds.profile.mode).to.equal('default');
            expect(model.feeds.guestHome.mode).to.equal('default');
            expect(warnings).to.be.empty;
            model.shared.keywords[1].pop();
            model.shared.groups[0].pop();
            expect(source).to.deep.equal(before);
            source.remove.images = false;
            expect(original).to.deep.equal(before);
            expect(model).not.to.have.property('original');
        });
    }

    for (const reverseConditions of [false, true]) {
        describe(reverseConditions ? 'Only show matching' : 'Hide matching', () => {
            for (const version of ['1.8', '1.8.1', '1.8.2']) {
                it(`keeps the no-likes constraint on both GIF and still alternatives in ${version}`, () => {
                    const source = settings({
                        remove: { images: true },
                        options: { reverseConditions, linkedConditions: ['images', 'unliked'] },
                    });

                    delete source.remove.gifs;

                    if (version === '1.8.2') {
                        source.runOn.guestHome = true;
                    } else {
                        delete source.runOn.guestHome;
                    }

                    const { settings: model, warnings } = convertLegacy(source, version);
                    const hide = createRuleFilter(model.shared);
                    const gif = textActivity('<img src="/animated.GIF?x">', { likes: 0 });
                    const dom = createFeedDom({ cards: activities.images + activities.imagesUnliked + activities.gif + gif });

                    try {
                        expect(model.feeds.guestHome.mode).to.equal(version === '1.8.2' ? 'default' : 'disabled');
                        expect(warnings.join(' ')).to.include('GIF');
                        expect(Array.from(dom.feed.children, hide)).to.deep.equal(
                            reverseConditions ? [true, false, true, false] : [false, true, false, true],
                        );
                    } finally {
                        dom.dispose();
                    }
                });
            }

            for (const [linkedConditions, containsStrings, expected] of [
                [[[]], [], 'inactive'],
                [[[], ['images']], [], 'always'],
                [[], [[]], 'inactive'],
                [[], [[], 'term'], 'always'],
                [['containsStrings'], [[]], 'always'],
                [['containsStrings'], [], 'never'],
                [[], [''], 'always'],
            ]) {
                it(`reports ${expected} for ${JSON.stringify({ linkedConditions, containsStrings })}`, () => {
                    const source = settings({ remove: { containsStrings }, options: { linkedConditions, reverseConditions } });
                    const { settings: model, warnings } = convertLegacy(source, '1.8.5');
                    const dom = createFeedDom({ cards: activities.text + activities.images });

                    try {
                        validateSettings(model);
                        expect(warnings).not.to.be.empty;
                        const hide = createRuleFilter(model.shared);
                        const hidden = expected !== 'inactive' && (reverseConditions ? expected === 'never' : expected === 'always');

                        expect(Array.from(dom.feed.children, hide)).to.deep.equal([hidden, hidden]);
                    } finally {
                        dom.dispose();
                    }
                });
            }
        });
    }

    it('rejects unsupported, ambiguous and customized copies instead of guessing', () => {
        expect(() => convertLegacy(settings(), '1.7')).to.throw(/version/);
        expect(() => convertLegacy(settings(), null)).to.throw(/version/);
        expect(() => convertLegacy(settings(), '1.8.2')).to.throw(/remove.gifs/);
        expect(() => convertLegacy(settings({ remove: { other: false } }), '1.8.6')).to.throw(/remove.other/);
    });
});
