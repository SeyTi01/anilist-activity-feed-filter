const { expect } = require('chai');
const { JSDOM } = require('jsdom');
const { createFilter } = require('../src/filter.mjs');
const { fixture, settings } = require('./fixtures');

describe('Activity filtering', () => {
    const cards = [
        'unliked', 'uncommented', 'text', 'message', 'images', 'imagesUnliked', 'imagesVideos',
        'gif', 'videos', 'videosYoutube', 'videosUncommented', 'containsString1', 'containsString2', 'containsStrings'
    ].map(name => [name, JSDOM.fragment(fixture(name)).firstElementChild]);

    // Each row names all matching fixtures. Check every other card as a negative too.
    const cases = [
        [{ unliked: true }, {}, ['unliked', 'imagesUnliked']],
        [{ uncommented: true }, {}, ['uncommented', 'videosUncommented']],
        [{ text: true }, {}, ['text', 'message']],
        [{ images: true }, {}, ['images', 'imagesUnliked', 'imagesVideos']],
        [{ gifs: true }, {}, ['gif']],
        [{ videos: true }, {}, ['videos', 'videosYoutube', 'videosUncommented', 'imagesVideos']],
        [{ images: true, videos: true }, {}, ['images', 'imagesUnliked', 'imagesVideos', 'videos', 'videosYoutube', 'videosUncommented']],
        [{ containsStrings: ['string1'] }, {}, ['containsString1', 'containsStrings']],
        [{ containsStrings: ['string1'] }, { caseSensitive: true }, []],
        [{ containsStrings: ['String1'] }, { caseSensitive: true }, ['containsString1', 'containsStrings']],
        [{ containsStrings: [['string1']] }, {}, ['containsString1', 'containsStrings']],
        [{ containsStrings: [['string1', 'string2']] }, {}, ['containsStrings']],
        [{ containsStrings: ['string1', 'string2'] }, {}, ['containsString1', 'containsString2', 'containsStrings']],
        [{ containsStrings: [['string1'], ['string2']] }, {}, ['containsString1', 'containsString2', 'containsStrings']],
        [{ containsStrings: [['string1', 'string2'], 'string2'] }, {}, ['containsString2', 'containsStrings']],
        [{ containsStrings: [['string1', 'string2'], ['string2']] }, {}, ['containsString2', 'containsStrings']],
        [{ containsStrings: [['string1', 'string2'], ['string1']] }, {}, ['containsString1', 'containsStrings']],
        [{ containsStrings: [['string2'], ['string1', 'string2']] }, {}, ['containsString2', 'containsStrings']],
        [{ images: true, containsStrings: ['String1'] }, {}, ['images', 'imagesUnliked', 'imagesVideos', 'containsString1', 'containsStrings']],
        [{}, { linkedConditions: ['images', 'unliked'] }, ['imagesUnliked']],
        [{}, { linkedConditions: [['images', 'unliked']] }, ['imagesUnliked']],
        [{ images: true }, { linkedConditions: ['images', 'unliked'] }, ['imagesUnliked']],
        [{ images: true }, { linkedConditions: [['images', 'unliked']] }, ['imagesUnliked']],
        [{}, { linkedConditions: [['videos', 'uncommented']] }, ['videosUncommented']],
        [{}, { linkedConditions: [['videos', 'images']] }, ['imagesVideos']],
        [{}, { linkedConditions: [['videos', 'images'], ['videos']] }, ['videos', 'videosYoutube', 'videosUncommented', 'imagesVideos']],
        [{}, { linkedConditions: [['videos', 'uncommented'], ['images', 'unliked']] }, ['videosUncommented', 'imagesUnliked']],
        [{}, { linkedConditions: [['images', 'unliked'], ['videos', 'uncommented']] }, ['videosUncommented', 'imagesUnliked']],
        [{}, { linkedConditions: [['videos', 'uncommented'], ['images']] }, ['videosUncommented', 'images', 'imagesUnliked', 'imagesVideos']],
        [{ images: true }, { linkedConditions: ['images', 'videos'] }, ['imagesVideos']],
        [{}, { linkedConditions: ['videos', ['images', 'unliked']] }, ['imagesUnliked', 'videos', 'videosYoutube', 'videosUncommented', 'imagesVideos']],
        [{}, { linkedConditions: [['images', 'unliked'], 'videos'] }, ['imagesUnliked', 'videos', 'videosYoutube', 'videosUncommented', 'imagesVideos']],
        [{ uncommented: true }, { linkedConditions: ['videos', ['images', 'unliked']] }, ['uncommented', 'imagesUnliked', 'videos', 'videosYoutube', 'videosUncommented', 'imagesVideos']],
        [{ containsStrings: ['string1'] }, { linkedConditions: ['images', 'containsStrings'] }, []],
        // An empty keyword check still participates when explicitly linked.
        [{}, { linkedConditions: ['images', 'containsStrings'] }, []],
        // In 1.x an empty group alongside a real one matches every card.
        [{}, { linkedConditions: [[], ['images']] }, cards.map(([name]) => name)],
    ];

    for (const [remove, options, matches] of cases) {
        for (const reverseConditions of [false, true]) {
            const rules = { remove, options: { ...options, reverseConditions } };
            it(`filters all fixtures with ${JSON.stringify(rules)}`, () => {
                const shouldHide = createFilter(settings(rules));
                for (const [name, node] of cards) {
                    const expected = matches.includes(name);
                    expect(shouldHide(node), name).to.equal(reverseConditions ? !expected : expected);
                }
            });
        }
    }

    for (const rules of [{}, { remove: { containsStrings: [[]] } }, { options: { linkedConditions: [[]] } }]) {
        it(`leaves every card visible without active rules ${JSON.stringify(rules)}`, () => {
            for (const reverseConditions of [false, true]) {
                const shouldHide = createFilter(settings({ ...rules, options: { ...rules.options, reverseConditions } }));
                for (const [name, node] of cards) expect(shouldHide(node), name).to.be.false;
            }
        });
    }

    it('rechecks overlapping groups and a standalone keyword as the same card changes', () => {
        const node = JSDOM.fragment('<div></div>').firstElementChild;
        const liked = '<div class="action likes"><span class="count">1</span></div>';
        for (const reverseConditions of [false, true]) {
            const shouldHide = createFilter(settings({
                remove: { images: true, containsStrings: ['spoiler'] },
                options: { reverseConditions, linkedConditions: [['images', 'unliked'], ['videos', 'unliked']] },
            }));
            for (const [html, match] of [
                ['ordinary post', false], ['<img>' + liked, false], ['<video></video>' + liked, false],
                ['<img>', true], ['<video></video>', true], ['<img><video></video>', true],
                ['spoiler' + liked, true], ['<img>spoiler', true]
            ]) {
                node.innerHTML = html;
                expect(shouldHide(node), html).to.equal(reverseConditions ? !match : match);
            }
        }
    });
});
