import { readFileSync } from 'node:fs';

export function load(url, context, nextLoad) {
    if (!url.endsWith('.css')) {
        return nextLoad(url, context);
    }

    const css = readFileSync(new URL(url), 'utf8');

    return { format: 'module', source: `export default ${JSON.stringify(css)};`, shortCircuit: true };
}
