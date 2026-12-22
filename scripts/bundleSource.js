const path = require('node:path');
const { rollup } = require('rollup');

function bundleSource(entry) {
    return rollup({
        input: path.resolve(__dirname, '../src', entry),
        plugins: [{
            name: 'inline-css',
            transform(source, id) {
                if (!id.endsWith('.css')) {
                    return null;
                }

                const css = source.replace(/[\\`$]/g, '\\$&');

                return `export default \`${css}\`;`;
            },
        }],
    });
}

module.exports = { bundleSource };
