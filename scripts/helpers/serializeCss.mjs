export function serializeCss(css) {
    const escaped = css.replace(/\\|`|\$\{/g, '\\$&').replaceAll('\r', '\\r');

    // Start the first selector on its own line without adding a newline to the CSS.
    return `export default \`\\\n${escaped}\`;`;
}
