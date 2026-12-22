const fs = require('node:fs');
const path = require('node:path');
const { config } = require('../src/config.mjs');

function fixture(kind) {
    return fs.readFileSync(path.join(__dirname, 'data', 'activity-' + kind + '.html'), 'utf8');
}

function settings({ remove, options, runOn } = {}) {
    const defaults = structuredClone(config);
    return {
        remove: { ...defaults.remove, ...remove },
        options: { ...defaults.options, ...options },
        runOn: { ...defaults.runOn, ...runOn },
    };
}

module.exports = { fixture, settings };
