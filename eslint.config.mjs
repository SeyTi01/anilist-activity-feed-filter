import stylistic from '@stylistic/eslint-plugin';

export default [
    { ignores: ['out/**'] },
    stylistic.configs.customize({
        indent: 4,
        semi: true,
        braceStyle: '1tbs',
        jsx: false,
    }),
    {
        files: ['scripts/**/*.js', 'tests/**/*.js'],
        languageOptions: { sourceType: 'commonjs' },
    },
    {
        rules: {
            '@stylistic/linebreak-style': ['error', 'unix'],
            '@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }],
            '@stylistic/padding-line-between-statements': [
                'error',
                { blankLine: 'always', prev: 'block-like', next: '*' },
                { blankLine: 'always', prev: '*', next: 'return' },
            ],
            'no-unused-vars': 'error',
        },
    },
];
