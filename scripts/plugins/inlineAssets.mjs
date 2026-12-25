import { isAsset, serializeAsset } from '../helpers/index.mjs';

export const inlineAssets = {
    name: 'inline-assets',
    transform(source, id) {
        if (!isAsset(id)) {
            return null;
        }

        return serializeAsset(source);
    },
};
