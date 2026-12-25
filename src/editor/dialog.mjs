import { releaseControls, showText } from '../dom.mjs';
import { feedLabels } from './preferences.mjs';

export function createTabs({ tabs, body, subtitle }, showPage) {
    const items = Array.from(tabs.children);
    let selected;

    for (const tab of items) {
        const name = tab.dataset.page;

        tab.id = `aff-tab-${name}`;
        tab.onclick = () => showPage(name);
    }

    tabs.onkeydown = (event) => {
        const index = items.indexOf(selected);
        const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: items.length - 1 }[event.key];

        if (next !== undefined) {
            const tab = items[(next + items.length) % items.length];

            event.preventDefault();
            tab.focus();
            tab.click();
        }
    };

    function select(name, feed) {
        for (const tab of items) {
            const active = tab.dataset.page === name;

            tab.setAttribute('aria-selected', String(active));
            tab.tabIndex = active ? 0 : -1;

            if (active) {
                selected = tab;
            }
        }

        body.setAttribute('aria-labelledby', selected.id);
        showText(subtitle, name === 'filters' ? feedLabels[feed] : name === 'defaults' ? 'Shared defaults' : selected.textContent);
    }

    return { select, focus: () => selected.focus(), has: name => items.some(tab => tab.dataset.page === name) };
}

function watchLayout(dialog, workspace, results) {
    const { defaultView: window } = dialog.ownerDocument;

    if (!window.ResizeObserver) {
        return;
    }

    let frame;

    function updateLayout(entries) {
        frame = undefined;
        // A short Default or Disabled panel can still have room to grow when switching to Custom.
        const fixed = Array.from(dialog.children).filter(child => child !== workspace);
        const limit = Number.parseFloat(window.getComputedStyle(dialog).maxHeight) || dialog.clientHeight;
        const available = limit - fixed.reduce((height, child) => height + child.offsetHeight, 0);

        dialog.classList.toggle('aff-scroll-dialog', available < 160);

        // Share the editor's existing space with the results without moving the footer.
        results.style.setProperty('--aff-results-limit', `${Math.round(workspace.clientHeight * 0.6)}px`);
        workspace.style.setProperty('--aff-results-height', `${results.offsetHeight}px`);
        const focus = dialog.ownerDocument.activeElement;

        if (dialog.contains(focus) && focus !== dialog) {
            if (focus.closest('.aff-breakdown') && entries.every(entry => entry.target === results)) {
                return;
            }

            const expanded = focus.matches('.aff-body details[open] > summary');

            focus.scrollIntoView({ block: expanded ? 'start' : 'nearest', inline: 'nearest' });
        }
    }

    function cancelLayout() {
        if (frame !== undefined) {
            window.cancelAnimationFrame(frame);
        }
    }

    const observer = new window.ResizeObserver((entries) => {
        // Changing the scrolling area also resizes the observed panels.
        cancelLayout();
        frame = window.requestAnimationFrame(() => updateLayout(entries));
    });

    observer.observe(dialog);
    observer.observe(results);

    for (const child of dialog.children) {
        observer.observe(child);
    }

    return () => {
        observer.disconnect();
        cancelLayout();
    };
}

export function setupNotice(editor, text, { restore, removeBlanks, dismiss }) {
    if (!text) {
        editor.banner.remove();

        return;
    }

    editor.noticeText.textContent = text;

    for (const [name, action] of Object.entries({ restore, removeBlanks, dismiss })) {
        if (action) {
            editor[name].onclick = action;
        } else {
            editor[name].remove();
        }
    }
}

export function mountDialog(editor, results, close, focusControls) {
    const { root: dialog, workspace } = editor;
    const document = dialog.ownerDocument;
    const previousFocus = document.activeElement;

    function cancel(event) {
        event.preventDefault();

        if (!dialog.inert) {
            close();
        }
    }

    editor.close.onclick = close;
    editor.cancel.onclick = close;
    dialog.oncancel = cancel;

    dialog.onkeydown = (event) => {
        if (event.key === 'Escape') {
            cancel(event);
        }
    };

    document.body.append(dialog);

    if (dialog.showModal) {
        dialog.showModal();
    } else {
        dialog.open = true;
    }

    const stopLayout = watchLayout(dialog, workspace, results);

    return () => {
        stopLayout?.();
        releaseControls(dialog);
        editor.tabs.onkeydown = null;
        dialog.oncancel = null;
        dialog.onkeydown = null;
        dialog.close?.();
        dialog.remove();

        if (previousFocus?.isConnected && previousFocus !== document.body) {
            previousFocus.focus();
        } else {
            focusControls();
        }
    };
}
