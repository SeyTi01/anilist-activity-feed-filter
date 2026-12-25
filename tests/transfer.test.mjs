import { expect } from 'chai';
import { defaultSettings, exportPreferences, readPreferences, setFeedMode } from '../src/index.mjs';
import { settings } from './fixtures/index.mjs';

describe('Importing and backing up preferences', () => {
    it('reviews old images inside a linked rule and defaults a missing guest switch to off', () => {
        const input = settings({ options: { linkedConditions: ['images', 'unliked'] } });

        delete input.remove.gifs;
        delete input.runOn.guestHome;
        const source = 'const config = ' + JSON.stringify(input) + ';';
        const { withGifs, separate } = readPreferences(source);

        expect(withGifs.original).to.deep.equal(input);
        expect(separate.original).to.deep.equal(input);
        expect(separate.settings.shared.groups).to.deep.equal([['images', 'unliked']]);
        expect(withGifs.settings.shared.groups).to.deep.equal([['images', 'unliked'], ['gifs', 'unliked']]);
        expect(withGifs.settings.feeds.guestHome.mode).to.equal('disabled');
        expect(withGifs.warnings[0]).to.include('GIFs');
        expect(readPreferences('// @version 1.8.2\n' + source).settings).to.deep.equal(withGifs.settings);
    });

    it('keeps the original switches and independent drafts when an unversioned copy has a GIF switch', () => {
        const input = settings({ remove: { images: true, containsStrings: ['word'] } });
        const { withGifs, separate } = readPreferences(JSON.stringify(input));

        withGifs.settings.shared.keywords[0].push('another');
        expect(separate.settings.shared.keywords).to.deep.equal([['word']]);
        expect(withGifs.original).to.deep.equal(input);
        expect(separate.original).to.deep.equal(input);
        expect(withGifs.settings.shared.groups).to.deep.equal([['images'], ['gifs'], ['containsStrings']]);
        expect(separate.settings.shared.groups).to.deep.equal([['images'], ['containsStrings']]);
    });

    it('skips the GIF question when an unversioned linked rule already tests GIFs', () => {
        const input = settings({ remove: { images: true }, options: { linkedConditions: ['gifs', 'unliked'] } });

        expect(readPreferences(JSON.stringify(input)).settings.shared.groups).to.deep.equal([['gifs', 'unliked'], ['images']]);
    });

    it('accepts a bare 1.x object with comments, unquoted keys and trailing commas unless JSON is required', () => {
        const input = settings();
        const source = `{
            remove: ${JSON.stringify(input.remove)},
            options: ${JSON.stringify(input.options)},
            runOn: ${JSON.stringify(input.runOn)}, // feeds
        }`;

        expect(readPreferences(source).original).to.deep.equal(input);
        expect(() => readPreferences(source, true)).to.throw(/Invalid settings JSON/);
    });

    it('keeps literal keywords and comments distinct from a backup version', () => {
        const input = settings({ remove: { containsStrings: ['schemaVersion', '動画'] } });
        const source = JSON.stringify(input);

        expect(readPreferences(source).settings.shared.keywords).to.deep.equal([['schemaVersion'], ['動画']]);
        expect(readPreferences('/* "schemaVersion" */ ' + source + ';').original).to.deep.equal(input);
    });

    it('round-trips grouped Unicode keywords, custom rules and inactive choices without original source', () => {
        const input = settings({
            remove: { images: true, containsStrings: [['Björk', '青い空 🌻'], 'a\n"quote"'] },
            options: { reverseConditions: true, caseSensitive: true, targetLoadCount: 6 },
        });

        const source = '// @version 1.8.5\n// private comment\nconst config = ' + JSON.stringify(input) + ';';
        const { settings: model } = readPreferences(source);

        setFeedMode(model, 'profile', 'custom');
        setFeedMode(model, 'profile', 'disabled');
        setFeedMode(model, 'social', 'custom');
        model.feeds.social.custom.groups = [['uncommented']];
        model.shared.keywords = [['another rule']];
        const text = exportPreferences(model);

        expect(text).not.to.include('private comment');
        expect(JSON.parse(text)).to.deep.equal(model);
        expect(readPreferences(text).settings).to.deep.equal(model);
        expect(readPreferences(text, true).settings).to.deep.equal(model);
    });

    it('rejects invalid inactive rules, future schemas and invalid JSON without reflecting the source', () => {
        const model = defaultSettings();

        model.feeds.profile.custom = { ...model.shared, groups: [['absent']] };
        expect(() => exportPreferences(model)).to.throw(/feeds.profile.custom.groups/);
        expect(() => readPreferences(JSON.stringify(model))).to.throw(/feeds.profile.custom.groups/);
        expect(() => readPreferences('{"schemaVersion": 99,"changed":true}')).to.throw(/newer/);
        expect(() => readPreferences('{"hide": "sensitive" + other}', true)).to.throw(/JSON/).and.to.have.property('message').that.does.not.include('sensitive');
    });

    it('rejects empty, unsupported and customized copies before suggesting any conversion', () => {
        expect(() => readPreferences('  ')).to.throw(/empty/);
        expect(() => readPreferences('// @version 1.7\nconst config = {};')).to.throw(/Unsupported script version/);
        const invalid = settings({ remove: { images: true }, options: { caseSensitive: 0 } });

        expect(() => readPreferences(JSON.stringify(invalid))).to.throw(/options.caseSensitive/);
        expect(() => readPreferences('{ "private text + 1": true }')).to.throw(/config/).and.to.have.property('message').that.does.not.include('private text');
    });
});
