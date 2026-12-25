import { releaseControls, replaceView, setAction, setOptions } from '../dom.mjs';
import { nonBlankKeywords, usesKeywords } from '../settings.mjs';
import { conditionLabels, describe, importedLabels, ruleWarnings } from './ruleDescriptions.mjs';

const conditionOptions = { '': 'Choose…', ...conditionLabels };
const maxConditions = Object.keys(conditionLabels).length;

function updateOptions(row, group) {
    for (const field of row.querySelectorAll('select')) {
        for (const option of field.options) {
            option.disabled = option.value !== field.value && group.includes(option.value);
        }
    }
}

function keywordField({ view }, group, number, index, refresh) {
    const { root: input } = view('rule-keyword');
    const phrase = group[index];

    // Textareas expose LF. Keep each original line ending when editing imported text.
    const lineEndings = phrase.includes('\r') ? phrase.match(/\r\n?|\n/g) : null;

    function resize() {
        input.rows = input.value.split('\n', 3).length;
    }

    input.placeholder = index ? 'Required term' : 'Word or phrase';
    input.setAttribute('aria-label', `Keyword ${number}, term ${index + 1}`);
    input.value = phrase;
    resize();

    input.oninput = () => {
        let line = 0;

        resize();
        group[index] = lineEndings ? input.value.replace(/\n/g, () => lineEndings[line++] ?? '\n') : input.value;
        refresh();
    };

    return input;
}

function appendTerms({ view }, { add }, group, { minimum, maximum = Infinity, field, addLabel, removeLabel, redraw }) {
    for (const index of group.keys()) {
        const { root, join, remove: removeTerm } = view('rule-term');

        if (!index) {
            join.remove();
        }

        removeTerm.before(field(index));

        if (group.length > minimum) {
            setAction(removeTerm, removeLabel(index + 1), () => {
                group.splice(index, 1);
                redraw(0);
            });
        } else {
            removeTerm.remove();
        }

        add.before(root);
    }

    if (group.length < maximum) {
        setAction(add, addLabel, () => {
            group.push('');
            redraw(group.length - 1);
        });
    } else {
        add.remove();
    }
}

function appendAlternative({ view }, container, label, onRemove) {
    const alternative = view('rule-alternative');

    if (!container.childElementCount) {
        alternative.separator.remove();
    }

    setAction(alternative.remove, 'Remove ' + label, onRemove);
    container.append(alternative.root);

    return alternative;
}

function keywordFields(ui, rules, refresh, onEmpty) {
    const { root, keywords, addPhrase, caseSensitive } = ui.view('keywords');

    function updatePhrases() {
        drawPhrases();
        refresh();
    }

    function removePhrase(index) {
        rules.keywords.splice(index, 1);

        if (!rules.keywords.length) {
            onEmpty();

            return;
        }

        updatePhrases();
        addPhrase.focus();
    }

    function drawPhrases() {
        replaceView(keywords);

        for (const [index, group] of rules.keywords.entries()) {
            const number = index + 1;
            const alternative = appendAlternative(ui, keywords, `keyword ${number}`, () => removePhrase(index));

            appendTerms(ui, alternative, group, {
                minimum: 1,
                addLabel: `Add required term to keyword ${number}`,
                removeLabel: term => `Remove term ${term} in keyword ${number}`,
                field: term => keywordField(ui, group, number, term, refresh),
                redraw(term) {
                    updatePhrases();
                    keywords.children[index].querySelectorAll('.aff-keyword')[term].focus();
                },
            });
        }
    }

    caseSensitive.checked = rules.caseSensitive;

    caseSensitive.onchange = () => {
        rules.caseSensitive = caseSensitive.checked;
        refresh();
    };

    addPhrase.onclick = () => {
        rules.keywords.push(['']);
        updatePhrases();
        keywords.lastElementChild.querySelector('.aff-keyword').focus();
    };

    drawPhrases();

    return { root, focus: () => keywords.querySelector('.aff-keyword').focus() };
}

