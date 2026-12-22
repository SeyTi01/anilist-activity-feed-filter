export function serializeCss(css) {
    const escaped = css.replace(/\\|`|\$\{/g, '\\$&').replaceAll('\r', '\\r');

    // Rollup leaves template contents untouched inside the four-space wrapper.
    const indented = escaped.replace(/^(?=.)/gm, '        ');
    const ending = css.endsWith('\n') ? '' : '\\\n';

    // Drop the closing backtick's padding before removing the CSS line prefix.
    return `export default \`\\\n${indented}${ending}    \`.slice(0, -4).replace(/^ {8}/gm, '');`;
}
