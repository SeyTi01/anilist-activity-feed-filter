export const trimWrapperPadding = {
    name: 'trim-wrapper-padding',
    renderChunk(code) {
        return code.replace(/\n\n(?=\}\)\(\);\n?$)/, '\n');
    },
};