export function rulesForm(ui, rules, refresh, remember) {
    const { view } = ui;
    const { root: form, choices, combinations, warnings, clear, inactive, addGroup, mode } = view('rules');
    let keywordSection;
    let keywordChoice;

    function updateRules() {
        const active = usesKeywords(rules.groups);

        if (keywordSection && (!active || !rules.keywords.length)) {
            releaseControls(keywordSection.root);
            keywordSection.root.remove();
            keywordSection = null;
            // Keep entered phrases for reuse without letting hidden placeholders block Apply.
            rules.keywords = nonBlankKeywords(rules.keywords);
        }

        if (active && !keywordSection) {
            if (!rules.keywords.length) {
                rules.keywords.push(['']);
            }

            keywordSection = keywordFields(ui, rules, refresh, removeLastPhrase);
            form.append(keywordSection.root);
        }

        inactive.hidden = active || !rules.keywords.length;
        warnings.replaceChildren(...ruleWarnings(rules.groups).map((message) => {
            const { root } = view('warning');

            root.textContent = message;

            return root;
        }));

        if (form.isConnected) {
            refresh();
        }
    }

    function standalone(name, checked) {
        if (checked) {
            rules.groups.push([name]);
        } else {
            rules.groups = rules.groups.filter(group => group.length !== 1 || group[0] !== name);
        }

        updateRules();

        if (name === 'containsStrings' && checked) {
            keywordSection.focus();
        }
    }

    function removeLastPhrase() {
        keywordChoice.checked = false;
        standalone('containsStrings', false);
        (keywordSection ?? keywordChoice).focus();
    }

    function drawConditions(alternative, group, number) {
        appendTerms(ui, alternative, group, {
            minimum: 2,
            maximum: maxConditions,
            addLabel: `Add condition to group ${number}`,
            removeLabel: term => `Remove condition ${term} in group ${number}`,
            field(index) {
                const { root: select } = view('rule-condition');

                setOptions(select, `Group ${number}, condition ${index + 1}`, group[index], conditionOptions, (name) => {
                    group[index] = name;
                    updateOptions(alternative.row, group);
                    updateRules();
                });

                return select;
            },
            redraw(index) {
                drawGroups();
                combinations.children[number - 1].querySelectorAll('select')[index].focus();
            },
        });

        updateOptions(alternative.row, group);
    }

    function drawGroups() {
        replaceView(combinations);

        for (const group of rules.groups) {
            const exceptional = group.some(name => Object.hasOwn(importedLabels, name));

            if (!exceptional && group.length === 1) {
                continue;
            }

            const number = combinations.childElementCount + 1;
            const alternative = appendAlternative(ui, combinations, `group ${number}`, () => {
                rules.groups.splice(rules.groups.indexOf(group), 1);
                drawGroups();
                addGroup.focus();
            });

            if (exceptional) {
                alternative.add.replaceWith(`Imported rule · ${describe(group)}`);
            } else {
                drawConditions(alternative, group, number);
            }
        }

        updateRules();
    }

    for (const input of mode.querySelectorAll('input')) {
        input.checked = rules.mode === input.value;

        input.onchange = () => {
            rules.mode = input.value;
            refresh();
        };
    }

    for (const [name, label] of Object.entries(conditionLabels)) {
        const { root: choice, input } = view('rule-choice');

        choice.append(label);
        input.checked = rules.groups.some(group => group.length === 1 && group[0] === name);
        input.onchange = () => standalone(name, input.checked);

        if (name === 'containsStrings') {
            keywordChoice = input;
        }

        choices.append(choice);
    }

    clear.onclick = () => {
        remember('Cleared phrases');
        rules.keywords = [];
        inactive.hidden = true;
        keywordChoice.focus();
        refresh();
    };

    addGroup.onclick = () => {
        rules.groups.push(['', '']);
        drawGroups();
        combinations.lastElementChild.querySelector('select').focus();
    };

    drawGroups();

    return form;
}
