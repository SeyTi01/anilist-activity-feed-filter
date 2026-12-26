import { expect } from 'chai';
import { parseBackup, parseLegacy } from '../src/parseLegacy.mjs';
import { defaultSettings, setFeedMode } from '../src/settings.mjs';

describe('Reading a local 1.x script', () => {
    it('keeps comments, punctuation and declaration-like text inside quoted terms intact', () => {
        const source = String.raw`/* // @version 1.8 */
            { 'remove': {
                containsStrings: [
                    ["// const config = {}; }", '/*...*/ [a,b] : ;',],
                    'don\'t', "a \"quote\"", "a\\b", // trailing comment
                    '\x41\u00DF\u{1F308}', '読書\n\t♪',
                ],
            }, }`;

        expect(parseLegacy(source)).to.deep.equal({
            version: null,
            config: {
                remove: {
                    containsStrings: [
                        ['// const config = {}; }', '/*...*/ [a,b] : ;'],
                        "don't",
                        'a "quote"',
                        'a\\b',
                        'Aß🌈',
                        '読書\n\t♪',
                    ],
                },
            },
        });
    });

    it('accepts a declaration with comments between tokens and no metadata', () => {
        const source = 'const /* local copy */ config = { options: { targetLoadCount: 7, caseSensitive: false } };';

        expect(parseLegacy(source)).to.deep.equal({
            version: null,
            config: { options: { targetLoadCount: 7, caseSensitive: false } },
        });
    });

    it('reads the original declaration and discards the rest of the script without running it', () => {
        const source = `// ==UserScript==
            // @version 1.8
            // ==/UserScript==
            const config = { remove: { uncommented: true } };
            // const config = {};
            class MainApp {
                constructor(config) { this.config = config; }
            }
            throw new Error('const config = {}');`;

        expect(parseLegacy('\uFEFF' + source.split('\n').join('\r\n'))).to.deep.equal({
            version: '1.8',
            config: { remove: { uncommented: true } },
        });
    });

    it('recognizes the wrapped 1.8.6 script', () => {
        const source = `// ==UserScript==
            // @version 1.8.6
            // ==/UserScript==
            (function () {
                'use strict';
                const config = { options: { linkedConditions: [['images', 'unliked'], 'text'] } };
                function validateConfig(config) {
                    const { remove, options, runOn } = config ?? {};
                }
                function watchFeed(window, config) {
                    const shouldHide = createFilter(config);
                    routeEnabled = isAllowed(path, config.runOn);
                    loader = new FeedLoader(feed, config.options.targetLoadCount, ui, isCurrent);
                }
                initializeApp(window, config);
            })();`;

        expect(parseLegacy(source)).to.deep.equal({
            version: '1.8.6',
            config: { options: { linkedConditions: [['images', 'unliked'], 'text'] } },
        });
    });

    for (const [description, source] of [
        ['duplicate declarations', '// @version 1.8.5\nconst config = {}; let /* ... */ config = {};'],
        ['overrides after the literal', '// @version 1.8.5\nconst config = {}; config["remove"].images = true;'],
        ['mutating a keyword list', '// @version 1.8.5\nconst config = {}; config.remove.containsStrings.push("x");'],
        ['a logical assignment', '// @version 1.8.5\nconst config = {}; config.remove.images ||= true;'],
        ['an indirect merge', '// @version 1.8.5\nconst config = {}; Object.assign(/* merge */ config, other);'],
        ['a modified nested section', '// @version 1.8.5\nconst config = {}; Object.defineProperty(config.remove, "text", {});'],
        ['an alias', '// @version 1.8.5\nconst config = {}; const alias = config; alias.remove.images = true;'],
        ['a destructured alias', '// @version 1.8.5\nconst config = {}; const {remove} = config; remove.images = true;'],
        ['an unrecognized second argument', '// @version 1.8.5\nconst config = {}; adjustFilters(location, config);'],
        ['a second binding via destructuring', '// @version 1.8.5\nconst config = {}; { const { config, other } = backup; }'],
        ['an escaped identifier', '// @version 1.8.5\nconst config = {}; con\\u0066ig.options = other;'],
        ['a mutation inside interpolation', '// @version 1.8.5\nconst config = {}; `${config.remove.text = true}`;'],
        ['conflicting metadata', '// @version 1.8.2\n// @version 1.8.5\nconst config = {};'],
        ['an unrelated name', 'const other = {};'],
        ['a computed root', 'const config = loadSettings();'],
        ['an expression after the object', 'const config = {} || other;'],
        ['an expression in a field', '{ options: { targetLoadCount: 1 + 1 } }'],
        ['a getter', '{ get remove() { return {}; } }'],
        ['a computed key', '{ ["remove"]: {} }'],
        ['a spread', '{ ...other }'],
        ['template interpolation', '{ remove: { containsStrings: [`${location}`] } }'],
        ['an array hole', '{ remove: { containsStrings: [,] } }'],
        ['excessive nesting', '{ remove: { containsStrings: ' + '['.repeat(10000)],
        ['a duplicate escaped key', '{ images: true, "im\\u0061ges": false }'],
        ['an escaped prototype key', '{ remove: { "__pro\\x74o__": {} } }'],
        ['a constructor key', '{ "constructor": {} }'],
        ['a prototype key', '{ prototype: {} }'],
        ['an incomplete string', '{ text: "hello }'],
        ['a malformed Unicode escape', '{ text: "\\u{110000}" }'],
        ['a malformed hex escape', '{ text: "\\xQA" }'],
        ['an unclosed comment', '{ /* missing end'],
        ['an incomplete object', 'const config = { remove: { images: true }'],
    ]) {
        it(`rejects ${description} with a line and guidance`, () => {
            expect(() => parseLegacy(source)).to.throw(/^Line \d+\. .+/);
        });
    }

    it('reports the faulty line without exposing a pasted expression', () => {
        const source = 'const config = {\r\n  remove: {\r\n    images: privateFunction(),\r\n  },\r\n};';

        expect(() => parseLegacy(source)).to.throw(/^Line 3\. Use only literal values\./)
            .and.to.have.property('message').that.does.not.include('privateFunction');
    });
});

