import stylistic from '@stylistic/eslint-plugin';
import { INDENT } from './scripts/index.mjs';

const declarations = ['const', 'let', 'var'];

export default [
    stylistic.configs.customize({
        indent: INDENT.length,
        semi: true,
        jsx: false,
    }),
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
                { blankLine: 'any', prev: ['singleline-const', 'singleline-let', 'singleline-var'], next: declarations },
                { blankLine: 'always', prev: 'multiline-expression', next: '*' },
                { blankLine: 'always', prev: '*', next: 'multiline-block-like' },
                { blankLine: 'always', prev: 'block-like', next: '*' },
                { blankLine: 'always', prev: '*', next: ['return', 'throw'] },
            ],
            'curly': ['error', 'all'],
            'no-unused-vars': 'error',
            'one-var': ['error', 'never'],
        },
    },
];
