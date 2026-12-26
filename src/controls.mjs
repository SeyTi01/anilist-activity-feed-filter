import { showText } from './dom.mjs';
import { feedHeader } from './selectors.mjs';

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

export function createFilterControls({ view }, { onOpen, onPause, banner, getSetupState }) {
    const { root: controls, state, open, pause, announcement } = view('filter-controls');

    open.prepend(view('filters-icon').root);
    open.onclick = onOpen;
    pause.onclick = onPause;

    function update({ rules, paused = false }) {
        const setup = getSetupState?.();
        const { label, description } = controlState(rules, paused, setup);

        showText(state, label);
        showText(pause, paused ? 'Resume' : 'Pause');
        controls.classList.toggle('aff-active', !!rules && !paused && !setup?.warning);
        controls.classList.toggle('aff-attention', !!setup?.warning);
        pause.hidden = !rules;
        pause.title = paused ? 'Resume filters on this feed' : 'Temporarily pause filters on this feed';
        open.title = description;
        open.setAttribute('aria-label', `Filters, ${label}`);
    }

    function mount(feed) {
        const heading = feedHeader(feed);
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

        if (banner?.hasChildNodes()) {
            if (heading && controls.nextElementSibling !== banner) {
                controls.after(banner);
            } else if (!heading && controls.previousElementSibling !== banner) {
                controls.before(banner);
            }
        }
    }

    function dispose() {
        open.onclick = null;
        pause.onclick = null;
        banner?.remove();
        controls.remove();
    }

    function focus() {
        open.focus({ preventScroll: true });
    }

    function announce(message) {
        announcement.textContent = message;
    }

    return { element: controls, update, mount, focus, announce, dispose };
}