describe('Reading a 2.0 JSON backup', () => {
    it('accepts nested custom keyword groups, inactive choices and null custom settings', () => {
        const settings = defaultSettings();

        setFeedMode(settings, 'social', 'custom');
        settings.feeds.social.custom.groups = [['images', 'containsStrings'], ['text']];
        settings.feeds.social.custom.keywords = [['読書', 'Café'], ['😊\n"quoted"']];
        setFeedMode(settings, 'social', 'disabled');

        expect(parseBackup(JSON.stringify(settings, null, 2))).to.deep.equal(settings);
    });

    for (const [description, source, message] of [
        ['JavaScript comments', '{/* local */ "schemaVersion": 1}', /Invalid settings JSON/],
        ['a trailing comma', '{"schemaVersion": 1,}', /Invalid settings JSON/],
        ['unquoted keys', '{schemaVersion: 1}', /Invalid settings JSON/],
        ['single quotes', "{'schemaVersion': 1}", /Invalid settings JSON/],
        ['a null root', 'null', /JSON settings object/],
        ['an array root', '[]', /JSON settings object/],
        ['a duplicate escaped version', '{"schemaVersion": 1, "schema\\u0056ersion": 2}', /duplicate or unsafe/],
        ['a duplicate nested key', '{"feeds": {"home": {"mode": "default", "mode": "disabled"}}}', /duplicate or unsafe/],
        ['an escaped unsafe key', '{"shared": {"__pro\\u0074o__": {}}}', /duplicate or unsafe/],
        ['a non-finite number', '{"targetLoadCount": 1e9999}', /finite number/],
        ['extra nesting', '{"feeds": {"home": {"custom": {"keywords": [[["extra"]]]}}}}', /extra nesting/],
    ]) {
        it(`rejects ${description}`, () => {
            expect(() => parseBackup(source)).to.throw(message);
        });
    }
});

for (const [parse, source] of [
    [parseLegacy, 'const config = { text: "private example" };'],
    [parseBackup, '{"keywords": [["private example"]]}'],
]) {
    it(`${parse.name} keeps input out of errors and RegExp.input`, () => {
        parse(source);
        expect(RegExp.input).not.to.include('private example');

        try {
            parse(source + ' other();');
        } catch (error) {
            expect(RegExp.input).not.to.include('private example');
            expect(error.message).not.to.include('private example');

            return;
        }

        expect.fail('Expected a rejected import.');
    });
}
