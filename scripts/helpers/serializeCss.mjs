import { INDENT } from './indent.mjs';

export function serializeCss(css) {
    const escaped = css.trimEnd().replace(/\\|`|\$\{/g, '\\$&');
    const indented = escaped.replace(/^(?=.)/gm, INDENT.repeat(2));

    return `export default \`\n${indented}\n${INDENT}\`;`;
}
