import { replaceView } from '../dom.mjs';
import { exportPreferences, readPreferences } from '../transfer.mjs';
import { openPaste } from './paste.mjs';
import { showReview } from './review.mjs';

function download(document, settings) {
    const { Blob, URL } = document.defaultView;
    const data = new Blob([exportPreferences(settings)], { type: 'application/json' });
    const link = document.createElement('a');

    link.href = URL.createObjectURL(data);
    link.download = 'anilist-activity-filters.json';

    try {
        link.click();
    } finally {
        document.defaultView.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
}

export function renderTransfer(options, saved) {
    const { ui, container, review, beginReview, reviewPrevious, close } = options;

    if (review) {
        showReview(options, saved);

        return;
    }

    const { document, view } = ui;
    const { fragment, target, error, file, paste, tools, backup, exportHelp, previous, restore, restoreHelp } = view('transfer');
    const fallback = 'Private paste is unavailable. Save your copy as a text file and choose it here.';
    let picker;
    let stopPaste;
    let disposed = false;

    function clearInput() {
        stopPaste?.();
        stopPaste = null;

        if (picker) {
            picker.onchange = null;
            picker = null;
        }

        replaceView(target);
        tools.hidden = false;
        paste.disabled = false;
        file.disabled = false;
    }

    function fail(message) {
        if (disposed) {
            return;
        }

        clearInput();
        error.textContent = message;
        error.focus();
    }

    function stage({ settings, ...details }) {
        beginReview(settings, details);
    }

    function chooseImages(result) {
        const { fragment, include, separate, another, back } = view('image-choice');

        include.onclick = () => stage(result.withGifs);
        separate.onclick = () => stage(result.separate);
        another.onclick = chooseFile;

        back.onclick = () => {
            clearInput();
            file.focus();
        };

        tools.hidden = true;
        target.append(fragment);
        include.focus();
    }

    function read(text, json = false) {
        if (disposed) {
            return;
        }

        let result;

        try {
            result = readPreferences(text, json);
        } catch (problem) {
            fail(problem.message);

            return;
        }

        // Keep the previous error in place during a retry so the dialog only resizes once.
        clearInput();
        error.textContent = '';

        if (result.withGifs) {
            chooseImages(result);
        } else {
            stage(result);
        }
    }

    async function readFile(event) {
        const selected = event.currentTarget.files[0];

        clearInput();

        if (!selected) {
            return;
        }

        file.disabled = true;
        paste.disabled = true;
        let source;

        try {
            source = await selected.text();
        } catch {
            fail('Could not read the file. Choose a local text, userscript or JSON file.');

            return;
        }

        read(source, selected.name.toLowerCase().endsWith('.json'));
    }

    function chooseFile() {
        clearInput();
        file.focus();
        // Keep the file picker detached so the page cannot read the selected file.
        picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = '.js,.txt,.json';
        picker.onchange = readFile;
        picker.click();
    }

    function pasteText() {
        clearInput();
        error.textContent = '';
        const host = view('paste-host').root;

        target.append(host);
        paste.disabled = true;

        try {
            stopPaste = openPaste(host, { read, close, unavailable: () => fail(fallback) });
        } catch {
            fail(fallback);
        }
    }

    file.onclick = chooseFile;
    paste.onclick = pasteText;

    if (saved) {
        backup.onclick = () => {
            try {
                download(document, saved);
            } catch {
                fail('The browser blocked the download. Check download permissions and try again.');
            }
        };
    } else {
        exportHelp.textContent = 'Apply your settings first to make a JSON backup.';
        backup.remove();
        restoreHelp.textContent = 'Review the recovery copy kept by your userscript manager.';
    }

    if (reviewPrevious) {
        restore.onclick = reviewPrevious;
    } else {
        previous.remove();
    }

    container.append(fragment);

    return () => {
        disposed = true;
        clearInput();
    };
}
