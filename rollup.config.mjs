import { defineConfig } from 'rollup';
import { inlineCss } from './scripts/plugins/inlineCss.mjs';
import { trimWrapperPadding } from './scripts/plugins/trimWrapperPadding.mjs';
import { metadata } from './scripts/userscriptMetadata.mjs';

export default defineConfig({
    input: 'src/main.mjs',
    plugins: [inlineCss],
    output: {
        file: 'out/activityFeedFilter.user.js',
        format: 'iife',
        indent: '    ',
        banner: metadata + '\n',
        plugins: [trimWrapperPadding],
    },
});
