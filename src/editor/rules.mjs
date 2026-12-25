import { nonBlankKeywords } from '../settings.mjs';
import { elements } from './controls.mjs';

const labels = {
    uncommented: 'No comments',
    unliked: 'No likes',
    images: 'Images',
    gifs: 'GIFs',
    videos: 'Videos & YouTube',
    text: 'Text only',
    containsStrings: 'Keywords',
};

const imported = { always: 'All activities', never: 'No activities' };

export function describe(group) {
    return group.map(name => labels[name] ?? imported[name]).join(' AND ');
}

export function ruleSummary(rules) {
    if (!rules) {
        return 'Disabled on this feed. All activities stay visible.';
    }

    if (!rules.groups.length) {
        return 'No rules selected. Both modes show all activities.';
    }

    const mode = rules.mode === 'only' ? 'Only show' : 'Hide';
    const alternatives = rules.groups.slice(0, 3).map(describe);

    if (rules.groups.length > 3) {
        alternatives.push(`${rules.groups.length - 3} more`);
    }

    return `${mode} activities matching ${new Intl.ListFormat('en', { type: 'disjunction' }).format(alternatives)}.`;
}

export function rulesForm(document, rules, refresh) {
    const { element, button, select, check } = elements(document);
    const form = element('div', 'aff-rules');
    const choices = element('div', 'aff-choices');
    const combinations = element('div', 'aff-groups');
    const keywords = element('div', 'aff-groups');
    const addGroup = button('+ Add group', () => {
        rules.groups.push(['', '']);
        drawGroups();
        combinations.lastElementChild.querySelector('select').focus();
    }, 'aff-link');

    const addPhrase = button('+ Add phrase', addKeyword, 'aff-link aff-add-phrase');
    const caseSensitive = check('Match case', rules.caseSensitive, (checked) => {
        rules.caseSensitive = checked;
        refresh();
    });

    const keywordSection = section('Keywords', addPhrase, element('div', '', keywords, caseSensitive));
    let keywordChoice;

    function addKeyword() {
        rules.keywords.push(['']);
        drawPhrases();
        refresh();
        keywords.lastElementChild.querySelector('.aff-keyword').focus();
    }

    function syncKeywords() {
        const active = rules.groups.some(group => group.includes('containsStrings'));

        if (active && !rules.keywords.length) {
            rules.keywords.push(['']);
        } else if (active === form.contains(keywordSection)) {
            return;
        }

        if (active) {
            drawPhrases();
            form.append(keywordSection);
        } else {
            // Keep entered phrases for reuse without letting hidden placeholders block Apply.
            rules.keywords = nonBlankKeywords(rules.keywords);
            keywordSection.remove();
        }
    }

    function section(title, action, content) {
        const heading = element('div', 'aff-row', element('h3', '', title), action);

        return element('section', '', heading, content);
    }

    function appendAlternative(container, row) {
        const alternative = element('div', '', row);

        if (container.childElementCount) {
            alternative.prepend(element('div', 'aff-or', 'OR'));
        }

        container.append(alternative);
    }

    function chooseMode(mode, label) {
        const input = element('input', '');

        input.type = 'radio';
        input.name = 'aff-mode';
        input.value = mode;
        input.checked = rules.mode === mode;

        input.onchange = () => {
            rules.mode = mode;
            refresh();
        };

        return element('label', '', input, label);
    }

    function standalone(name, checked) {
        if (checked) {
            rules.groups.push([name]);
        } else {
            rules.groups = rules.groups.filter(group => group.length !== 1 || group[0] !== name);
        }

        if (name === 'containsStrings') {
            syncKeywords();

            if (checked) {
                keywords.querySelector('.aff-keyword')?.focus();
            }
        }

        refresh();
    }

    function updateOptions(row, group) {
        for (const field of row.querySelectorAll('select')) {
            for (const option of field.options) {
                option.disabled = option.value !== field.value && group.includes(option.value);
            }
        }
    }

    function drawGroups() {
        combinations.replaceChildren();

        for (const group of rules.groups) {
            const exceptional = group.some(name => Object.hasOwn(imported, name));

            if (!exceptional && group.length === 1) {
                continue;
            }

            const number = combinations.childElementCount + 1;
            const row = element('div', 'aff-group');
            const remove = button('×', () => {
                rules.groups.splice(rules.groups.indexOf(group), 1);
                drawGroups();
                addGroup.focus();
            }, 'aff-remove', `Remove group ${number}`);

            if (exceptional) {
                row.append(`Imported rule · ${describe(group)}`);
            } else {
                for (const [index, condition] of group.entries()) {
                    const field = select(`Group ${number}, condition ${index + 1}`, condition, { '': 'Choose…', ...labels }, (name) => {
                        group[index] = name;
                        updateOptions(row, group);
                        syncKeywords();
                        refresh();
                    });

                    const term = element('span', 'aff-term', field);

                    if (index) {
                        term.prepend(element('span', 'aff-join', 'AND'));
                    }

                    if (group.length > 2) {
                        term.append(button('×', () => {
                            group.splice(index, 1);
                            drawGroups();
                            combinations.children[number - 1].querySelector('select').focus();
                        }, 'aff-remove', `Remove condition ${index + 1} in group ${number}`));
                    }

                    row.append(term);
                }

                if (group.length < Object.keys(labels).length) {
                    row.append(button('+ AND', () => {
                        group.push('');
                        drawGroups();
                        combinations.children[number - 1].querySelectorAll('select')[group.length - 1].focus();
                    }, 'aff-link', `Add condition to group ${number}`));
                }
            }

            updateOptions(row, group);
            row.append(remove);
            appendAlternative(combinations, row);
        }

        syncKeywords();

        if (form.isConnected) {
            refresh();
        }
    }

    function drawPhrases() {
        keywords.replaceChildren();

        for (const [index, group] of rules.keywords.entries()) {
            const row = element('div', 'aff-group');
            const number = index + 1;

            for (const [term, phrase] of group.entries()) {
                const input = element('textarea', 'aff-keyword');

                input.value = phrase;
                input.rows = input.value.split('\n', 3).length;
                input.placeholder = term ? 'Required term' : 'Word or phrase';
                input.setAttribute('aria-label', `Keyword ${number}, term ${term + 1}`);

                // Textareas expose LF. Keep each original line ending when editing imported text.
                const lineEndings = phrase.includes('\r') ? phrase.match(/\r\n?|\n/g) : null;

                input.oninput = () => {
                    let line = 0;

                    input.rows = input.value.split('\n', 3).length;
                    group[term] = lineEndings ? input.value.replace(/\n/g, () => lineEndings[line++] ?? '\n') : input.value;
                    refresh();
                };

                const field = element('span', 'aff-term', input);

                if (term) {
                    field.prepend(element('span', 'aff-join', 'AND'));
                }

                if (group.length > 1) {
                    field.append(button('×', () => {
                        group.splice(term, 1);
                        drawPhrases();
                        refresh();
                        keywords.children[index].querySelector('.aff-keyword').focus();
                    }, 'aff-remove', `Remove term ${term + 1} in keyword ${number}`));
                }

                row.append(field);
            }

            const addTerm = button('+ AND', () => {
                group.push('');
                drawPhrases();
                refresh();
                keywords.children[index].querySelectorAll('.aff-keyword')[group.length - 1].focus();
            }, 'aff-link', `Add required term to keyword ${number}`);

            const remove = button('×', () => {
                rules.keywords.splice(index, 1);

                if (!rules.keywords.length) {
                    standalone('containsStrings', false);
                    keywordChoice.checked = false;
                    (keywordSection.isConnected ? keywords.querySelector('.aff-keyword') : keywordChoice).focus();

                    return;
                }

                drawPhrases();
                refresh();
                addPhrase.focus();
            }, 'aff-remove', `Remove keyword ${number}`);

            row.append(addTerm, remove);
            appendAlternative(keywords, row);
        }

        caseSensitive.hidden = !rules.keywords.length;
    }

    for (const [name, label] of Object.entries(labels)) {
        const enabled = rules.groups.some(group => group.length === 1 && group[0] === name);
        const choice = check(label, enabled, checked => standalone(name, checked));

        if (name === 'containsStrings') {
            keywordChoice = choice.querySelector('input');
        }

        choices.append(choice);
    }

    const mode = element('div', 'aff-mode', chooseMode('hide', 'Hide matching'), chooseMode('only', 'Only show matching'));

    form.append(
        mode,
        section('Standalone rules', element('span', 'aff-hint', 'Match any'), choices),
        section('Combinations', addGroup, combinations),
    );

    drawGroups();

    return form;
}
