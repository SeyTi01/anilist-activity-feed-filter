import { INDENT } from './indent.mjs';

export function isAsset(id) {
    return /\.(?:css|html|inline\.js)$/.test(id);
}

export function serializeAsset(source) {
    const escaped = source.trimEnd().replace(/\\|`|\$\{/g, '\\$&');
    const indented = escaped.replace(/^(?=.)/gm, INDENT.repeat(2));

    return `export default \`\n${indented}\n${INDENT}\`;`;
}
