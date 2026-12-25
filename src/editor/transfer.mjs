import { hasBlankKeywords } from '../settings.mjs';
import { exportPreferences, readPreferences } from '../transfer.mjs';
import { elements, feedLabels, modes } from './controls.mjs';
import { openPaste } from './paste.mjs';
import { describe } from './rules.mjs';

function describeRules(rules) {
    if (!rules) {
        return 'None';
    }

    const mode = rules.mode === 'only' ? 'Only show matching' : 'Hide matching';
    const groups = rules.groups.map(describe).join(' OR ') || 'No rules, show all';
    const keywords = rules.keywords.map(group => group.map(term => JSON.stringify(term)).join(' AND ')).join(' OR ');
    const sensitivity = rules.caseSensitive ? 'Match case' : 'Ignore case';

    return `${mode} · ${groups}\nKeywords · ${keywords || 'None'} · ${sensitivity}`;
}

function compare(document, draft, saved, recovery) {
    const { element } = elements(document);
    const list = element('dl', 'aff-compare');
    let changes = 0;

    function row(name, value, before) {
        const description = element('dd', '', value);

        if (saved && value !== before) {
            changes++;
            description.append(element('span', 'aff-before', 'Saved · ' + before));
        }

        list.append(element('dt', '', name), description);
    }

    row('Minimum visible', draft.targetLoadCount, saved?.targetLoadCount);
    row('Shared defaults', describeRules(draft.shared), describeRules(saved?.shared));

    for (const [name, label] of Object.entries(feedLabels)) {
        const feed = draft.feeds[name];
        const old = saved?.feeds[name];

        row(label, modes[feed.mode], modes[old?.mode]);

        if (feed.custom || old?.custom) {
            const heading = feed.mode === 'custom' ? 'Custom rules' : 'Inactive custom rules';

            row(heading, describeRules(feed.custom), describeRules(old?.custom));
        }
    }

    if (!saved && recovery) {
        return list;
    }

    const message = !saved ? 'No saved settings to replace.' : changes ? 'Changed values show the saved version below.' : 'These match your saved preferences.';

    return element('div', '', element('p', '', message), list);
}

