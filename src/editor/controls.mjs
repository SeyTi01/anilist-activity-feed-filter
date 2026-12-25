export const modes = { default: 'Default', custom: 'Custom', disabled: 'Disabled' };
export const feedLabels = {
    home: 'Home',
    social: 'Anime & manga Social',
    profile: 'User profiles',
    guestHome: 'Signed-out home',
};

export function elements(document) {
    function element(tag, className, ...children) {
        const node = document.createElement(tag);

        node.className = className;
        node.append(...children);

        return node;
    }

    function button(text, onClick, className = '', label) {
        const node = element('button', className, text);

        node.type = 'button';
        node.onclick = onClick;

        if (label) {
            node.setAttribute('aria-label', label);
            node.title = label;
        }

        return node;
    }

    function select(label, value, options, onChange) {
        const node = element('select', '');

        node.setAttribute('aria-label', label);

        for (const [key, text] of Object.entries(options)) {
            const option = element('option', '', text);

            option.value = key;
            node.append(option);
        }

        node.value = value;
        node.onchange = () => onChange(node.value);

        return node;
    }

    function check(text, checked, onChange) {
        const input = element('input', '');

        input.type = 'checkbox';
        input.checked = checked;
        input.onchange = () => onChange(input.checked);

        return element('label', 'aff-check', input, text);
    }

    return { element, button, select, check };
}

export function filtersIcon(document) {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    const path = document.createElementNS(namespace, 'path');

    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', 'M3 7H8M13 7H21M3 17H11M16 17H21M13 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M16 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('fill', 'none');
    svg.append(path);

    return svg;
}

function controlState(rules, paused, { needsSetup, warning } = {}) {
    if (warning) {
        return { label: 'Needs attention', description: warning };
    }

    if (needsSetup) {
        return { label: 'Set up', description: 'Open Filters to set up rules or import settings.' };
    }

    if (!rules) {
        return { label: 'Disabled', description: 'Filters and automatic loading are disabled on this feed.' };
    }

    if (paused) {
        return { label: 'Paused', description: 'Filters and automatic loading are paused on this feed.' };
    }

    const count = rules.groups.length;

    if (!count) {
        return { label: '0 rules · Auto-load', description: 'All activities are visible. Automatic loading is on.' };
    }

    const label = count === 1 ? '1 rule' : `${count} rules`;

    return { label, description: `${label} active on this feed. Automatic loading is on.` };
}

export function createFilterControls(document, { onOpen, onPause, banner, getSetupState }) {
    const { element, button } = elements(document);
    const state = element('span', 'aff-state');
    const open = button('Filters', onOpen, 'aff-open');
    const pause = button('Pause', onPause, 'aff-pause');
    const announcement = element('span', 'aff-announcement');
    const controls = element('span', 'aff-controls', open, pause, announcement);

    announcement.setAttribute('role', 'status');
    open.setAttribute('aria-haspopup', 'dialog');
    open.prepend(filtersIcon(document));
    open.append(state);

    function update({ rules, paused = false }) {
        const setup = getSetupState?.();
        const { label, description } = controlState(rules, paused, setup);
        const action = paused ? 'Resume' : 'Pause';

        if (state.textContent !== label) {
            state.textContent = label;
        }

        if (pause.textContent !== action) {
            pause.textContent = action;
        }

        controls.classList.toggle('aff-active', !!rules && !paused && !setup?.warning);
        controls.classList.toggle('aff-attention', !!setup?.warning);
        pause.hidden = !rules;
        pause.title = paused ? 'Resume filters on this feed' : 'Temporarily pause filters on this feed';
        open.title = description;
        open.setAttribute('aria-label', `Filters, ${label}`);
    }

    function mount(feed) {
        const heading = feed.querySelector(':scope > .section-header')
            || feed.parentElement.querySelector(':scope > .section-header');

        const status = feed.previousElementSibling;
        const anchor = status?.matches('.aff-feed-status') ? status : feed;
        const sibling = anchor.previousElementSibling;

        if (sibling !== controls && sibling?.matches('.aff-controls')) {
            if (sibling.previousElementSibling?.matches('.aff-banner')) {
                sibling.previousElementSibling.remove();
            }

            sibling.remove();
        }

        if (heading) {
            if (controls.parentElement !== heading) {
                heading.querySelector(':scope > .aff-controls')?.remove();
                heading.querySelector(':scope > .aff-banner')?.remove();
                heading.append(controls);
            }
        } else if (sibling !== controls) {
            anchor.before(controls);
        }

        if (banner?.hasChildNodes() && controls.nextElementSibling !== banner && heading) {
            controls.after(banner);
        } else if (banner?.hasChildNodes() && !heading && controls.previousElementSibling !== banner) {
            controls.before(banner);
        }
    }

    function dispose() {
        open.onclick = null;
        pause.onclick = null;
        banner?.remove();
        controls.remove();
    }

    return { element: controls, update, mount, dispose };
}
