import { defineConfig } from 'rollup';
import { serializeCss } from './scripts/serializeCss.mjs';
import { metadata } from './scripts/userscriptMetadata.mjs';

export default defineConfig({
    input: 'src/main.mjs',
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
    output: {
        file: 'out/activityFeedFilter.user.js',
        format: 'iife',
        indent: '    ',
        banner: metadata + '\n',
        plugins: [{
            name: 'trim-wrapper-padding',
            renderChunk(code) {
                return code.replace(/\n\n(?=\}\)\(\);\n?$)/, '\n');
            },
        }],
    },
});
