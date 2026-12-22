export function serializeCss(css) {
    const escaped = css.trimEnd().replace(/\\|`|\$\{/g, '\\$&');
    const indented = escaped.replace(/^(?=.)/gm, '        ');

    return `export default \`\n${indented}\n    \`;`;
}
