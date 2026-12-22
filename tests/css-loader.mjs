import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { serializeCss } from '../scripts/serializeCss.mjs';

function load(url, context, nextLoad) {
    if (!url.endsWith('.css')) {
        return nextLoad(url, context);
    }

    const css = readFileSync(new URL(url), 'utf8');

    return { format: 'module', source: serializeCss(css), shortCircuit: true };
}

registerHooks({ load });
