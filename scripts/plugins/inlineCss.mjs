import { serializeCss } from '../helpers/index.mjs';

export const inlineCss = {
    name: 'inline-css',
    transform(source, id) {
        if (!id.endsWith('.css')) {
            return null;
        }

        return serializeCss(source);
    },
};
