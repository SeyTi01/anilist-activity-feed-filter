import { expect } from 'chai';
import { convertLegacy, createRuleFilter } from '../src/index.mjs';
import { activities, createFeedDom, image, video, textActivity, settings } from './fixtures/index.mjs';

function createFilter(config) {
    return createRuleFilter(convertLegacy(config, '1.8.6').settings.shared);
}

describe('Activity filtering after conversion from 1.x', () => {
    let dom;
    let cards;
    const images = ['images', 'imagesUnliked', 'imagesVideos'];
    const videos = ['videos', 'videosYoutube', 'videosUncommented', 'imagesVideos'];

    before(() => {
        dom = createFeedDom({ cards: Object.values(activities).join('') });
        cards = new Map(Object.keys(activities).map((name, index) => [name, dom.feed.children[index]]));
    });

    after(() => dom.dispose());

    for (const reverseConditions of [false, true]) {
        describe(reverseConditions ? 'Keep only matches' : 'Hide matches', () => {
            function check(description, expectedMatches, remove, options = {}) {
                it(description, () => {
                    const shouldHide = createFilter(settings({ remove, options: { ...options, reverseConditions } }));

                    for (const [name, node] of cards) {
                        const matches = expectedMatches.includes(name);

                        expect(shouldHide(node), name).to.equal(reverseConditions ? !matches : matches);
                    }
                });
            }

            check('matches cards without likes', ['unliked', 'imagesUnliked'], { unliked: true });
            check('matches cards without replies', ['uncommented', 'videosUncommented'], { uncommented: true });
            check('matches text posts and messages without media', ['text', 'message'], { text: true });
            check('distinguishes still images from GIFs', images, { images: true });
            check('distinguishes GIFs from still images', ['gif'], { gifs: true });
            check('recognizes native videos and YouTube embeds', videos, { videos: true });
            check('matches either enabled media type', [...images, ...videos], { images: true, videos: true });

            describe('Keywords', () => {
                const first = ['containsString1', 'containsStrings'];
                const second = ['containsString2', 'containsStrings'];
                const either = ['containsString1', 'containsString2', 'containsStrings'];
                const both = ['string1', 'string2'];

                check('ignores case by default', first, { containsStrings: ['string1'] });
                check('rejects different case when requested', [], { containsStrings: ['string1'] }, { caseSensitive: true });
                check('accepts exact case when requested', first, { containsStrings: ['String1'] }, { caseSensitive: true });
                check('accepts a single nested keyword', first, { containsStrings: [['string1']] });
                check('requires every keyword in a nested group', ['containsStrings'], { containsStrings: [both] });
                check('accepts any keyword in a flat list', either, { containsStrings: both });
                check('accepts either singleton group', either, { containsStrings: [['string1'], ['string2']] });
                check('accepts a bare keyword after a group', second, { containsStrings: [both, 'string2'] });
                check('accepts the second term on its own', second, { containsStrings: [both, ['string2']] });
                check('accepts the first term on its own', first, { containsStrings: [both, ['string1']] });
                check('accepts a singleton before a larger group', second, { containsStrings: [['string2'], both] });
                check('combines keywords with a standalone image rule', [...images, ...first], {
                    images: true,
                    containsStrings: ['String1'],
                });
            });

            describe('Linked conditions', () => {
                const unlikedImage = ['images', 'unliked'];
                const uncommentedVideo = ['videos', 'uncommented'];
                const mixedMedia = ['videos', 'images'];
                const imageWithKeyword = ['images', 'containsStrings'];

                function linked(description, expectedMatches, linkedConditions, remove = {}) {
                    check(description, expectedMatches, remove, { linkedConditions });
                }

                linked('requires every condition in a flat list', ['imagesUnliked'], unlikedImage);
                linked('activates a nested group even with both switches off', ['imagesUnliked'], [unlikedImage]);
                linked('ignores a standalone switch used in a flat group', ['imagesUnliked'], unlikedImage, { images: true });
                linked('ignores a standalone switch used in a nested group', ['imagesUnliked'], [unlikedImage], { images: true });
                linked('requires a video without replies', ['videosUncommented'], [uncommentedVideo]);
                linked('requires both media types on one card', ['imagesVideos'], [mixedMedia]);
                linked('lets a singleton share a condition with another group', videos, [mixedMedia, ['videos']]);
                linked('accepts either group', ['videosUncommented', 'imagesUnliked'], [uncommentedVideo, unlikedImage]);
                linked('ignores group order', ['videosUncommented', 'imagesUnliked'], [unlikedImage, uncommentedVideo]);
                linked('accepts a separate image group', ['videosUncommented', ...images], [uncommentedVideo, ['images']]);
                linked('requires the other type even with images enabled', ['imagesVideos'], mixedMedia, { images: true });
                linked('treats a leading bare name as an alternative', ['imagesUnliked', ...videos], ['videos', unlikedImage]);
                linked('treats a trailing bare name as an alternative', ['imagesUnliked', ...videos], [unlikedImage, 'videos']);
                linked('also applies unrelated switches', ['uncommented', 'imagesUnliked', ...videos], ['videos', unlikedImage], { uncommented: true });
                linked('requires image and keyword on the same card', [], imageWithKeyword, { containsStrings: ['string1'] });
                linked('still requires a linked keyword when its list is empty', [], imageWithKeyword);
                linked('preserves the 1.x match-all behavior of an empty alternative', Object.keys(activities), [[], ['images']]);
            });
        });
    }

    for (const [description, rules] of [
        ['all switches off', {}],
        ['only an empty keyword group', { remove: { containsStrings: [[]] } }],
        ['only an empty linked group', { options: { linkedConditions: [[]] } }],
    ]) {
        it(`leaves every card visible in both modes with ${description}`, () => {
            for (const reverseConditions of [false, true]) {
                const shouldHide = createFilter(settings({ ...rules, options: { ...rules.options, reverseConditions } }));

                for (const [name, node] of cards) {
                    expect(shouldHide(node), name).to.be.false;
                }
            }
        });
    }

    it('rechecks overlapping groups and a standalone keyword as the same card changes', () => {
        const node = cards.get('text').cloneNode(false);
        const template = dom.document.createElement('template');

        for (const reverseConditions of [false, true]) {
            const shouldHide = createFilter(settings({
                remove: { images: true, containsStrings: ['spoiler'] },
                options: { reverseConditions, linkedConditions: [['images', 'unliked'], ['videos', 'unliked']] },
            }));

            for (const [markdown, likes, match] of [
                ['ordinary post', 0, false],
                [image, 1, false],
                [video, 1, false],
                [image, 0, true],
                [video, 0, true],
                [image + video, 0, true],
                ['spoiler', 1, true],
                [image + 'spoiler', 0, true],
            ]) {
                template.innerHTML = textActivity(markdown, { likes });
                node.replaceChildren(...template.content.firstElementChild.childNodes);
                expect(shouldHide(node), `${markdown} with ${likes} likes`).to.equal(reverseConditions ? !match : match);
            }
        }
    });
});
