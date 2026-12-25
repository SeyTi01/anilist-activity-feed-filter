import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { isAsset, serializeAsset } from '../../scripts/index.mjs';

function load(url, context, nextLoad) {
    if (!isAsset(url)) {
        return nextLoad(url, context);
    }

    const source = readFileSync(new URL(url), 'utf8');

    return { format: 'module', source: serializeAsset(source), shortCircuit: true };
}

registerHooks({ load });
