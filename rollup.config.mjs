import { defineConfig } from 'rollup';
import { inlineCss, metadata, trimWrapperPadding } from './scripts/index.mjs';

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
