import { defineConfig } from 'rollup';
import { INDENT, inlineCss, metadata, trimWrapperPadding } from './scripts/index.mjs';

export default defineConfig({
    input: 'src/main.mjs',
    plugins: [inlineCss],
    output: {
        file: 'out/activityFeedFilter.user.js',
        format: 'iife',
        indent: INDENT,
        banner: metadata + '\n',
        plugins: [trimWrapperPadding],
    },
});
