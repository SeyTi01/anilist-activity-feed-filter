export function addStyles(document, css, parent = document.head) {
    const style = document.createElement('style');

    style.textContent = css;
    parent.append(style);

    return style;
}

// Avoid retriggering feed observers and live regions for an unchanged status.
export function showText(node, value) {
    if (node.textContent !== value) {
        node.textContent = value;
    }
}

export function createUi(document, ...templates) {
    const source = document.createElement('template');

    // Only the project's static templates go through the HTML parser.
    source.innerHTML = templates.join('\n');

    function view(name) {
        const template = source.content.getElementById(name);
        const fragment = document.importNode(template.content, true);
        const refs = { fragment, root: fragment.firstElementChild };

        for (const node of fragment.querySelectorAll('[data-ref]')) {
            refs[node.dataset.ref] = node;
        }

        return refs;
    }

    return { document, view };
}

export function setAction(button, label, onClick, title = label) {
    button.setAttribute('aria-label', label);
    button.title = title;
    button.onclick = onClick;
}

export function setOptions(select, label, value, options, onChange) {
    select.setAttribute('aria-label', label);

    for (const [key, text] of Object.entries(options)) {
        const option = select.ownerDocument.createElement('option');

        option.textContent = text;
        option.value = key;
        select.append(option);
    }

    select.value = value;
    select.onchange = () => onChange(select.value);
}

export function releaseControls(container) {
    for (const button of container.querySelectorAll('button')) {
        button.onclick = null;
    }

    for (const field of container.querySelectorAll('input, select, textarea')) {
        field.onchange = null;
        field.oninput = null;
    }
}

// Detached fields and rows may still receive queued events or clicks through retained references.
export function replaceView(container, ...children) {
    releaseControls(container);
    container.replaceChildren(...children);
}
