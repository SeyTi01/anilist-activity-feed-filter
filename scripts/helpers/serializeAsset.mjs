import { INDENT } from './indent.mjs';

export function isAsset(id) {
    return /\.(?:css|html|inline\.js)$/.test(id);
}

export function serializeAsset(source) {
    // Violentmonkey can parse the download as HTML before showing the install prompt.
    const escaped = source.trimEnd()
        .replace(/\\|`|\$\{/g, '\\$&')
        .replace(/<(?=\/?(?:meta|script)\b)/gi, '\\x3c');

    const indented = escaped.replace(/^(?=.)/gm, INDENT.repeat(2));

    return `export default \`\n${indented}\n${INDENT}\`;`;
}
