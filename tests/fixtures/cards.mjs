function setCount(field, value = 1) {
    if (value) {
        field.textContent = value;
    } else {
        field.remove();
    }
}

export function createActivityCards({ view }) {
    function card(type, content, { name = 'Example', replies, likes }) {
        const fields = view('activity-card');

        fields.root.classList.add('activity-' + type);
        content.querySelector('.name').textContent = name;
        fields.time.before(content);
        setCount(fields.replies, replies);
        setCount(fields.likes, likes);

        return fields.root;
    }

    function listActivity(text, { manga = false, ...options } = {}) {
        const { root, status, title } = view('activity-list');

        status.prepend(manga ? 'Read chapter 1 of ' : 'Watched episode 1 of ');
        title.textContent = text;

        return card(manga ? 'manga_list' : 'anime_list', root, options);
    }

    function textActivity(content, { message = false, ...options } = {}) {
        const { root, markdown } = view('activity-text');
        const parts = Array.isArray(content) ? content : [content];

        markdown.append(...parts);

        return card(message ? 'message' : 'text', root, options);
    }

    return { listActivity, textActivity };
}
