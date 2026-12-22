import { serializeCss } from '../helpers/index.mjs';

export const inlineCss = {
    name: 'inline-css',
    transform(source, id) {
        if (!id.endsWith('.css')) {
            return null;
        }

        const directive = '// eslint-disable-next-line @stylistic/quotes -- JSON requires double quotes.';

        return `${directive}\n${serializeCss(source)}`;
    },
};
