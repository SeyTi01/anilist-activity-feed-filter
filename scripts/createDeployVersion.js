const path = require('node:path');
const { rollup } = require('rollup');
const { serializeCss } = require('./serializeCss.mjs');
const { version } = require('../package.json');

const metadata = `// ==UserScript==
// @name         Anilist: Activity-Feed Filter
// @namespace    https://github.com/SeyTi01/
// @version      ${version}
// @description  Control the content displayed in your activity feeds
// @author       SeyTi01
// @match        https://anilist.co/*
// @grant        none
// @license      MIT
// ==/UserScript==`;

async function build() {
    const bundle = await rollup({
        input: path.resolve(__dirname, '../src/main.mjs'),
        plugins: [{
            name: 'inline-css',
            transform(source, id) {
                if (!id.endsWith('.css')) {
                    return null;
                }

                const directive = '// eslint-disable-next-line @stylistic/quotes -- JSON requires double quotes.';

                return `${directive}\n${serializeCss(source)}`;
            },
        }],
    });

    try {
        await bundle.write({
            file: path.resolve(__dirname, '../out/activityFeedFilter.user.js'),
            format: 'iife',
            indent: '    ',
            banner: metadata + '\n',
            plugins: [{
                name: 'trim-wrapper-padding',
                renderChunk(code) {
                    return code.replace(/\n\n(?=\}\)\(\);\n?$)/, '\n');
                },
            }],
        });
    } finally {
        await bundle.close();
    }
}

build().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
