import { defineConfig } from 'rollup';
import { INDENT, inlineAssets, metadata, trimWrapperPadding } from './scripts/index.mjs';

export default defineConfig({
    input: 'src/main.mjs',
    plugins: [inlineAssets],
    output: {
        file: 'out/activityFeedFilter.user.js',
        format: 'iife',
        generatedCode: { constBindings: true },
        indent: INDENT,
        banner: metadata + '\n',
        plugins: [trimWrapperPadding],
    },
});