function showReview(options, saved) {
    const { container, review, problem, focusProblem, clearBlankKeywords, showPage, discardReview } = options;
    const draft = options.getDraft();
    const blankKeywords = hasBlankKeywords(draft);
    const document = container.ownerDocument;
    const { element, button } = elements(document);
    const title = element('h3', '', 'Review ' + review.label);
    const section = element('section', 'aff-review', title);
    const { original, warnings, recovery } = review;

    title.tabIndex = -1;

    if (recovery) {
        section.append(element('p', '', saved
            ? 'These are the settings from before your last saved change.'
            : 'This is the last working copy kept by your userscript manager.'));
    }

    for (const warning of warnings) {
        section.append(element('p', 'aff-warning', warning));
    }

    if (original?.options.linkedConditions.flat().length) {
        section.append(element('p', '', 'Linked conditions replace their individual switches, even when those switches were off.'));
    }

    if (problem || blankKeywords) {
        const message = problem?.message ?? 'A keyword contains only whitespace.';
        const warning = element('div', 'aff-warning', 'Incomplete draft. ' + message);

        if (problem?.field) {
            warning.append(button('Go to field', () => focusProblem(problem), 'aff-link aff-fix-field'));
        }

        if (blankKeywords) {
            warning.append(
                element('p', '', 'Removing blank keywords also clears them from inactive lists. If a list has no phrases left, its keyword rules are removed.'),
                button('Remove blank keywords', clearBlankKeywords, 'aff-link aff-remove-blank-keywords'),
            );
        }

        section.append(warning);
    }

    if (!problem) {
        section.append(compare(document, draft, saved, recovery));
    }

    if (original) {
        const details = element('details', '', element('summary', '', 'Original 1.x settings'));

        for (const [name, values] of Object.entries(original)) {
            const lines = Object.entries(values).map(([field, value]) => `${field} = ${JSON.stringify(value)}`);

            details.append(element('strong', '', name), element('p', '', lines.join('\n')));
        }

        section.append(details);
    }

    section.append(
        element('p', '', 'Apply to all feeds saves this draft. Discard changes closes the editor without saving.'),
        element(
            'div',
            'aff-tools',
            button('Edit defaults', () => showPage('defaults'), 'aff-link'),
            button('Edit preferences', () => showPage('preferences'), 'aff-link'),
            button(recovery ? 'Discard review' : 'Start over', discardReview, 'aff-link aff-discard'),
        ),
    );

    container.replaceChildren(section);
    container.scrollTop = 0;
}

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
    const { container, review, replaceDraft, reviewPrevious, close } = options;
    const document = container.ownerDocument;
    const { element, button } = elements(document);

    if (review) {
        showReview(options, saved);

        return;
    }

    const target = element('div', 'aff-source');
    const error = element('div', 'aff-error');
    const file = button('Choose file', chooseFile, 'aff-file');
    const paste = button('Paste text', pasteText, 'aff-paste');
    const tools = element('div', 'aff-tools', file, paste);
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

        target.replaceChildren();
        error.textContent = '';
        tools.hidden = false;
        paste.disabled = false;
        file.disabled = false;
    }

    function fail(message) {
        clearInput();
        error.textContent = message;
        error.focus();
    }

    function stage(source) {
        const { settings, ...details } = source;

        replaceDraft(settings, details);
        options.openReview();
    }

    function chooseImages(result) {
        const include = button('Include GIFs', () => stage(result.withGifs), 'aff-include');
        const back = button('Back', () => {
            clearInput();
            file.focus();
        }, 'aff-back');

        tools.hidden = true;
        target.append(
            element('h3', '', 'Did Images also match GIFs?'),
            element('p', '', 'No version was found. Versions 1.8 through 1.8.2 included GIFs. From 1.8.3, GIFs were separate.'),
            element(
                'div',
                'aff-tools',
                include,
                button('Keep separate', () => stage(result.separate)),
                button('Choose another file', chooseFile, 'aff-another-file'),
                back,
            ),
        );

        include.focus();
    }

    function read(text, json = false) {
        if (disposed) {
            return;
        }

        clearInput();
        let result;

        try {
            result = readPreferences(text, json);
        } catch (problem) {
            fail(problem.message);

            return;
        }

        if (result.withGifs) {
            chooseImages(result);
        } else {
            stage(result);
        }
    }

    function chooseFile() {
        clearInput();
        file.focus();
        // Keep the file picker detached so the page cannot read the selected file.
        picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = '.js,.txt,.json';

        picker.onchange = async () => {
            const selected = picker.files[0];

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
                if (!disposed) {
                    fail('Could not read the file. Choose a local text, userscript or JSON file.');
                }

                return;
            }

            read(source, selected.name.toLowerCase().endsWith('.json'));
        };

        picker.click();
    }

    function pasteText() {
        clearInput();
        const host = element('div', 'aff-paste-host');

        target.append(host);
        paste.disabled = true;

        try {
            stopPaste = openPaste(host, { read, close, unavailable: () => fail(fallback) });
        } catch {
            fail(fallback);
        }
    }

    const help = element(
        'details',
        '',
        element('summary', '', 'No backup of your edited script?'),
        element('p', '', 'Check your manager backups or another browser, profile or device that still has the edited script. Save it before it updates. A fresh download contains only defaults and cannot recover your edits. If no copy survives, choose Defaults to rebuild your shared rules.'),
    );

    const copy = element('section', '', element('h3', '', 'Export preferences'));

    if (saved) {
        copy.append(
            element('p', '', 'Save a JSON copy of the last applied settings, including inactive custom rules.'),
            button('Download saved backup', () => {
                try {
                    download(document, saved);
                } catch {
                    fail('The browser blocked the download. Check download permissions and try again.');
                }
            }, 'aff-export'),
        );
    } else {
        copy.append(element('p', '', 'Apply your settings first to make a JSON backup.'));
    }

    error.tabIndex = -1;
    error.setAttribute('role', 'alert');
    container.append(
        element(
            'section',
            '',
            element('h3', '', 'Import 1.x settings or restore a backup'),
            element('p', '', 'Choose a 1.8–1.8.6 script, text file or 2.0 JSON backup. You can also paste the script or its config. Review your copy locally before applying.'),
            tools,
            target,
            error,
            help,
        ),
        copy,
    );

    if (reviewPrevious) {
        container.append(element(
            'section',
            '',
            element('h3', '', 'Previous settings'),
            element('p', '', saved
                ? 'Compare your saved settings with the copy from before your last change.'
                : 'Review the recovery copy kept by your userscript manager.'),
            button('Review previous settings', reviewPrevious, 'aff-link aff-restore'),
        ));
    }

    return () => {
        disposed = true;
        clearInput();
    };
}
