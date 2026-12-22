export function serializeCss(css) {
    return `export default ${JSON.stringify(css)};`;
}
