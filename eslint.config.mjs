import stylistic from '@stylistic/eslint-plugin';

const declarations = ['const', 'let', 'var'];

export default [
    stylistic.configs.customize({
        indent: 4,
        semi: true,
        jsx: false,
    }),
    {
        files: ['scripts/**/*.js', 'tests/**/*.js'],
        languageOptions: { sourceType: 'commonjs' },
    },
    {
        rules: {
            '@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: false }],
            '@stylistic/linebreak-style': ['error', 'unix'],
            '@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }],
            '@stylistic/padding-line-between-statements': [
                'error',
                { blankLine: 'always', prev: 'import', next: '*' },
                { blankLine: 'never', prev: 'import', next: 'import' },
                { blankLine: 'always', prev: declarations, next: '*' },
                { blankLine: 'any', prev: declarations, next: declarations },
                { blankLine: 'always', prev: '*', next: 'multiline-block-like' },
                { blankLine: 'always', prev: 'block-like', next: '*' },
                { blankLine: 'always', prev: '*', next: ['return', 'throw'] },
            ],
            'curly': ['error', 'all'],
            'no-unused-vars': 'error',
            'one-var': ['error', 'never'],
        },
    },
    {
        files: ['out/activityFeedFilter.user.js'],
        // JSON.stringify emits double quotes for the embedded stylesheet.
        rules: { '@stylistic/quotes': 'off' },
    },
];
