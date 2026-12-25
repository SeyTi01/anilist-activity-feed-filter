const escapes = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', 0: '\0' };

export function parseLegacy(source) {
    return parseSource(source, false);
}

export function parseBackup(source) {
    return parseSource(source, true);
}

function parseSource(source, backup) {
    try {
        if (typeof source !== 'string') {
            throw new Error('Choose a local text file or paste your settings.');
        }

        if (backup) {
            // JSON.parse checks syntax but silently collapses duplicate keys.
            try {
                JSON.parse(source);
            } catch {
                throw new Error('Invalid settings JSON. Choose the original backup exported by Filters.');
            }
        }

        return readConfig(source, backup);
    } finally {
        // Clear RegExp.input even after a parse error. Rollup drops an unused
        // test on a regex literal unless we call it explicitly.
        RegExp.prototype.test.call(/^$/, '');
    }
}

// 1.x put the literal first, either directly after the header or in Rollup's wrapper.
// Only consume the data grammar here. The converter checks fields and version semantics.
function readConfig(source, backup) {
    let position = 0;
    let version = null;
    let userscript = false;
    const maxDepth = backup ? 6 : 4;

    function fail(message) {
        const breaks = source.slice(0, position).match(/\r\n|[\n\r\u2028\u2029]/g);

        throw new Error(`Line ${1 + (breaks?.length ?? 0)}. ${message}`);
    }

    function take(pattern) {
        pattern.lastIndex = position;

        const token = pattern.exec(source)?.[0] ?? '';

        position += token.length;

        return token;
    }

    function skip(header = false) {
        while (position < source.length) {
            take(/\s+/y);

            if (source.startsWith('/*', position)) {
                const end = source.indexOf('*/', position + 2);

                if (end < 0) {
                    fail('Close the block comment with */.');
                }

                position = end + 2;
                continue;
            }

            const comment = take(/\/\/.*/y);

            if (!comment) {
                return;
            }

            if (header && /^\/\/\s*==UserScript==\s*$/.test(comment)) {
                userscript = true;
            }

            if (header && /^\/\/\s*@version\b/.test(comment)) {
                const value = comment.match(/^\/\/\s*@version\s+(\d+(?:\.\d+)*)\s*$/)?.[1];

                if (!value || version !== null) {
                    fail('Use a single numeric @version from your original script.');
                }

                version = value;
            }
        }
    }

    function accept(character) {
        skip();

        if (source[position] !== character) {
            return false;
        }

        position++;

        return true;
    }

    function readEscape() {
        if (take(/\r\n|[\n\r\u2028\u2029]/y)) {
            return '';
        }

        const escaped = source[position++];

        if (escaped === 'x' || escaped === 'u') {
            const hex = escaped === 'x' ? take(/[\da-f]{2}/iy) : take(/\{[\da-f]+\}|[\da-f]{4}/iy);
            const point = parseInt(hex.replace(/[{}]/g, ''), 16);

            if (!hex || point > 0x10ffff) {
                fail('Use a valid escape such as \\x41, \\u0041 or \\u{1F600}.');
            }

            return String.fromCodePoint(point);
        }

        if (/[1-9]/.test(escaped) || (escaped === '0' && /\d/.test(source[position]))) {
            fail('Replace the numeric escape with a Unicode escape.');
        }

        return escapes[escaped] ?? escaped;
    }

    function readString() {
        const quote = source[position++];
        let value = '';

        while (position < source.length) {
            const char = source[position++];

            if (char === quote) {
                return value;
            }

            if (quote !== '`' && /[\r\n]/.test(char)) {
                fail('Close the quoted string before the line break.');
            }

            value += char === '\\' ? readEscape() : char;
        }

        fail('Close the quoted string.');
    }

    function quoted() {
        return source[position] === '"' || source[position] === "'";
    }

    function readKey(object) {
        const key = quoted() ? readString() : take(/[a-z_$][\w$]*/iy);

        if (!key || !accept(':')) {
            fail('Use a plain field name followed by a colon. Remove computed keys, methods and spreads.');
        }

        if (['__proto__', 'prototype', 'constructor'].includes(key) || Object.hasOwn(object, key)) {
            fail('Remove the duplicate or unsafe field.');
        }

        return key;
    }

    function readValue(depth) {
        skip();

        if (backup && take(/null\b/y)) {
            return null;
        }

        if (quoted()) {
            return readString();
        }

        const literal = take(/true\b|false\b|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y);

        if (literal) {
            const value = JSON.parse(literal);

            if (typeof value === 'number' && !Number.isFinite(value)) {
                fail('Use a finite number.');
            }

            return value;
        }

        const array = accept('[');

        if (!array && !accept('{')) {
            fail('Use only literal values. Quote text with single or double quotes and remove expressions.');
        }

        if (depth >= maxDepth) {
            fail('Remove extra nesting. Use at most two levels of keyword or condition arrays.');
        }

        const result = array ? [] : Object.create(null);
        const end = array ? ']' : '}';

        while (!accept(end)) {
            if (array) {
                result.push(readValue(depth + 1));
            } else {
                const key = readKey(result);

                result[key] = readValue(depth + 1);
            }

            if (accept(end)) {
                break;
            }

            if (!accept(',')) {
                fail(`Separate literal values with commas or close the group with ${end}.`);
            }
        }

        return result;
    }

    // Only the read sites from 1.8–1.8.6 are unambiguous. Aliases, extra
    // bindings and calls in customized copies can change the literal's meaning.
    function knownReference(recent) {
        skip();

        const next = source[position];
        const previous = recent.at(-1);
        const before = recent.at(-2);

        if (previous === '(') {
            if (next === ',') {
                return ['legacyGroups', 'convertLegacy'].includes(before);
            }

            const readers = ['constructor', 'ActivityHandler', 'ConfigValidator', 'createFilter', 'validateConfig', 'initializeApp'];

            return next === ')' && readers.includes(before);
        }

        if (previous === ',') {
            const call = recent.slice(recent.lastIndexOf('(') - 1).join('');

            if (next === ')') {
                return [
                    'constructor(activityHandler,uiHandler,',
                    'MainApp(activityHandler,uiHandler,',
                    'initializeApp(window,',
                    'watchFeed(window,',
                ].includes(call);
            }

            return (call === 'isAllowed(path,' && take(/\.runOn\s*\)/y))
                || (call === 'FeedLoader(feed,' && take(/\.options\.targetLoadCount\s*,/y));
        }

        if (previous === '.' && before === 'this') {
            return take(/=\s*config\s*;|(?:\.\w+|\[\w+\])*\s*(?:[;)]|&&(?!=)|\|\|(?!=))/y);
        }

        if (previous === '=' && before === '}') {
            const binding = recent.join('');

            return (binding === 'const{options,remove,runOn}=' && next === ';')
                || (binding === 'const{remove,options,runOn}=' && take(/\?\?\s*\{\s*\}\s*;/y));
        }

        if (previous === '{' && before === 'const') {
            return take(/,\s*oldImages\s*\}\s*=\s*normalizeLegacy\s*\(/y);
        }

        return previous === '{' && before === 'return' && next === ':';
    }

    function checkRemainder() {
        const recent = [];

        while (position < source.length) {
            skip();

            let token;

            if (quoted() || source[position] === '`') {
                const template = source[position] === '`';
                const value = readString();

                if (template && value.includes('${') && /\bconfig\b/.test(value)) {
                    fail('Customized template. Paste just the original config object.');
                }
            } else {
                token = take(/[a-z_$][\w$]*|./isy);

                if ((token === 'config' && !knownReference(recent)) || (token === '\\' && source[position] === 'u')) {
                    fail('Unsupported older or customized script. Paste just one original 1.8–1.8.6 config object.');
                }
            }

            recent.push(token ?? 'string');

            // The longest read starts nine tokens back, at the destructuring declaration.
            if (recent.length > 9) {
                recent.shift();
            }
        }
    }

    if (backup) {
        skip();

        if (source[position] !== '{') {
            fail('Use a JSON settings object exported by Filters.');
        }

        return readValue(0);
    }

    skip(true);

    const wrapped = take(/\(\s*function\s*\(\s*\)\s*\{\s*(?:'use strict'|"use strict")\s*;/y);

    skip();

    const bare = source[position] === '{';

    if (!bare) {
        take(/export\b/y);
        skip();

        const declaration = take(/(?:const|let|var)\b/y);

        skip();

        if (!declaration || !take(/config\b/y) || !accept('=')) {
            fail('Unsupported or customized script. Paste the original 1.8–1.8.6 config declaration or object.');
        }
    }

    skip();

    if (source[position] !== '{') {
        fail('Use a plain object for config, starting with {.');
    }

    const config = readValue(0);
    const terminated = accept(';');

    skip();

    if (position < source.length) {
        if (bare || !terminated || (!userscript && !wrapped && !version)) {
            fail('Paste one literal config object or declaration without extra expressions.');
        }

        checkRemainder();
    }

    return { config, version };
}
