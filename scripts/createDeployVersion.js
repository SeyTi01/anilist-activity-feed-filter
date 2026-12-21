const fs = require('node:fs');
const path = require('node:path');
const { version } = require('../package.json');

const root = path.resolve(__dirname, '..');
const filename = 'activityFeedFilter.user.js';
const source = fs.readFileSync(path.join(root, 'src', filename), 'utf8').replace(/\r\n/g, '\n');
const marker = source.indexOf('// Node test exports');
if (marker < 0 || source.match(/^\/\/ @version\s+(\S+)/m)?.[1] !== version) {
    throw new Error('Check the Node test exports marker and userscript version.');
}

const output = source.slice(0, marker) + 'initializeApp();\n';
fs.mkdirSync(path.join(root, 'out'), { recursive: true });
fs.writeFileSync(path.join(root, 'out', filename), output);
