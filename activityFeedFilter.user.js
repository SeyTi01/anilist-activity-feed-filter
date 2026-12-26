// ==UserScript==
// @name         Anilist: Activity-Feed Filter
// @namespace    https://github.com/SeyTi01/
// @version      2.0.0
// @description  Control the content displayed in your activity feeds
// @author       SeyTi01
// @match        https://anilist.co/*
// @sandbox      DOM
// @inject-into  content
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @license      MIT
// ==/UserScript==

(function () {
    'use strict';

    function addStyles(document, css, parent = document.head) {
        const style = document.createElement('style');

        style.textContent = css;
        parent.append(style);

        return style;
    }

    // Avoid retriggering feed observers and live regions for an unchanged status.
    function showText(node, value) {
        if (node.textContent !== value) {
            node.textContent = value;
        }
    }

    function createUi(document, ...staticTemplates) {
        const source = document.createElement('template');

        source.innerHTML = staticTemplates.join('\n');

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

    function setAction(button, label, onClick, title = label) {
        button.setAttribute('aria-label', label);
        button.title = title;
        button.onclick = onClick;
    }

    function setOptions(select, label, value, options, onChange) {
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

    function releaseControls(container) {
        for (const button of container.querySelectorAll('button')) {
            button.onclick = null;
        }

        for (const field of container.querySelectorAll('input, select, textarea')) {
            field.onchange = null;
            field.oninput = null;
        }
    }

    function replaceView(container, ...children) {
        releaseControls(container);
        container.replaceChildren(...children);
    }

    function createBanner({ view }, { onOpen, onDismiss }) {
        const { root: element } = view('banner');

        function clear() {
            replaceView(element);
            element.remove();
        }

        function dismiss(announcement = '') {
            clear();
            onDismiss(announcement);
        }

        function hasAction(control) {
            return element.isConnected && element.contains(control);
        }

        function bind(button, action) {
            button.onclick = (event) => {
                if (hasAction(button)) {
                    action(event);
                }
            };
        }

        function showSetup() {
            const { fragment, configure, importSettings, later } = view('setup');

            bind(configure, () => onOpen());
            bind(importSettings, () => onOpen('transfer'));
            bind(later, () => dismiss(later.title));
            replaceView(element, fragment);
        }

        function showImport(needsReview, onRecover) {
            const message = view('imported');

            message.recover.textContent = needsReview ? 'Review previous settings' : 'Undo';
            message.recover.className = needsReview ? 'aff-review-previous' : 'aff-undo';
            bind(message.recover, onRecover);
            bind(message.dismiss, () => dismiss('Use Filters to reopen Import & export.'));
            replaceView(element, message.fragment);
        }

        function showError(message) {
            element.querySelector('strong').textContent = message;
        }

        return { element, showSetup, showImport, showError, dismiss, clear, hasAction, isSetup: () => !!element.querySelector('.aff-later') };
    }

    const VIDEO = 'video, lite-youtube, span.youtube';

    function gifSource(image) {
        const source = image.currentSrc || image.src;

        if (/^data:/i.test(source)) {
            return /^data:image\/gif[;,]/i.test(source);
        }

        const [path, query] = source.split('#', 1)[0].split('?', 2);
        const format = query && new URLSearchParams(query).get('format');

        return format ? /^gif$/i.test(format) : /\.gif$/i.test(path);
    }

    function hasImage(node, isGif) {
        for (const image of node.querySelectorAll('img')) {
            if (gifSource(image) === isGif) {
                return true;
            }
        }

        return false;
    }

    const booleanConditions = {
        uncommented: node => !node.querySelector('div.action.replies')?.querySelector('span.count'),
        unliked: node => !node.querySelector('div.action.likes')?.querySelector('span.count'),
        text: (node, card) => card.matches('.activity-text, .activity-message') && !node.querySelector('img, ' + VIDEO),
        images: node => hasImage(node, false),
        gifs: node => hasImage(node, true),
        videos: node => !!node.querySelector(VIDEO),
    };

    const conditionNames = [...Object.keys(booleanConditions), 'containsStrings'];

    const ruleChecks = {
        ...booleanConditions,
        always: () => true,
        never: () => false,
    };

    function isRuleCondition(name) {
        return name === 'containsStrings' || (typeof name === 'string' && Object.hasOwn(ruleChecks, name));
    }

    const routes = {
        home: /^\/home\/?$/,
        guestHome: /^\/social\/?$/,
        profile: /^\/user\/[^/]+\/?$/,
        social: /^\/(?:anime|manga)\/\d+(?:\/[^/]+)?\/social\/?$/,
    };

    const feedNames = Object.keys(routes);

    function currentFeed(path) {
        return feedNames.find(name => routes[name].test(path));
    }

    const schemaVersion = 1;

    function hasFutureSchema(settings) {
        return Number.isInteger(settings?.schemaVersion) && settings.schemaVersion > schemaVersion;
    }

    function validTargetLoadCount(value) {
        return Number.isSafeInteger(value) && value > 0;
    }

    // In Firefox content scripts structuredClone may return page-owned arrays.
    // JSON keeps these serializable preferences editable inside the manager sandbox.
    function copySettings(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function canonical(settings) {
        return JSON.stringify(settings, (key, value) => {
            if (value && typeof value === 'object' && !Array.isArray(value)) {
                return Object.fromEntries(Object.keys(value).sort().map(name => [name, value[name]]));
            }

            return value;
        });
    }

    function sameSettings(first, second) {
        return canonical(first) === canonical(second);
    }

    function defaultRules() {
        return { mode: 'hide', groups: [], keywords: [], caseSensitive: false };
    }

    function defaultSettings() {
        const feeds = {};

        for (const name of feedNames) {
            feeds[name] = { mode: name === 'home' || name === 'social' ? 'default' : 'disabled', custom: null };
        }

        return {
            schemaVersion,
            shared: defaultRules(),
            feeds,
            targetLoadCount: 2,
        };
    }

    function effectiveRules(settings, feedName) {
        const { mode, custom } = settings.feeds[feedName];

        if (mode === 'disabled') {
            return null;
        }

        return mode === 'custom' ? custom : settings.shared;
    }

    function ruleSets(settings) {
        return [settings.shared, ...Object.values(settings.feeds).map(feed => feed.custom).filter(Boolean)];
    }

    function containsBlankTerm(rules) {
        return rules.keywords.some(group => group.some(term => !term.trim()));
    }

    function hasBlankKeywords(settings) {
        return ruleSets(settings).some(containsBlankTerm);
    }

    function usesKeywords(groups) {
        return groups.some(group => group.includes('containsStrings'));
    }

    function hasActiveBlankKeyword(rules) {
        return usesKeywords(rules.groups) && containsBlankTerm(rules);
    }

    function activeRules(settings, feedName) {
        const rules = effectiveRules(settings, feedName);

        return rules && hasActiveBlankKeyword(rules) ? null : rules;
    }

    function feedSettingsChanged(before, after, feedName) {
        const oldRules = before && activeRules(before, feedName);
        const newRules = after && activeRules(after, feedName);

        return !sameSettings(oldRules, newRules) || (!!newRules && before?.targetLoadCount !== after.targetLoadCount);
    }

    function shouldRestartFeed(before, after, feedName, { paused, searching }) {
        if (!before || !feedName || feedSettingsChanged(before, after, feedName)) {
            return true;
        }

        return !paused && !searching && sameSettings(before, after);
    }

    function nonBlankKeywords(keywords) {
        return keywords.map(group => group.filter(term => term.trim())).filter(group => group.length);
    }

    function removeBlankKeywords(settings) {
        for (const rules of ruleSets(settings)) {
            rules.keywords = nonBlankKeywords(rules.keywords);

            if (!rules.keywords.length) {
                rules.groups = rules.groups.filter(group => !group.includes('containsStrings'));
            }
        }
    }

    function setFeedMode(settings, feedName, mode) {
        const feed = settings.feeds[feedName];

        if (mode === 'custom' && !feed.custom) {
            feed.custom = copySettings(settings.shared);
        }

        feed.mode = mode;
    }

    function checkFields(value, path, names) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            throw new Error(`${path} must be an object.`);
        }

        for (const key of Object.keys(value)) {
            if (!names.includes(key)) {
                const field = /^[a-z][a-z0-9_]{0,40}$/i.test(key) ? `${path}.${key}` : `in ${path}`;

                throw new Error(`Unsupported field ${field}. Use the original fields or configure customized rules manually.`);
            }
        }

        for (const name of names) {
            if (!Object.hasOwn(value, name)) {
                throw new Error(`Missing ${path}.${name}. Include all settings.`);
            }
        }
    }

    function checkGroups(groups, path, checkItem) {
        if (!Array.isArray(groups)) {
            throw new Error(`${path} must be an array of groups.`);
        }

        for (const [index, group] of groups.entries()) {
            const label = `${path}[${index}]`;

            if (!Array.isArray(group) || !group.length) {
                throw new Error(`${label} is empty or invalid. Add a condition or remove the group.`);
            }

            for (const item of group) {
                checkItem(item, label);
            }
        }
    }

    function validateRules(rules, path, allowBlankKeywords) {
        checkFields(rules, path, ['mode', 'groups', 'keywords', 'caseSensitive']);

        if (!['hide', 'only'].includes(rules.mode)) {
            throw new Error(`${path}.mode must be hide or only.`);
        }

        if (typeof rules.caseSensitive !== 'boolean') {
            throw new Error(`${path}.caseSensitive must be true or false.`);
        }

        checkGroups(rules.keywords, `${path}.keywords`, (term, label) => {
            if (typeof term !== 'string' || !term.length) {
                throw new Error(`${label} needs a non-empty keyword or phrase.`);
            }

            if (!allowBlankKeywords && !term.trim()) {
                throw new Error(`${label} contains only whitespace. Edit or remove the blank keyword.`);
            }
        });

        checkGroups(rules.groups, `${path}.groups`, (condition, label) => {
            if (!isRuleCondition(condition)) {
                throw new Error(`${label} contains an unknown condition. Choose a listed filter.`);
            }

            if (condition === 'containsStrings' && !rules.keywords.length) {
                throw new Error(`${label} requires keywords. Add a phrase or remove the keyword condition.`);
            }
        });
    }

    function validateSettings(settings, { allowBlankKeywords = false } = {}) {
        checkFields(settings, 'settings', ['schemaVersion', 'shared', 'feeds', 'targetLoadCount']);

        if (settings.schemaVersion !== schemaVersion) {
            throw new Error('Unsupported settings schema version. Check for a newer script before importing.');
        }

        if (!validTargetLoadCount(settings.targetLoadCount)) {
            throw new Error('targetLoadCount must be a positive whole number.');
        }

        validateRules(settings.shared, 'shared', allowBlankKeywords);
        checkFields(settings.feeds, 'feeds', feedNames);

        for (const name of feedNames) {
            const item = settings.feeds[name];
            const path = `feeds.${name}`;

            checkFields(item, path, ['mode', 'custom']);

            if (!['default', 'disabled', 'custom'].includes(item.mode)) {
                throw new Error(`${path}.mode must be default, disabled or custom.`);
            }

            if (item.custom !== null || item.mode === 'custom') {
                validateRules(item.custom, `${path}.custom`, allowBlankKeywords);
            }
        }
    }

    const SETTINGS_KEY = 'activityFeedFilter.settings';
    const PREVIOUS = 'activityFeedFilter.previous';
    const PENDING = 'activityFeedFilter.pending';

    const storageMessages = {
        unavailable: 'Settings storage is unavailable. Check your userscript manager and its storage permissions, then reload.',
        future: 'These settings need a newer script. Update the script before saving or restoring.',
        damaged: 'Saved filters are damaged. Restore a backup or apply corrected settings.',
    };

    const failed = 'Could not verify the save. Your filters are unchanged. Check storage permissions and retry.';

    class SettingsConflictError extends Error {
        constructor() {
            super('Saved settings changed while you were editing. Your draft is still here. Reload to review the latest settings.');
        }
    }

    function storageProblem(status, previous = null) {
        return { status, settings: null, previous, message: storageMessages[status] };
    }

    function decode(raw) {
        if (raw === undefined) {
            return { status: 'empty', settings: null };
        }

        try {
            const encoded = typeof raw === 'string';
            const settings = encoded ? JSON.parse(raw) : raw;

            if (hasFutureSchema(settings)) {
                return storageProblem('future');
            }

            validateSettings(settings, { allowBlankKeywords: true });

            return { status: 'saved', settings: encoded ? settings : copySettings(settings) };
        } catch {
            return storageProblem('damaged');
        }
    }

    function snapshot(settings, previous) {
        const active = decode(settings);
        const backup = decode(previous);

        if (backup.status === 'future') {
            return backup;
        }

        return { ...active, previous: backup.settings };
    }

    function recoveryCopy({ status, settings, previous }) {
        return previous && status !== 'future' && !sameSettings(previous, settings) ? previous : null;
    }

    function saveUnavailable({ status }) {
        return status === 'future' || status === 'unavailable';
    }

    function createStorage({ getValue, setValue } = {}) {
        function read() {
            try {
                if (typeof getValue !== 'function' || typeof setValue !== 'function') {
                    return storageProblem('unavailable');
                }

                const current = snapshot(getValue(SETTINGS_KEY), getValue(PREVIOUS));
                const pending = getValue(PENDING);

                if (pending == null || current.status === 'future') {
                    return current;
                }

                if (pending.schemaVersion > schemaVersion) {
                    return storageProblem('future');
                }

                if (pending.schemaVersion !== schemaVersion || !Object.hasOwn(pending, 'settings') || !Object.hasOwn(pending, 'previous')) {
                    return storageProblem('damaged', current.previous);
                }

                return snapshot(pending.status === 'empty' && pending.settings === null ? undefined : pending.settings, pending.previous);
            } catch {
                return storageProblem('unavailable');
            }
        }

        function readForWrite() {
            const current = read();

            if (saveUnavailable(current)) {
                throw new Error(current.message);
            }

            return current;
        }

        function write(key, value) {
            setValue(key, value);

            if (JSON.stringify(getValue(key)) !== JSON.stringify(value)) {
                throw new Error(failed);
            }
        }

        function save(settings, expectedSnapshot) {
            validateSettings(settings);
            const current = readForWrite();

            if (expectedSnapshot && !sameSettings(current, expectedSnapshot)) {
                throw new SettingsConflictError();
            }

            const encoded = canonical(settings);
            const previous = current.settings && canonical(current.settings);

            if (previous === encoded) {
                return current.settings;
            }

            const prior = { schemaVersion, status: current.status, settings: current.settings, previous: current.previous };
            let committing = false;

            try {
                write(PENDING, prior);

                if (previous) {
                    write(PREVIOUS, previous);
                }

                write(SETTINGS_KEY, encoded);
                committing = true;
                write(PENDING, null);
            } catch {
                if (committing) {
                    try {
                        write(PENDING, prior);
                    } catch {
                        throw new Error('Storage stopped responding. Reload to check the saved filters before retrying.');
                    }
                }

                throw new Error(recoveryCopy(current)
                    ? failed + ' Previous settings are available in Import & export.'
                    : failed);
            }

            return JSON.parse(encoded);
        }

        function readRecovery(expected, expectedPrevious) {
            const current = readForWrite();
            const { settings, previous, message } = current;

            if ((expected && !sameSettings(settings, expected)) || (expectedPrevious && !sameSettings(previous, expectedPrevious))) {
                const advice = recoveryCopy(current)
                    ? 'Open Import & export to review the previous settings.'
                    : 'Open Filters to check your settings.';

                throw new Error('Settings changed since import. ' + advice);
            }

            if (!previous) {
                throw new Error(message || 'No previous settings are available. Choose a backup file or configure filters.');
            }

            return current;
        }

        function restore(expected, expectedPrevious) {
            const current = readRecovery(expected, expectedPrevious);

            return save(current.previous, current);
        }

        return { read, readRecovery, save, restore };
    }

    const modes = { default: 'Default', custom: 'Custom', disabled: 'Disabled' };
    const feedLabels = {
        home: 'Home',
        social: 'Anime & manga Social',
        profile: 'User profiles',
        guestHome: 'Signed-out home',
    };

    const feedList = new Intl.ListFormat('en');

    function listFeeds(names) {
        return feedList.format(names.map(key => feedLabels[key]));
    }

    function defaultsScope(settings) {
        const names = feedNames.filter(key => settings.feeds[key].mode === 'default');

        return names.length ? `Changes apply to ${listFeeds(names)}.` : 'No feeds use these rules. Choose Default in Preferences to use them on a feed.';
    }

    function changesText(saved, draft) {
        const names = feedNames.filter(key => !saved
            ? draft.feeds[key].mode !== 'disabled' || draft.feeds[key].custom
            : !sameSettings(saved.feeds[key], draft.feeds[key]) || feedSettingsChanged(saved, draft, key));

        if (names.length) {
            return `Affected feeds · ${listFeeds(names)}`;
        }

        if (!saved) {
            return 'All feeds will be disabled.';
        }

        return sameSettings(saved, draft) ? '' : 'No active feed will change.';
    }

    function feedControls({ view }, draft, key, { change, copyDefaults }) {
        const { control, copy } = view('feed-controls');
        const feed = draft.feeds[key];
        const label = feedLabels[key];

        setOptions(control, label, feed.mode, modes, (mode) => {
            setFeedMode(draft, key, mode);
            change(key);
        });

        control.dataset.feed = key;

        if (feed.mode !== 'custom') {
            return { control };
        }

        setAction(
            copy,
            `Copy defaults to ${label}`,
            () => copyDefaults(key),
            `Replace the custom rules and phrases for ${label} with a copy of the defaults.`,
        );

        return { control, copy };
    }

    function feedScope(ui, draft, key, actions) {
        const { control, copy } = feedControls(ui, draft, key, actions);
        const feed = draft.feeds[key];
        const { root, description, shared, scope, edit } = ui.view('feed-scope');

        root.prepend(control);

        if (copy) {
            description.textContent = `Only changes ${feedLabels[key]}.`;
            shared.replaceWith(copy);
        } else {
            const custom = feed.custom ? 'Choose Custom to use your previous rules for this feed.' : 'Choose Custom for your own copy of the defaults.';

            if (feed.mode === 'disabled') {
                root.classList.add('aff-disabled');
                description.textContent = 'Filtering and automatic loading are off. ' + custom;
                shared.remove();
            } else {
                description.textContent = custom;
                scope.textContent = defaultsScope(draft);
                edit.onclick = actions.editDefaults;
            }
        }

        return root;
    }

    function preferencesForm(ui, draft, actions, refresh) {
        const { fragment, feeds, target } = ui.view('preferences');

        for (const [key, label] of Object.entries(feedLabels)) {
            const { control, copy } = feedControls(ui, draft, key, actions);
            const { root, name, tools, edit } = ui.view('feed-row');

            name.textContent = label;
            tools.before(control);

            if (copy) {
                setAction(edit, `Edit ${label} filters`, () => actions.edit(key));
                tools.append(copy);
            } else {
                tools.remove();
            }

            feeds.append(root);
        }

        target.value = Number.isNaN(draft.targetLoadCount) ? '' : draft.targetLoadCount;

        target.oninput = () => {
            draft.targetLoadCount = target.valueAsNumber;
            refresh();
        };

        return fragment;
    }

    function createTabs({ tabs, body, subtitle }, showPage) {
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
            const fixedSections = Array.from(dialog.children).filter(child => child !== workspace);
            const maxDialogHeight = Number.parseFloat(window.getComputedStyle(dialog).maxHeight) || dialog.clientHeight;
            const maxWorkspaceHeight = maxDialogHeight - fixedSections.reduce((height, child) => height + child.offsetHeight, 0);

            dialog.classList.toggle('aff-scroll-dialog', maxWorkspaceHeight < 160);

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

    function setupNotice(editor, text, { restore, removeBlanks, dismiss }) {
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

    function mountDialog(editor, results, close, focusControls) {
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

    class EditorDraft {
        constructor(settings, feedName, review) {
            this.settings = copySettings(settings);
            this.initialFeed = feedName ?? 'home';
            this.editing = this.initialFeed;
            this.review = review;
        }

        get editableRules() {
            if (this.page === 'defaults') {
                return this.settings.shared;
            }

            const feed = this.settings.feeds[this.editing];

            if (this.page === 'filters' && feed.mode === 'custom') {
                return feed.custom;
            }
        }

        startReview(value, source) {
            validateSettings(value, { allowBlankKeywords: true });

            return new EditorDraft(value, this.initialFeed, source);
        }

        remember(label) {
            this.checkpoint = { label, settings: copySettings(this.settings), editing: this.editing, page: this.page };
        }

        updateUndo() {
            if (!this.checkpoint) {
                return;
            }

            const currentSettings = canonical(this.settings);

            this.checkpoint.afterEdit ??= currentSettings;

            if (this.checkpoint.afterEdit !== currentSettings) {
                this.checkpoint = null;
            }

            return this.checkpoint?.label;
        }

        undo() {
            const { settings, editing, page } = this.checkpoint;

            this.checkpoint = null;
            this.settings = settings;
            this.editing = editing;
            this.page = page;
        }

        reset() {
            if (this.page === 'preferences') {
                this.remember('Reset all preferences');
                this.settings = defaultSettings();
                this.editing = this.initialFeed;
            } else {
                this.remember('Reset filters');
                Object.assign(this.editableRules, defaultRules());
            }
        }

        copyDefaults(key, label) {
            this.remember(`Copied defaults to ${label}`);
            this.settings.feeds[key].custom = copySettings(this.settings.shared);
        }
    }

    const ACTIVITY = 'div.activity-entry';
    const FILTERED = 'data-anilist-feed-filtered';
    const LOAD_MORE = 'div.load-more';
    const FEED = '.activity-feed';

    function feedHeader(feed, descendant) {
        const selector = ':scope > .section-header' + (descendant ? ' ' + descendant : '');

        return feed.querySelector(selector) || feed.parentElement?.querySelector(selector);
    }

    function inFeed(feed, card) {
        return card.closest(FEED) === feed && !card.closest('.reply-wrap');
    }

    const lastKnownIds = new WeakMap();

    function activityId(entry) {
        const id = entry.dataset.activityId || /^activity-(\d+)$/.exec(entry.id)?.[1];

        if (id && /^\d+$/.test(id)) {
            return id;
        }

        for (const link of entry.querySelectorAll('a[href*="/activity/"]')) {
            if (link.closest('.markdown, .reply-wrap') || link.closest(ACTIVITY) !== entry || link.origin !== entry.ownerDocument.location.origin) {
                continue;
            }

            const match = /^\/activity\/(\d+)\/?$/.exec(link.pathname);

            if (match) {
                return match[1];
            }
        }
    }

    function activityKey(entry) {
        const id = activityId(entry);

        if (id) {
            lastKnownIds.set(entry, id);
        }

        return id ?? lastKnownIds.get(entry) ?? entry;
    }

    function pruneEntries(feed, entries, onRemove) {
        for (const entry of entries) {
            if (!inFeed(feed, entry)) {
                entries.delete(entry);
                onRemove?.(entry);
            }
        }
    }

    class ActivityBatches {
        constructor(previousView) {
            this.previousView = previousView?.cards;
            this.cards = new WeakMap();
            this.entries = new Set();
            this.byId = new Map();
            this.batch = 0;
            this.request = 0;
            this.arrivalCount = 0;
        }

        startBatch() {
            this.batch++;
        }

        startRequest() {
            this.request++;
            this.arrivalCount = 0;
        }

        get hasCards() {
            return this.entries.size > 0;
        }

        get hasResponse() {
            return this.arrivalCount > 0;
        }

        recordCard(entry, arrivals) {
            const previousViewCard = this.previousView?.get(entry);
            const key = activityKey(entry);

            if (previousViewCard && (previousViewCard.key === key || previousViewCard.key === entry)) {
                previousViewCard.key = key;

                return;
            }

            const previous = this.cards.get(entry);

            this.entries.add(entry);

            if (previous?.key === key) {
                return;
            }

            const known = this.byId.get(key);
            const activity = known ?? { key, batch: this.batch, request: this.request };

            if (previous?.key === entry) {
                if (known && (known.request === this.request || previous.request === this.request)) {
                    this.arrivalCount--;
                }

                activity.batch = Math.min(activity.batch, previous.batch);
                activity.request = Math.min(activity.request, previous.request);
                arrivals.delete(key);
            } else if (!known) {
                this.arrivalCount++;
                arrivals.add(key);
            }

            if (!known && key !== entry) {
                this.byId.set(key, activity);
            }

            this.cards.set(entry, activity);
            this.previousView?.delete(entry);
        }

        update(feed, entries, removed) {
            const arrivals = new Set();
            let changed = removed;

            if (removed) {
                pruneEntries(feed, this.entries);
            }

            for (const entry of entries) {
                changed = true;
                this.recordCard(entry, arrivals);
            }

            return { changed, arrived: arrivals.size > 0 };
        }

        counts(target) {
            const loaded = new Set();
            const visible = new Set();
            let allHidden = this.hasCards;

            for (const entry of this.entries) {
                const { key, batch } = this.cards.get(entry);

                loaded.add(key);

                if (!entry.hasAttribute(FILTERED)) {
                    allHidden = false;

                    if (batch === this.batch) {
                        visible.add(key);
                    }
                }
            }

            return { total: loaded.size, visible: visible.size, allHidden, target, newOnly: this.batch > 1 };
        }
    }

    // innerText depends on visibility. A hidden activity still needs the same preview.
    function contentText(node) {
        if (node.nodeType === node.TEXT_NODE) {
            return node.data;
        }

        if (node.nodeType !== node.ELEMENT_NODE || node.matches('button, [role="button"], lite-youtube, video, script, style, [hidden]')) {
            return '';
        }

        const text = Array.from(node.childNodes, contentText).join('');
        const separate = node.matches('p, br, hr, div, center, blockquote, li, pre, td, th, h1, h2, h3, h4, h5, h6, .status .title');

        return separate ? ` ${text} ` : text;
    }

    function originalPost(node) {
        return node.querySelector(':scope > .wrap') ?? node;
    }

    function activityText(content) {
        const body = content.querySelector('.status, .markdown') ?? content.querySelector('.activity-markdown');

        return body ? contentText(body).trim() : '';
    }

    function activityExcerpt(card) {
        const text = activityText(originalPost(card)).replace(/\s+/g, ' ');
        const start = /^.{0,60}/u.exec(text)[0];

        return start.length < text.length ? start + '…' : start;
    }

    function keywordSearch(keywords, caseSensitive) {
        function normalize(value) {
            const text = value.normalize('NFC').replace(/\s+/g, ' ');

            return caseSensitive ? text : text.toLowerCase();
        }

        const groups = keywords.map(group => group.map(normalize));

        return (node) => {
            const text = normalize(activityText(node));

            return groups.findIndex(group => group.every(keyword => text.includes(keyword)));
        };
    }

    function createRuleMatcher(rules, collectAllMatches = false) {
        if (!rules?.groups.length || hasActiveBlankKeyword(rules)) {
            return () => ({ hidden: false, matched: false });
        }

        const { groups, keywords, caseSensitive, mode } = rules;
        let findPhrase;

        return (node) => {
            const cardResults = Object.create(null);
            const content = originalPost(node);
            let phrase;

            function matches(name) {
                if (name === 'containsStrings') {
                    findPhrase ??= keywordSearch(keywords, caseSensitive);
                    phrase ??= findPhrase(content);

                    return phrase >= 0;
                }

                return cardResults[name] ??= ruleChecks[name](content, node);
            }

            const matchesGroup = group => group.every(matches);
            const groupMatches = collectAllMatches ? groups.map(matchesGroup) : null;
            const matched = groupMatches ? groupMatches.some(Boolean) : groups.some(matchesGroup);

            return { hidden: mode === 'only' ? !matched : matched, matched, groupMatches, phrase };
        };
    }

    function createRuleFilter(rules) {
        const match = createRuleMatcher(rules);

        return node => match(node).hidden;
    }

    const conditionLabels = {
        uncommented: 'No comments',
        unliked: 'No likes',
        images: 'Images',
        gifs: 'GIFs',
        videos: 'Videos & YouTube',
        text: 'Text only',
        containsStrings: 'Keywords',
    };

    const importedLabels = { always: 'All activities', never: 'No activities' };

    const disjunction = new Intl.ListFormat('en', { type: 'disjunction' });

    function describe(group) {
        return group.map(name => conditionLabels[name] ?? importedLabels[name]).join(' AND ');
    }

    function ruleSummary(rules) {
        if (!rules) {
            return 'Disabled on this feed. All activities stay visible.';
        }

        if (!rules.groups.length) {
            return 'No rules selected. All activities stay visible.';
        }

        const mode = rules.mode === 'only' ? 'Only show' : 'Hide';
        const alternatives = rules.groups.slice(0, 3).map(describe);

        if (rules.groups.length > 3) {
            alternatives.push(`${rules.groups.length - 3} more`);
        }

        return `${mode} activities matching ${disjunction.format(alternatives)}.`;
    }

    function ruleWarnings(groups) {
        const warnings = new Set();
        const unique = new Map();

        for (const group of groups) {
            if (group.includes('')) {
                continue;
            }

            const label = describe(group);
            const conditions = [...new Set(group.filter(name => name !== 'always'))].sort();
            const key = conditions.join(',');

            if (conditions.includes('never')) {
                warnings.add(`“${label}” never matches an activity.`);
            } else if (conditions.includes('text') && conditions.some(name => ['images', 'gifs', 'videos'].includes(name))) {
                warnings.add(`“${label}” cannot match. Text only excludes images, GIFs and videos.`);
            } else if (unique.has(key)) {
                warnings.add(`“${label}” duplicates another rule.`);
            } else {
                unique.set(key, { conditions, label });
            }
        }

        const alternatives = [...unique.values()];

        for (const rule of alternatives) {
            const broader = alternatives.find(other => other !== rule && other.conditions.every(name => rule.conditions.includes(name)));

            if (broader) {
                warnings.add(`“${broader.label}” already covers “${rule.label}”.`);
            }
        }

        return [...warnings];
    }

    const PAGE_SIZE = 3;

    function evaluate(cards, rules, detailed) {
        const match = createRuleMatcher(rules, detailed);
        const positions = new Map();
        const shown = new Set();
        const hits = new Map();
        const counts = detailed ? rules.groups.map(() => 0) : [];
        let hasMatches = false;

        for (const card of cards) {
            const key = activityKey(card);
            const { hidden, matched, groupMatches, phrase } = match(card);

            hasMatches ||= matched;

            if (!positions.has(key)) {
                positions.set(key, positions.size + 1);
            }

            if (!hidden) {
                shown.add(key);
            }

            if (!matched || !groupMatches) {
                continue;
            }

            const hit = hits.get(key) ?? { card, position: positions.get(key), byRule: new Map() };

            for (const [index, matches] of groupMatches.entries()) {
                if (matches && !hit.byRule.has(index)) {
                    if (hit.card !== card) {
                        hit.card = null;
                    }

                    hit.byRule.set(index, phrase);
                    counts[index]++;
                }
            }

            hits.set(key, hit);
        }

        return { loaded: positions.size, visible: shown.size, hasMatches, counts, hits: [...hits.values()] };
    }

    function createBreakdown({ document, view }, getCards) {
        const { root: panel, heading, results, counts, total, reasons, why, list, controls, previous, range, next } = view('breakdown');
        let rules;
        let hits = [];
        let page = 0;

        function explain({ card, position, byRule }) {
            const example = view('match-example');
            const snippet = card && activityExcerpt(card);

            example.title.prepend(`Activity ${position}`);

            if (snippet) {
                example.snippet.before(' · ');
                example.snippet.textContent = snippet;
            } else {
                example.snippet.replaceWith(card ? '' : ' · Matches across copies');
            }

            const labels = Array.from(byRule, ([index, phrase]) => {
                const group = rules.groups[index];
                const label = describe(group);

                return group.includes('containsStrings') && rules.keywords.length > 1 ? `${label} (phrase ${phrase + 1})` : label;
            });

            example.labels.textContent = labels.join(' · ');

            return example.root;
        }

        function showPage(index) {
            if (!panel.open || !reasons.open || !hits.length) {
                list.replaceChildren();
                range.textContent = '';
                controls.hidden = true;
                page = 0;

                return;
            }

            const last = Math.ceil(hits.length / PAGE_SIZE) - 1;

            page = Math.min(index, last);
            list.replaceChildren(...hits.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(explain));
            range.textContent = `Page ${page + 1} of ${last + 1}`;
            const focus = document.activeElement;

            controls.hidden = last === 0;
            previous.disabled = page === 0;
            next.disabled = page === last;

            if ((focus === previous || focus === next) && focus.disabled) {
                (controls.hidden ? why : next.disabled ? previous : next).focus();
            }
        }

        function collapse() {
            reasons.open = false;
            hits = [];
            counts.replaceChildren();
            total.textContent = '';
            showPage(0);
        }

        function clear() {
            rules = null;
            panel.hidden = true;
            panel.open = false;
            collapse();
        }

        function update(value) {
            if (value?.groups.length) {
                rules = value;
                panel.hidden = false;
            } else {
                clear();
            }

            const result = evaluate(getCards(), value, panel.open);

            if (panel.open) {
                hits = result.hits;
                counts.replaceChildren(...rules.groups.map((group, index) => {
                    const item = view('match-count');

                    item.label.textContent = describe(group);
                    item.count.textContent = result.counts[index];

                    return item.root;
                }));

                total.textContent = `${hits.length} ${hits.length === 1 ? 'activity' : 'activities'} matched. Overlapping matches count once.`;

                if (!hits.length && reasons.contains(document.activeElement)) {
                    heading.focus();
                }

                reasons.hidden = !hits.length;
                showPage(page);
            }

            return { loaded: result.loaded, visible: result.visible, hasMatches: result.hasMatches, summary: ruleSummary(value) };
        }

        previous.onclick = () => showPage(page - 1);
        next.onclick = () => showPage(page + 1);
        panel.ontoggle = () => panel.open && rules ? update(rules) : collapse();

        reasons.ontoggle = () => {
            showPage(page);

            if (reasons.open) {
                results.scrollTop = reasons.offsetTop - 8;
            }
        };

        return { element: panel, results, update, clear };
    }

    function createPreview(ui, editor, { feed, feedName, appliedSettings, saveUnavailable, focusTab }) {
        const { stop, apply } = editor;
        const breakdown = createBreakdown(ui, feed.cards);

        editor.preview.append(breakdown.element);
        stop.onclick = feed.stopSearch;

        function applyText(review, search, resume) {
            if (saveUnavailable) {
                return 'Saving unavailable';
            }

            const action = review ? 'Apply to all feeds' : 'Apply';

            if (resume) {
                return action + ' & resume';
            }

            return search ? action + ' & search' : action;
        }

        function update({ settings, page, editing, review }, problem) {
            const wasFocused = ui.document.activeElement === stop;
            const searching = feed.isSearching();

            stop.hidden = !searching;

            if (wasFocused && stop.hidden) {
                focusTab();
            }

            if (problem) {
                breakdown.clear();
                showText(editor.count, problem.page === 'preferences' ? 'Check the minimum to preview' : 'Finish the rule to preview');
                showText(editor.summary, problem.message);
                showText(apply, applyText(review, false, false));

                return;
            }

            const previewFeed = feedName ?? (page === 'filters' ? editing : null);
            const rules = previewFeed ? effectiveRules(settings, previewFeed) : settings.shared;
            const { loaded, visible, hasMatches, summary: description } = breakdown.update(rules);
            const paused = feed.isPaused() && !!rules;
            const restart = shouldRestartFeed(appliedSettings, settings, feedName, { paused, searching });
            const resume = paused && restart;
            const search = rules && restart && visible < settings.targetLoadCount && feed.canLoadMore(loaded > 0);
            const noMatches = rules?.groups.length && !hasMatches;
            const result = search ? ' so far' : noMatches ? ' · No matches' : !visible ? ' · None visible' : '';
            const here = feedLabels[feedName];
            const elsewhere = page === 'defaults' ? rules !== settings.shared : feedName !== editing;
            const prefix = paused ? `${here} after resuming · ` : here && elsewhere ? `${here} preview · ` : '';

            showText(apply, applyText(review, search, resume));
            showText(editor.count, prefix + (loaded ? `${visible} of ${loaded} visible${result}` : 'No activities loaded'));
            showText(editor.summary, description);
        }

        return { update, results: breakdown.results, clear: breakdown.clear };
    }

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
        const originalLineEndings = phrase.includes('\r') ? phrase.match(/\r\n?|\n/g) : null;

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
            group[index] = originalLineEndings ? input.value.replace(/\n/g, () => originalLineEndings[line++] ?? '\n') : input.value;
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

    function rulesForm(ui, rules, refresh, remember) {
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

    function ruleProblem(rules) {
        if (rules.groups.some(group => group.includes(''))) {
            return { field: '.aff-group select', message: 'Choose every condition in the group or remove it.' };
        }

        if (hasActiveBlankKeyword(rules)) {
            return { field: '.aff-keyword', message: 'Enter a keyword with more than whitespace or remove the blank field.' };
        }
    }

    function draftProblem(settings) {
        const shared = ruleProblem(settings.shared);

        if (shared) {
            return { ...shared, page: 'defaults', message: `Shared defaults · ${shared.message}` };
        }

        for (const feed of feedNames) {
            const { mode, custom } = settings.feeds[feed];
            const problem = mode === 'custom' && ruleProblem(custom);

            if (problem) {
                return { ...problem, page: 'filters', feed, message: `${feedLabels[feed]} · ${problem.message}` };
            }
        }

        if (!validTargetLoadCount(settings.targetLoadCount)) {
            return { page: 'preferences', field: 'input[type="number"]', message: 'Enter a minimum of 1 or more in whole numbers.' };
        }

        if (hasBlankKeywords(settings)) {
            return { page: 'repair', message: 'Remove blank keywords from inactive lists before applying.' };
        }
    }

    function problemField(body, issue) {
        const fields = Array.from(body.querySelectorAll(issue.field));

        return fields.find(input => !input.value.trim()) ?? fields[0];
    }

    function showProblem({ body, summary, fix }, problem, { settings, page, editing, review }) {
        const here = problem && page === problem.page && (!problem.feed || problem.feed === editing);
        const field = here ? problemField(body, problem) : null;

        for (const control of body.querySelectorAll('[aria-invalid]')) {
            if (control !== field) {
                control.removeAttribute('aria-invalid');
                control.removeAttribute('aria-describedby');
            }
        }

        if (field) {
            field.setAttribute('aria-invalid', 'true');
            field.setAttribute('aria-describedby', summary.id);
        }

        fix.hidden = !problem || here || (page === 'transfer' && !!review);
        showText(fix, problem?.page === 'repair' ? 'Review blank keywords' : 'Go to field');

        const unfinishedDefaults = problem?.page === 'defaults';

        for (const control of body.querySelectorAll('.aff-feed-mode')) {
            const feed = settings.feeds[control.dataset.feed];

            control.disabled = feed.mode === 'custom' && !!ruleProblem(feed.custom);
            control.querySelector('[value="custom"]').disabled = unfinishedDefaults && !feed.custom;
        }

        for (const copy of body.querySelectorAll('.aff-copy-defaults')) {
            copy.disabled = unfinishedDefaults;
        }
    }

    function openEditor({
        ui,
        settings,
        appliedSettings = settings,
        hasSavedSettings = true,
        feedName,
        feed,
        onApply,
        onClose,
        renderTransfer,
        initialPage = 'filters',
        notice = '',
        saveUnavailable = false,
        onReload,
        onDismissNotice,
        previous,
    }) {
        const { view } = ui;
        const editor = view('editor');
        const { root: dialog, body, banner, apply, error, conflict, undo } = editor;
        const tabs = createTabs(editor, showPage);
        const preview = createPreview(ui, editor, { feed, feedName, appliedSettings, saveUnavailable, focusTab: tabs.focus });
        const { root: reload } = view('reload');
        const feedActions = { change: showFeed, copyDefaults, edit: key => showFeed(key, 'filters'), editDefaults: () => openTab('defaults') };
        const blankNotice = !saveUnavailable && hasBlankKeywords(settings);
        let draft = new EditorDraft(settings, feedName);
        let beforeReview;
        let problem;
        let disposeTransfer;
        let saving = false;
        let closed = false;

        function previewCards() {
            if (!closed && !saving) {
                preview.update(draft, problem);
            }
        }

        function refresh() {
            if (saving || closed) {
                return;
            }

            const { settings: value, page, review } = draft;
            const undoLabel = draft.updateUndo();

            problem = draftProblem(value);
            apply.disabled = saveUnavailable || reload.isConnected || (page === 'transfer' && !review);
            showText(error, '');

            if (blankNotice) {
                banner.hidden = !!review || !hasBlankKeywords(value);
            }

            editor.undoBar.hidden = !undoLabel;
            showText(editor.undoText, undoLabel ?? '');
            showText(editor.changes, !saveUnavailable && !problem ? changesText(hasSavedSettings ? settings : null, value) : '');
            showProblem(editor, problem, draft);
            previewCards();
        }

        function close() {
            if (closed) {
                return;
            }

            closed = true;
            preview.clear();
            disposeTransfer?.();
            unmount();
            onClose?.();
        }

        function focusProblem(issue) {
            const { page, editing, review } = draft;

            if (issue.page === 'repair') {
                if (review && page !== 'transfer') {
                    openReview();
                }

                (review ? body : banner).querySelector('.aff-remove-blank-keywords')?.focus();

                return;
            }

            if (issue.feed && (page !== 'filters' || issue.feed !== editing)) {
                showFeed(issue.feed, 'filters');

                return;
            }

            if (page !== issue.page) {
                showPage(issue.page);
            }

            problemField(body, issue)?.focus();
        }

        async function save() {
            if (saving || apply.disabled || closed) {
                return;
            }

            if (problem) {
                focusProblem(problem);

                return;
            }

            saving = true;
            dialog.inert = true;

            try {
                validateSettings(draft.settings);
                await onApply(copySettings(draft.settings), !!draft.review && !draft.review.recovery);
                close();
            } catch (problem) {
                saving = false;
                dialog.inert = false;

                if (!closed) {
                    if (problem instanceof SettingsConflictError) {
                        apply.disabled = true;
                        conflict.append(problem.message, ' ', reload);
                        conflict.tabIndex = -1;
                        conflict.focus();
                    } else {
                        showText(error, problem.message);
                        apply.focus();
                    }
                }
            }
        }

        function showChange() {
            showPage(draft.page);
            undo.focus();
        }

        function showFeed(key, page = draft.page) {
            if (page === 'filters') {
                draft.editing = key;
            }

            showPage(page);
            const control = body.querySelector(`[data-feed="${key}"]`);

            if (!control.disabled) {
                control.focus();
            } else if (page === 'preferences') {
                control.closest('.aff-feed-row').querySelector('.aff-edit-feed').focus();
            } else {
                problemField(body, ruleProblem(draft.settings.feeds[key].custom)).focus();
            }
        }

        function copyDefaults(key) {
            draft.copyDefaults(key, feedLabels[key]);
            showChange();
        }

        function openTab(name) {
            showPage(name);
            tabs.focus();
        }

        function showReset() {
            const { page, editing, editableRules } = draft;
            const all = page === 'preferences';

            if (!all && !editableRules) {
                return;
            }

            const { root, reset, scope } = view('reset');
            const label = page === 'defaults' ? 'shared defaults' : feedLabels[editing];

            reset.onclick = () => {
                draft.reset();
                showChange();
            };

            reset.textContent = all ? 'Reset all' : 'Reset filters';
            scope.textContent = all
                ? 'Restore the initial rules, preferences and minimum for all feeds.'
                : `Clear rules and phrases for ${label}.`;

            body.append(root);
        }

        function openReview() {
            showPage('transfer');
            body.querySelector('.aff-review h3').focus();
        }

        function beginReview(value, source) {
            const imported = draft.startReview(value, source);

            beforeReview ??= draft;
            draft = imported;
            openReview();
        }

        function reviewPrevious() {
            beginReview(previous, { label: 'previous settings', warnings: [], recovery: true });
        }

        function showTransfer() {
            return renderTransfer({
                ui,
                container: body,
                draft: draft.settings,
                problem,
                focusProblem,
                review: draft.review,
                beginReview,
                reviewPrevious: previous ? reviewPrevious : null,
                clearBlankKeywords() {
                    removeBlankKeywords(draft.settings);
                    openReview();
                },
                discardReview() {
                    draft = beforeReview;
                    beforeReview = null;
                    openTab('transfer');
                },
                close,
                showPage: openTab,
            });
        }

        function showPage(name) {
            const { settings: value, editing, review } = draft;

            disposeTransfer?.();
            disposeTransfer = null;
            draft.page = name;
            replaceView(body);
            body.scrollTop = 0;
            dialog.scrollTop = 0;
            tabs.select(name, editing);
            editor.reviewing.hidden = !review;
            editor.back.hidden = name === 'transfer';
            showText(editor.reviewText, review?.recovery ? 'Reviewing previous settings' : 'Editing import');
            banner.hidden = !!review?.recovery;
            editor.restore.hidden = name === 'transfer' || !!review;

            if (name === 'filters') {
                body.append(feedScope(ui, value, editing, feedActions));
            } else if (name === 'defaults') {
                const { root } = view('defaults-scope');

                root.textContent = defaultsScope(value);
                body.append(root);
            } else if (name === 'preferences') {
                body.append(preferencesForm(ui, value, feedActions, refresh));
            }

            const rules = draft.editableRules;

            if (rules) {
                body.append(rulesForm(ui, rules, refresh, label => draft.remember(label)));
            }

            showReset();
            refresh();

            if (name === 'transfer') {
                disposeTransfer = showTransfer();
            }
        }

        function dismissNotice() {
            releaseControls(banner);
            banner.remove();
            onDismissNotice?.();
            tabs.focus();
        }

        function removeBlanks() {
            removeBlankKeywords(draft.settings);
            openTab(draft.page);
        }

        setupNotice(editor, notice, {
            restore: previous && reviewPrevious,
            removeBlanks: blankNotice && removeBlanks,
            dismiss: !blankNotice && !saveUnavailable && dismissNotice,
        });

        editor.header.prepend(view('filters-icon').root);
        reload.onclick = onReload;
        editor.back.onclick = openReview;
        editor.fix.onclick = () => focusProblem(problem);

        undo.onclick = () => {
            draft.undo();
            openTab(draft.page);
        };

        apply.onclick = save;

        const firstPage = feedName ? 'filters' : 'defaults';

        showPage(initialPage !== 'filters' && tabs.has(initialPage) ? initialPage : firstPage);

        const unmount = mountDialog(editor, preview.results, close, feed.focusControls);

        tabs.focus();

        return { refresh: previewCards, close, dialog, reviewPrevious };
    }

    const editorStyles = `
        html:has(.aff-dialog[open]) {
            overflow: hidden;
            overscroll-behavior: none;
            scrollbar-gutter: stable;
        }

        .aff-dialog {
            --aff-inset: 24px;
            --aff-section-gap: 16px;
            --aff-link-inset: 8px;
            position: fixed;
            inset: 0;
            margin: auto;
            padding: 0;
            width: min(660px, 100vw - 32px);
            max-width: none;
            max-height: calc(100dvh - 40px);
            background: var(--aff-panel);
            border: 0;
            border-radius: 12px;
            box-shadow: 0 16px 70px rgba(6, 13, 34, .25);
            overflow: hidden;
            overscroll-behavior: contain;
            overflow-wrap: anywhere;
        }

        .aff-dialog[open] {
            display: flex;
            flex-direction: column;
        }

        .aff-dialog[open].aff-scroll-dialog {
            display: block;
            overflow-y: auto;
            scroll-padding: 14px;
        }

        .aff-dialog::backdrop {
            background: rgba(6, 13, 34, .53);
        }

        .aff-dialog :is(header, footer),
        .aff-dialog :is(.aff-tabs, .aff-notice, .aff-reviewing) {
            flex: none;
            padding-inline: var(--aff-inset);
        }

        .aff-dialog header,
        .aff-dialog :is(
            .aff-row, .aff-actions, .aff-scope, .aff-group, .aff-term, .aff-tabs,
            .aff-reset-row, .aff-phrases, .aff-reviewing, .aff-undo-bar, .aff-check, .aff-or
        ) {
            display: flex;
            align-items: center;
            gap: 10px;
        }

        .aff-dialog header {
            padding-block: 20px 12px;
        }

        .aff-dialog .aff-title {
            flex: 1;
        }

        .aff-dialog :is(.aff-stop-search, .aff-reviewing),
        .aff-dialog header svg {
            color: var(--aff-link);
            background: var(--aff-selected);
        }

        .aff-dialog :is(.aff-stop-search, .aff-reviewing) {
            font-size: 13px;
        }

        .aff-dialog header svg {
            flex: none;
            width: 40px;
            height: 40px;
            padding: 8px;
            border-radius: 9px;
        }

        .aff-dialog :is(h2, h3) {
            margin: 0;
            padding: 0;
            color: inherit;
            font: 600 15px/1.35 Roboto, sans-serif;
        }

        .aff-dialog h2 {
            font-size: 20px;
        }

        .aff-dialog p,
        .aff-dialog :is(.aff-hint, .aff-changes, .aff-undo-bar, .aff-scope, .aff-summary, .aff-notice) {
            color: var(--aff-muted);
            font-size: 13px;
        }

        .aff-dialog p {
            margin: 6px 0 12px;
        }

        .aff-dialog .aff-tabs {
            align-items: stretch;
            gap: 24px;
            border-bottom: 1px solid var(--aff-line);
        }

        .aff-tabs button {
            border-bottom: 3px solid transparent;
            border-radius: 0;
            padding: 10px 0;
            color: var(--aff-muted);
        }

        .aff-tabs [aria-selected="true"] {
            border-color: var(--aff-blue);
            color: var(--aff-link);
        }

        .aff-dialog .aff-notice {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 4px;
            padding-block: 8px;
            background: var(--aff-selected);
        }

        .aff-dialog .aff-notice span {
            flex: 1 1 280px;
        }

        .aff-dialog .aff-dismiss {
            margin-left: auto;
        }

        .aff-dialog .aff-reviewing {
            justify-content: space-between;
            padding-block: 4px;
            min-height: 36px;
        }

        .aff-dialog .aff-reviewing button {
            flex: none;
        }

        .aff-dialog .aff-workspace {
            display: grid;
            grid-template: minmax(0, 1fr) / minmax(0, 1fr);
            min-height: 0;
        }

        /* Let a scrollbar use the outer gutter without shifting rows away from the footer. */
        .aff-dialog .aff-workspace,
        .aff-dialog footer {
            container-type: inline-size;
        }

        .aff-dialog .aff-body > * {
            max-width: calc(100cqi - 2 * var(--aff-inset));
        }

        .aff-dialog .aff-results > * {
            max-width: 100cqi;
        }

        .aff-dialog .aff-body {
            min-height: 0;
            padding-block: var(--aff-section-gap);
            scroll-padding: 14px;
        }

        .aff-dialog :is(.aff-body, .aff-results) {
            overflow-y: auto;
            scrollbar-width: thin;
            padding-inline: var(--aff-inset) 6px;
        }

        /* Reserve space for results on the workspace so the controls can center in the remaining area. */
        .aff-dialog:has(.aff-breakdown:not([hidden])) .aff-workspace {
            min-height: 144px;
        }

        .aff-dialog:has(.aff-breakdown:not([hidden])) .aff-body:has(.aff-disabled) {
            align-content: safe center;
            padding-block: 4px;
        }

        .aff-dialog:has(.aff-breakdown[open]) .aff-body {
            max-height: calc(100% - var(--aff-results-height, 0px));
        }

        .aff-dialog section + section,
        .aff-dialog .aff-reset-row {
            margin-top: var(--aff-section-gap);
            border-top: 1px solid var(--aff-line);
            padding-top: var(--aff-section-gap);
        }

        .aff-dialog section > p:last-child {
            margin-bottom: 0;
        }

        .aff-dialog details {
            margin-block: var(--aff-section-gap) 0;
        }

        .aff-dialog summary {
            margin-bottom: 6px;
            cursor: pointer;
            color: var(--aff-link);
        }

        .aff-dialog .aff-source:not(:empty),
        .aff-dialog .aff-source + .aff-error:not(:empty) {
            margin-top: 12px;
        }

        .aff-dialog .aff-compare {
            display: grid;
            grid-template-columns: minmax(110px, 30%) 1fr;
            margin: 0;
            font-size: 13px;
        }

        .aff-compare :is(dt, dd) {
            margin: 0;
            padding-block: 8px;
            border-top: 1px solid var(--aff-line);
            white-space: pre-wrap;
        }

        .aff-compare dt {
            padding-right: 12px;
            font-weight: 500;
        }

        .aff-compare .aff-before {
            display: block;
            margin-top: 3px;
            color: var(--aff-muted);
        }

        .aff-dialog .aff-warning {
            padding: 10px;
            border-inline-start: 3px solid var(--aff-blue);
            background: var(--aff-selected);
            color: var(--aff-ink);
        }

        .aff-dialog details p {
            white-space: pre-wrap;
        }

        .aff-dialog .aff-row {
            justify-content: space-between;
            min-height: 32px;
        }

        .aff-dialog .aff-scope:not(:only-child) {
            margin-bottom: var(--aff-section-gap);
        }

        .aff-dialog .aff-scope {
            flex-wrap: wrap;
            row-gap: var(--aff-section-gap);
        }

        .aff-dialog :is(.aff-shared, .aff-preview) {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            align-items: center;
        }

        .aff-dialog .aff-shared {
            gap: 4px 10px;
            flex-basis: 100%;
            padding: 16px;
            border-radius: 8px;
            background: var(--aff-tint);
        }

        .aff-dialog .aff-shared h3 {
            color: var(--aff-ink);
        }

        .aff-dialog .aff-edit-defaults {
            grid-column: 2;
            grid-row: 1 / 3;
        }

        .aff-dialog .aff-scope :is(select, button) {
            flex: none;
        }

        .aff-dialog .aff-scope span {
            flex: 1;
        }

        .aff-dialog .aff-scope .aff-edit-defaults,
        .aff-dialog .aff-feed-actions .aff-edit-feed {
            padding-inline: 12px;
            background: var(--aff-selected);
        }

        .aff-dialog .aff-feed-mode,
        .aff-dialog input[type="number"] {
            width: 126px;
        }

        .aff-dialog .aff-feed-row,
        .aff-dialog label.aff-row {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto 180px;
            align-items: center;
            gap: 12px;
            margin-block: 8px;
        }

        .aff-dialog .aff-feed-actions {
            display: flex;
            gap: 8px;
            justify-content: flex-end;
        }

        .aff-dialog label.aff-row,
        .aff-dialog .aff-feed-row > span {
            font-weight: 500;
        }

        .aff-dialog label.aff-row {
            margin-top: 0;
        }

        .aff-dialog .aff-phrases {
            margin-block: 8px 0;
        }

        .aff-dialog .aff-mode {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 3px;
            padding: 4px;
            margin-bottom: var(--aff-section-gap);
            border-radius: 8px;
            background: var(--aff-tint);
        }

        .aff-dialog .aff-mode label {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            border-radius: 5px;
            padding: 8px 5px;
            text-align: center;
            font-weight: 500;
            cursor: pointer;
        }

        .aff-dialog .aff-mode label:has(:checked) {
            background: var(--aff-panel);
            color: var(--aff-link);
            box-shadow: 0 1px 5px rgba(6, 13, 34, .12);
        }

        .aff-dialog .aff-choices {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 6px 10px;
            margin-top: 6px;
        }

        .aff-dialog .aff-check {
            min-height: 32px;
            cursor: pointer;
        }

        .aff-dialog :is([type="checkbox"], [type="radio"]) {
            width: 16px;
            height: 16px;
            flex: none;
            accent-color: var(--aff-link);
            cursor: pointer;
        }

        .aff-dialog :is(select, input[type="number"], textarea) {
            padding-inline: 9px;
            min-width: 0;
            max-width: 100%;
            border: 1px solid rgb(var(--color-gray-500, 173, 192, 210));
            background: var(--aff-panel);
            color: var(--aff-ink);
        }

        .aff-dialog :is(input[type="number"], textarea) {
            padding-block: 7px;
        }

        .aff-dialog select {
            /* WebKit clips the selected text with vertical padding at this height. */
            padding-block: 0;
            cursor: pointer;
        }

        .aff-dialog select,
        .aff-dialog input[type="number"] {
            height: 36px;
        }

        .aff-dialog input[type="number"] {
            padding-inline-start: 12px;
            font-weight: 400;
        }

        .aff-dialog .aff-link {
            color: var(--aff-link);
            padding: 7px var(--aff-link-inset);
            font-size: 13px;
        }

        /* Align link text with the content edges while keeping the full hit area. */
        .aff-dialog section > .aff-restore,
        .aff-dialog :is(.aff-reset, .aff-clear-phrases) {
            flex: none;
            margin-inline-start: calc(-1 * var(--aff-link-inset));
        }

        .aff-dialog .aff-row > .aff-link,
        .aff-dialog .aff-reviewing > .aff-link,
        .aff-dialog :is(.aff-copy-defaults, .aff-go-field, .aff-undo-draft, .aff-dismiss) {
            margin-inline-end: calc(-1 * var(--aff-link-inset));
        }

        .aff-dialog .aff-remove {
            flex: none;
            width: 32px;
            height: 32px;
            padding: 0;
            color: var(--aff-muted);
            font: 400 22px/1 sans-serif;
        }

        .aff-dialog :is(.aff-group, header) > .aff-remove {
            margin-left: auto;
        }

        .aff-dialog .aff-group {
            flex-wrap: wrap;
            gap: 6px;
            margin-block: 8px;
            border-radius: 8px;
            padding: 10px;
            background: var(--aff-tint);
        }

        .aff-dialog .aff-term {
            flex: 1 1 160px;
            min-width: 0;
            gap: 6px;
        }

        .aff-dialog .aff-term :is(select, textarea) {
            width: 100%;
        }

        .aff-dialog .aff-keyword {
            resize: vertical;
            min-height: 36px;
        }

        .aff-dialog :is(.aff-join, .aff-or) {
            font-size: 12px;
            font-weight: 600;
        }

        .aff-dialog .aff-join {
            flex: none;
            color: var(--aff-muted);
            white-space: nowrap;
        }

        .aff-dialog .aff-or {
            color: var(--aff-link);
        }

        .aff-dialog .aff-or::before,
        .aff-dialog .aff-or::after {
            content: "";
            flex: 1;
            height: 1px;
            background: var(--aff-line);
        }

        .aff-dialog footer {
            position: relative;
            border-top: 1px solid var(--aff-line);
            padding-block: var(--aff-section-gap);
        }

        .aff-dialog .aff-preview {
            gap: 3px 8px;
        }

        .aff-dialog .aff-summary {
            grid-column: 1 / -1;
        }

        .aff-dialog .aff-breakdown,
        .aff-dialog .aff-breakdown details {
            margin-block: 0;
            font-size: 13px;
        }

        .aff-dialog :is(.aff-breakdown, .aff-go-field) {
            grid-area: 1 / 2;
        }

        .aff-dialog .aff-breakdown summary {
            margin: 0;
            font-weight: 500;
        }

        .aff-dialog .aff-breakdown > summary {
            display: flex;
            align-items: center;
            gap: 6px;
        }

        .aff-dialog .aff-breakdown > summary::-webkit-details-marker {
            display: none;
        }

        .aff-dialog .aff-breakdown > summary::before {
            content: "";
            border-block: 4px solid transparent;
            border-left: 7px solid currentColor;
        }

        .aff-dialog .aff-breakdown[open] > summary::before {
            transform: rotate(-90deg);
        }

        .aff-dialog .aff-breakdown:not([open]) .aff-results {
            display: none;
        }

        .aff-dialog .aff-results {
            position: absolute;
            inset-inline: 0;
            bottom: calc(100% + 1px);
            /* Fit a single rule count, its total and the disclosure even on a short Feed panel. */
            max-height: min(45dvh, max(96px, var(--aff-results-limit, 100%)));
            padding-block: 6px;
            border-top: 1px solid var(--aff-line);
            background: var(--aff-panel);
            scroll-padding: 10px;
        }

        .aff-dialog :is(.aff-rule-counts, .aff-hits) {
            margin: 0 0 6px;
            padding: 6px 12px;
            list-style: none;
            background: var(--aff-tint);
            border-radius: 6px;
        }

        .aff-dialog .aff-hits {
            margin-top: 6px;
        }

        .aff-dialog .aff-rule-counts li {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            font-variant-numeric: tabular-nums;
        }

        .aff-dialog .aff-rule-counts strong {
            flex: none;
        }

        .aff-dialog .aff-hits li + li {
            padding-top: 6px;
            margin-top: 6px;
            border-top: 1px solid var(--aff-line);
        }

        .aff-dialog .aff-breakdown .aff-reasons {
            margin-top: 8px;
        }

        .aff-dialog .aff-hit-controls {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
            align-items: center;
            justify-items: start;
            gap: 8px;
        }

        .aff-dialog .aff-hit-controls button:first-child {
            justify-self: end;
        }

        .aff-dialog .aff-changes:not(:empty) {
            display: block;
            margin-top: 4px;
            font-weight: 500;
        }

        .aff-dialog .aff-undo-bar {
            background: var(--aff-selected);
            margin-top: 8px;
            border-radius: 6px;
            padding: 4px 12px;
            justify-content: space-between;
        }

        .aff-dialog .aff-undo-draft {
            flex: none;
        }

        .aff-dialog .aff-count {
            color: var(--aff-link);
            font-variant-numeric: tabular-nums;
        }

        .aff-dialog :is(.aff-error, .aff-conflict),
        .aff-dialog .aff-preview:has(.aff-go-field:not([hidden])) .aff-count {
            color: var(--aff-error);
            font-weight: 500;
        }

        .aff-dialog [aria-invalid="true"] {
            border-color: var(--aff-error);
        }

        .aff-dialog .aff-actions {
            margin-top: 12px;
            flex-wrap: wrap;
        }

        .aff-dialog .aff-cancel {
            margin-left: auto;
            background: var(--aff-tint);
        }

        .aff-dialog button:disabled {
            opacity: .48;
            cursor: not-allowed;
        }

        @media (max-width: 560px) {
            .aff-dialog {
                --aff-inset: 16px;
                --aff-link-inset: 6px;
                width: calc(100vw - 20px);
                max-height: calc(100dvh - 20px);
            }

            .aff-dialog .aff-tabs {
                justify-content: space-between;
                gap: 6px;
                font-size: 13px;
            }

            .aff-dialog .aff-scope {
                justify-content: space-between;
            }

            .aff-dialog .aff-scope:has(.aff-copy-defaults),
            .aff-dialog .aff-disabled {
                row-gap: 8px;
            }

            .aff-dialog .aff-disabled select {
                width: 100%;
            }

            .aff-dialog .aff-scope:has(.aff-copy-defaults) span {
                order: 1;
                flex-basis: 100%;
            }

            .aff-dialog .aff-shared {
                padding: 12px;
            }

            .aff-dialog .aff-shared h3 {
                font-size: 14px;
            }

            .aff-dialog .aff-edit-defaults {
                grid-row: 1;
            }

            .aff-dialog .aff-shared > div {
                grid-column: 1 / -1;
            }

            .aff-dialog .aff-choices {
                grid-template-columns: repeat(2, 1fr);
            }

            .aff-dialog .aff-feed-row,
            .aff-dialog label.aff-row {
                grid-template-columns: minmax(0, 1fr) auto;
                gap: 4px;
                font-size: 13px;
            }

            .aff-dialog .aff-feed-actions {
                grid-column: 1 / -1;
            }

            .aff-dialog .aff-row > .aff-link,
            .aff-dialog .aff-copy-defaults {
                outline-offset: -2px;
            }

            .aff-dialog .aff-feed-row + .aff-feed-row {
                border-top: 1px solid var(--aff-line);
                padding-top: 8px;
            }

            .aff-dialog .aff-feed-mode,
            .aff-dialog input[type="number"] {
                width: 104px;
            }

            .aff-dialog .aff-preview {
                grid-template-columns: minmax(0, 1fr);
            }

            .aff-dialog :is(.aff-breakdown, .aff-go-field) {
                grid-area: auto;
                justify-self: start;
            }

            .aff-dialog .aff-breakdown summary {
                padding-block: 4px;
            }

            .aff-dialog .aff-go-field {
                margin-inline: calc(-1 * var(--aff-link-inset)) 0;
            }

            .aff-dialog .aff-actions {
                justify-content: flex-end;
                gap: 4px;
            }

            .aff-dialog header:has(.aff-stop-search:not([hidden])) {
                flex-wrap: wrap;
            }

            .aff-dialog .aff-stop-search {
                order: 1;
                flex-basis: 100%;
            }

            .aff-dialog .aff-compare {
                display: block;
            }

            .aff-compare dd {
                padding-top: 0;
                border: 0;
            }

            .aff-dialog .aff-mode label {
                font-size: 13px;
                gap: 5px;
            }

            .aff-dialog .aff-actions button {
                padding-inline: 8px;
            }

            .aff-dialog .aff-primary {
                min-width: 72px;
            }

            .aff-dialog .aff-term {
                flex-basis: 100%;
            }

            .aff-dialog .aff-check,
            .aff-dialog button {
                min-height: 36px;
            }
        }

        @media (max-width: 420px) {
            .aff-dialog :is(.aff-phrases, .aff-reset-row) {
                flex-direction: column;
                align-items: flex-start;
                gap: 0;
            }

            .aff-dialog :is(.aff-reset, .aff-clear-phrases) {
                margin-top: -8px;
            }
        }

        @media (max-width: 360px) {
            .aff-dialog .aff-tabs {
                font-size: 12px;
                gap: 4px;
            }

            .aff-dialog .aff-actions button {
                font-size: 13px;
            }
        }

        @media (max-height: 740px) {
            .aff-dialog {
                --aff-section-gap: 12px;
            }
        }

        @media (max-height: 500px) {
            .aff-dialog[open] {
                display: block;
                overflow-y: auto;
                scroll-padding: 14px;
            }
        }
    `;

    const editorTemplates = `
        <template id="editor">
            <dialog class="aff-ui aff-dialog" aria-labelledby="aff-title">
                <header data-ref="header">
                    <div class="aff-title">
                        <h2 id="aff-title">Activity filters</h2>
                        <div class="aff-hint" data-ref="subtitle"></div>
                    </div>
                    <button type="button" class="aff-stop-search" data-ref="stop">Stop search</button>
                    <button type="button" class="aff-remove" data-ref="close" title="Close filters" aria-label="Close filters">×</button>
                </header>
                <div class="aff-tabs" role="tablist" aria-label="Settings" data-ref="tabs">
                    <button type="button" role="tab" data-page="filters" aria-controls="aff-panel">Feed</button>
                    <button type="button" role="tab" data-page="defaults" aria-controls="aff-panel">Defaults</button>
                    <button type="button" role="tab" data-page="preferences" aria-controls="aff-panel">Preferences</button>
                    <button type="button" role="tab" data-page="transfer" aria-controls="aff-panel">Import &amp; export</button>
                </div>
                <div class="aff-reviewing" data-ref="reviewing">
                    <strong data-ref="reviewText"></strong>
                    <button type="button" class="aff-link" data-ref="back">Back to review</button>
                </div>
                <div class="aff-notice" data-ref="banner">
                    <span data-ref="noticeText"></span>
                    <button type="button" class="aff-link aff-restore" data-ref="restore">Review recovery copy</button>
                    <button type="button" class="aff-link aff-remove-blank-keywords" data-ref="removeBlanks">Remove blank keywords</button>
                    <button type="button" class="aff-link aff-dismiss" data-ref="dismiss">Dismiss</button>
                </div>
                <div class="aff-workspace" data-ref="workspace">
                    <div class="aff-body" id="aff-panel" role="tabpanel" data-ref="body"></div>
                </div>
                <footer>
                    <div role="alert" class="aff-conflict" data-ref="conflict"></div>
                    <div role="alert" class="aff-error" data-ref="error"></div>
                    <div class="aff-preview" data-ref="preview">
                        <strong class="aff-count" role="status" data-ref="count"></strong>
                        <span class="aff-summary" id="aff-summary" data-ref="summary"></span>
                        <button type="button" class="aff-link aff-go-field" data-ref="fix">Go to field</button>
                    </div>
                    <span class="aff-changes" data-ref="changes"></span>
                    <div class="aff-undo-bar" data-ref="undoBar">
                        <span role="status" data-ref="undoText"></span>
                        <button type="button" class="aff-link aff-undo-draft" data-ref="undo">Undo</button>
                    </div>
                    <div class="aff-actions">
                        <button type="button" class="aff-cancel" data-ref="cancel">Discard changes</button>
                        <button type="button" class="aff-primary" data-ref="apply">Apply</button>
                    </div>
                </footer>
            </dialog>
        </template>

        <template id="reset">
            <div class="aff-reset-row">
                <button type="button" class="aff-link aff-reset" data-ref="reset" aria-describedby="aff-reset-scope">Reset filters</button>
                <span class="aff-hint" id="aff-reset-scope" data-ref="scope"></span>
            </div>
        </template>

        <template id="breakdown">
            <details class="aff-breakdown" hidden>
                <summary data-ref="heading">Matches by rule</summary>
                <div class="aff-results" data-ref="results">
                    <ol class="aff-rule-counts" data-ref="counts"></ol>
                    <div class="aff-hint" data-ref="total"></div>
                    <details class="aff-reasons" data-ref="reasons">
                        <summary data-ref="why">Why this matched</summary>
                        <ul class="aff-hits" data-ref="list"></ul>
                        <div class="aff-hit-controls" data-ref="controls">
                            <button type="button" class="aff-link" data-ref="previous" title="Previous matches" aria-label="Previous matches">Previous</button>
                            <span role="status" data-ref="range"></span>
                            <button type="button" class="aff-link" data-ref="next" title="Next matches" aria-label="Next matches">Next</button>
                        </div>
                    </details>
                </div>
            </details>
        </template>

        <template id="feed-scope">
            <div class="aff-scope">
                <span data-ref="description"></span>
                <div class="aff-shared" data-ref="shared">
                    <h3>Shared defaults</h3>
                    <div data-ref="scope"></div>
                    <button type="button" class="aff-link aff-edit-defaults" data-ref="edit">Edit defaults</button>
                </div>
            </div>
        </template>

        <template id="preferences">
            <section data-ref="feeds">
                <h3>Feed preferences</h3>
                <p>Edit shared rules in Defaults. Custom reopens a feed’s own rules or starts with a copy. Disabled stops filtering and automatic loading.</p>
            </section>
            <section>
                <label class="aff-row">Minimum visible activities<input type="number" min="1" step="1" data-ref="target"></label>
                <p>Applies to all enabled feeds. The first page counts all visible activities. Load More counts only new ones.</p>
            </section>
        </template>

        <template id="feed-row">
            <div class="aff-feed-row">
                <span data-ref="name"></span>
                <div class="aff-feed-actions" data-ref="tools">
                    <button type="button" class="aff-link aff-edit-feed" data-ref="edit">Edit</button>
                </div>
            </div>
        </template>

        <template id="reload">
            <button type="button" class="aff-link aff-reload">Discard draft &amp; reload</button>
        </template>

        <template id="warning">
            <p class="aff-warning"></p>
        </template>

        <template id="defaults-scope">
            <div class="aff-scope"></div>
        </template>

        <template id="feed-controls">
            <select class="aff-feed-mode" data-ref="control"></select>
            <button type="button" class="aff-link aff-copy-defaults" data-ref="copy">Copy defaults</button>
        </template>

        <template id="match-count">
            <li><span data-ref="label"></span> <strong data-ref="count"></strong></li>
        </template>

        <template id="match-example">
            <li>
                <strong data-ref="title"><bdi data-ref="snippet"></bdi></strong>
                <div class="aff-hint" data-ref="labels"></div>
            </li>
        </template>
    `;

    const ruleTemplates = `
        <template id="rules">
            <div class="aff-rules">
                <div class="aff-mode" data-ref="mode">
                    <label><input type="radio" name="aff-mode" value="hide">Hide matching</label>
                    <label><input type="radio" name="aff-mode" value="only">Only show matching</label>
                </div>
                <section>
                    <div class="aff-row">
                        <h3>Standalone rules</h3>
                        <span class="aff-hint">Match any</span>
                    </div>
                    <div>
                        <div class="aff-choices" data-ref="choices"></div>
                        <p class="aff-phrases" data-ref="inactive">
                            <button type="button" class="aff-link aff-clear-phrases" data-ref="clear" aria-describedby="aff-phrases-hint">Clear saved phrases</button>
                            <span id="aff-phrases-hint">Inactive phrases stay in settings and backups until cleared.</span>
                        </p>
                    </div>
                </section>
                <section>
                    <div class="aff-row">
                        <h3>Combinations</h3>
                        <button type="button" class="aff-link" data-ref="addGroup">+ Add group</button>
                    </div>
                    <div>
                        <div class="aff-groups" data-ref="combinations"></div>
                        <div class="aff-rule-warnings" role="status" data-ref="warnings"></div>
                    </div>
                </section>
            </div>
        </template>

        <template id="keywords">
            <section>
                <div class="aff-row">
                    <h3>Keywords</h3>
                    <button type="button" class="aff-link aff-add-phrase" data-ref="addPhrase">+ Add phrase</button>
                </div>
                <div>
                    <p>All keyword rules and groups here share this list. Turning them off keeps phrases in settings and backups.</p>
                    <div class="aff-groups" data-ref="keywords"></div>
                    <label class="aff-check"><input type="checkbox" data-ref="caseSensitive">Match case</label>
                </div>
            </section>
        </template>

        <template id="rule-choice">
            <label class="aff-check"><input type="checkbox" data-ref="input"></label>
        </template>

        <template id="rule-alternative">
            <div>
                <div class="aff-or" data-ref="separator">OR</div>
                <div class="aff-group" data-ref="row">
                    <button type="button" class="aff-link" data-ref="add">+ AND</button>
                    <button type="button" class="aff-remove" data-ref="remove">×</button>
                </div>
            </div>
        </template>

        <template id="rule-term">
            <span class="aff-term">
                <span class="aff-join" data-ref="join">AND</span>
                <button type="button" class="aff-remove" data-ref="remove">×</button>
            </span>
        </template>

        <template id="rule-condition">
            <select></select>
        </template>

        <template id="rule-keyword">
            <textarea class="aff-keyword"></textarea>
        </template>
    `;

    function validateConfig(config) {
        const errors = [];
        const { remove, options, runOn } = config ?? {};

        function checkBooleans(section, values, names) {
            for (const name of names) {
                if (typeof values?.[name] !== 'boolean') {
                    errors.push(`${section}.${name} should be a boolean`);
                }
            }
        }

        function checkStrings(path, groups, allowed) {
            if (!Array.isArray(groups)) {
                errors.push(`${path} should be an array`);

                return;
            }

            const values = groups.flat();

            if (values.some(item => typeof item !== 'string')) {
                errors.push(`${path} should only contain strings`);
            } else if (allowed && values.some(name => !allowed.includes(name))) {
                errors.push(`${path} should only contain: ${allowed.join(', ')}`);
            }
        }

        if (!validTargetLoadCount(options?.targetLoadCount)) {
            errors.push('options.targetLoadCount should be a positive non-zero integer');
        }

        checkStrings('remove.containsStrings', remove?.containsStrings);
        checkStrings('options.linkedConditions', options?.linkedConditions, conditionNames);
        checkBooleans('remove', remove, Object.keys(booleanConditions));
        checkBooleans('options', options, ['caseSensitive', 'reverseConditions']);
        checkBooleans('runOn', runOn, feedNames);

        if (errors.length) {
            throw new Error(`Check the 1.x configuration. ${errors.join(', ')}.`);
        }
    }

    function asGroup(value) {
        return Array.isArray(value) ? [...new Set(value)] : [value];
    }

    function legacyGroups({ remove, options, linkedNames }, warnings) {
        const linked = options.linkedConditions;
        let groups = [];

        if (linkedNames.size) {
            groups = linked.some(Array.isArray) ? linked.map(asGroup) : [[...linkedNames]];
        }

        if (linked.some(item => Array.isArray(item) && !item.length)) {
            warnings.push(linkedNames.size
                ? 'An empty linked alternative matches every activity.'
                : 'Empty linked groups have no effect on their own.');
        }

        for (const name of conditionNames) {
            const enabled = name === 'containsStrings' ? remove[name].flat().length > 0 : remove[name];

            if (enabled && !linkedNames.has(name)) {
                groups.push([name]);
            }
        }

        return groups;
    }

    function legacyKeywords(values, groups, warnings) {
        const keywords = values.map(value => asGroup(value).filter(term => term.length));
        const emptyAlternative = keywords.some(group => !group.length);

        if (keywords.length && !emptyAlternative) {
            return keywords;
        }

        if (!usesKeywords(groups)) {
            if (emptyAlternative) {
                warnings.push('Empty keyword groups have no effect on their own.');
            }

            return [];
        }

        warnings.push(emptyAlternative
            ? 'An empty keyword alternative matches every activity.'
            : 'The linked keyword condition has no terms and never matches.');

        for (const group of groups) {
            const index = group.indexOf('containsStrings');

            if (index !== -1) {
                group[index] = emptyAlternative ? 'always' : 'never';
            }
        }

        return keywords.filter(group => group.length);
    }

    function normalizeLegacy(source, oldImages) {
        checkFields(source, 'config', ['remove', 'options', 'runOn']);
        checkFields(source.options, 'options', ['caseSensitive', 'reverseConditions', 'linkedConditions', 'targetLoadCount']);
        checkFields(source.remove, 'remove', conditionNames.filter(name => !oldImages || name !== 'gifs'));

        const hasGuest = Object.hasOwn(source.runOn ?? {}, 'guestHome');

        checkFields(source.runOn, 'runOn', feedNames.filter(name => hasGuest || !oldImages || name !== 'guestHome'));
        const normalized = {
            remove: { gifs: false, ...source.remove },
            options: source.options,
            runOn: { guestHome: false, ...source.runOn },
        };

        validateConfig(normalized);
        const linkedNames = new Set(normalized.options.linkedConditions.flat());

        if (oldImages && linkedNames.has('gifs')) {
            throw new Error('options.linkedConditions references GIFs before 1.8.3. Check the script version.');
        }

        return { ...normalized, linkedNames };
    }

    function convertSettings(config, oldImages) {
        const { options, remove, runOn } = config;
        const settings = defaultSettings();
        const warnings = [];
        const groups = legacyGroups(config, warnings);
        const keywords = legacyKeywords(remove.containsStrings, groups, warnings);

        if (oldImages && groups.some(group => group.includes('images'))) {
            warnings.push('Images included GIFs before 1.8.3. Each image rule also has a GIF alternative.');
        }

        settings.targetLoadCount = options.targetLoadCount;
        settings.shared = {
            mode: options.reverseConditions ? 'only' : 'hide',
            caseSensitive: options.caseSensitive,
            keywords,
            groups: groups.flatMap((group) => {
                if (!group.length) {
                    return [['always']];
                }

                if (oldImages && group.includes('images')) {
                    return [group, group.map(name => name === 'images' ? 'gifs' : name)];
                }

                return [group];
            }),
        };

        for (const name of feedNames) {
            settings.feeds[name].mode = runOn[name] ? 'default' : 'disabled';
        }

        validateSettings(settings, { allowBlankKeywords: true });

        return { settings, warnings };
    }

    function convertLegacy(source, version) {
        if (typeof version !== 'string' || !/^1\.8(?:\.[0-6])?$/.test(version)) {
            throw new Error('Unsupported script version. Use settings from 1.8 through 1.8.6.');
        }

        const oldImages = ['1.8', '1.8.0', '1.8.1', '1.8.2'].includes(version);
        const config = normalizeLegacy(source, oldImages);

        return { ...convertSettings(config, oldImages), original: copySettings(source) };
    }

    function reviewLegacy(source, version) {
        if (version) {
            return { label: version + ' settings', ...convertLegacy(source, version) };
        }

        const oldImages = !Object.hasOwn(source.remove ?? {}, 'gifs');
        const config = normalizeLegacy(source, oldImages);
        const original = copySettings(source);
        const { remove, linkedNames } = config;
        const images = remove.images || linkedNames.has('images');
        const gifs = remove.gifs || linkedNames.has('gifs');

        function alternative(includeGifs) {
            return { label: '1.x settings without a version', ...convertSettings(config, includeGifs), original };
        }

        if (!images || gifs) {
            return alternative(oldImages);
        }

        return { withGifs: alternative(true), separate: alternative(false) };
    }

    const escapes = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', 0: '\0' };

    function parseLegacy(source) {
        return parseSource(source, false);
    }

    function parseBackup(source) {
        return parseSource(source, true);
    }

    function parseSource(source, backup) {
        try {
            if (typeof source !== 'string') {
                throw new Error('Choose a local text file or paste your settings.');
            }

            if (backup) {
                // JSON.parse checks syntax but silently collapses duplicate keys.
                try {
                    JSON.parse(source);
                } catch {
                    throw new Error('Invalid settings JSON. Choose the original backup exported by Filters.');
                }
            }

            return readConfig(source, backup);
        } finally {
            // Rollup can drop a direct /^$/.test('') and leave pasted text in RegExp.input.
            RegExp.prototype.test.call(/^$/, '');
        }
    }

    function readConfig(source, backup) {
        let position = 0;
        let version = null;
        let userscript = false;
        const maxDepth = backup ? 6 : 4;

        function fail(message) {
            const breaks = source.slice(0, position).match(/\r\n|[\n\r\u2028\u2029]/g);

            throw new Error(`Line ${1 + (breaks?.length ?? 0)}. ${message}`);
        }

        function take(pattern) {
            pattern.lastIndex = position;

            const token = pattern.exec(source)?.[0] ?? '';

            position += token.length;

            return token;
        }

        function skip(header = false) {
            while (position < source.length) {
                take(/\s+/y);

                if (source.startsWith('/*', position)) {
                    const end = source.indexOf('*/', position + 2);

                    if (end < 0) {
                        fail('Close the block comment with */.');
                    }

                    position = end + 2;
                    continue;
                }

                const comment = take(/\/\/.*/y);

                if (!comment) {
                    return;
                }

                if (header && /^\/\/\s*==UserScript==\s*$/.test(comment)) {
                    userscript = true;
                }

                if (header && /^\/\/\s*@version\b/.test(comment)) {
                    const value = comment.match(/^\/\/\s*@version\s+(\d+(?:\.\d+)*)\s*$/)?.[1];

                    if (!value || version !== null) {
                        fail('Use a single numeric @version from your original script.');
                    }

                    version = value;
                }
            }
        }

        function accept(character) {
            skip();

            if (source[position] !== character) {
                return false;
            }

            position++;

            return true;
        }

        function readEscape() {
            if (take(/\r\n|[\n\r\u2028\u2029]/y)) {
                return '';
            }

            const escaped = source[position++];

            if (escaped === 'x' || escaped === 'u') {
                const hex = escaped === 'x' ? take(/[\da-f]{2}/iy) : take(/\{[\da-f]+\}|[\da-f]{4}/iy);
                const point = parseInt(hex.replace(/[{}]/g, ''), 16);

                if (!hex || point > 0x10ffff) {
                    fail('Use a valid escape such as \\x41, \\u0041 or \\u{1F600}.');
                }

                return String.fromCodePoint(point);
            }

            if (/[1-9]/.test(escaped) || (escaped === '0' && /\d/.test(source[position]))) {
                fail('Replace the numeric escape with a Unicode escape.');
            }

            return escapes[escaped] ?? escaped;
        }

        function readString() {
            const quote = source[position++];
            let value = '';

            while (position < source.length) {
                const char = source[position++];

                if (char === quote) {
                    return value;
                }

                if (quote !== '`' && /[\r\n]/.test(char)) {
                    fail('Close the quoted string before the line break.');
                }

                value += char === '\\' ? readEscape() : char;
            }

            fail('Close the quoted string.');
        }

        function quoted() {
            return source[position] === '"' || source[position] === "'";
        }

        function readKey(object) {
            const key = quoted() ? readString() : take(/[a-z_$][\w$]*/iy);

            if (!key || !accept(':')) {
                fail('Use a plain field name followed by a colon. Remove computed keys, methods and spreads.');
            }

            if (['__proto__', 'prototype', 'constructor'].includes(key) || Object.hasOwn(object, key)) {
                fail('Remove the duplicate or unsafe field.');
            }

            return key;
        }

        function readValue(depth) {
            skip();

            if (backup && take(/null\b/y)) {
                return null;
            }

            if (quoted()) {
                return readString();
            }

            const literal = take(/true\b|false\b|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y);

            if (literal) {
                const value = JSON.parse(literal);

                if (typeof value === 'number' && !Number.isFinite(value)) {
                    fail('Use a finite number.');
                }

                return value;
            }

            const array = accept('[');

            if (!array && !accept('{')) {
                fail('Use only literal values. Quote text with single or double quotes and remove expressions.');
            }

            if (depth >= maxDepth) {
                fail('Remove extra nesting. Use at most two levels of keyword or condition arrays.');
            }

            const result = array ? [] : Object.create(null);
            const end = array ? ']' : '}';

            while (!accept(end)) {
                if (array) {
                    result.push(readValue(depth + 1));
                } else {
                    const key = readKey(result);

                    result[key] = readValue(depth + 1);
                }

                if (accept(end)) {
                    break;
                }

                if (!accept(',')) {
                    fail(`Separate literal values with commas or close the group with ${end}.`);
                }
            }

            return result;
        }

        function isKnownConfigRead(recent) {
            skip();

            const next = source[position];
            const previous = recent.at(-1);
            const before = recent.at(-2);

            if (previous === '(') {
                if (next === ',') {
                    return ['legacyGroups', 'convertLegacy'].includes(before);
                }

                const readers = ['constructor', 'ActivityHandler', 'ConfigValidator', 'createFilter', 'validateConfig', 'initializeApp'];

                return next === ')' && readers.includes(before);
            }

            if (previous === ',') {
                const call = recent.slice(recent.lastIndexOf('(') - 1).join('');

                if (next === ')') {
                    return [
                        'constructor(activityHandler,uiHandler,',
                        'MainApp(activityHandler,uiHandler,',
                        'initializeApp(window,',
                        'watchFeed(window,',
                    ].includes(call);
                }

                return (call === 'isAllowed(path,' && take(/\.runOn\s*\)/y))
                    || (call === 'FeedLoader(feed,' && take(/\.options\.targetLoadCount\s*,/y));
            }

            if (previous === '.' && before === 'this') {
                return take(/=\s*config\s*;|(?:\.\w+|\[\w+\])*\s*(?:[;)]|&&(?!=)|\|\|(?!=))/y);
            }

            if (previous === '=' && before === '}') {
                const binding = recent.join('');

                return (binding === 'const{options,remove,runOn}=' && next === ';')
                    || (binding === 'const{remove,options,runOn}=' && take(/\?\?\s*\{\s*\}\s*;/y));
            }

            if (previous === '{' && before === 'const') {
                return take(/,\s*oldImages\s*\}\s*=\s*normalizeLegacy\s*\(/y);
            }

            return previous === '{' && before === 'return' && next === ':';
        }

        function checkRemainder() {
            const destructuringPrefixTokens = 9;
            const recent = [];

            while (position < source.length) {
                skip();

                let token;

                if (quoted() || source[position] === '`') {
                    const template = source[position] === '`';
                    const value = readString();

                    if (template && value.includes('${') && /\bconfig\b/.test(value)) {
                        fail('Customized template. Paste just the original config object.');
                    }
                } else {
                    token = take(/[a-z_$][\w$]*|./isy);

                    if ((token === 'config' && !isKnownConfigRead(recent)) || (token === '\\' && source[position] === 'u')) {
                        fail('Unsupported older or customized script. Paste just one original 1.8–1.8.6 config object.');
                    }
                }

                recent.push(token ?? 'string');

                if (recent.length > destructuringPrefixTokens) {
                    recent.shift();
                }
            }
        }

        if (backup) {
            skip();

            if (source[position] !== '{') {
                fail('Use a JSON settings object exported by Filters.');
            }

            return readValue(0);
        }

        skip(true);

        const wrapped = take(/\(\s*function\s*\(\s*\)\s*\{\s*(?:'use strict'|"use strict")\s*;/y);

        skip();

        const bare = source[position] === '{';

        if (!bare) {
            take(/export\b/y);
            skip();

            const declaration = take(/(?:const|let|var)\b/y);

            skip();

            if (!declaration || !take(/config\b/y) || !accept('=')) {
                fail('Unsupported or customized script. Paste the original 1.8–1.8.6 config declaration or object.');
            }
        }

        skip();

        if (source[position] !== '{') {
            fail('Use a plain object for config, starting with {.');
        }

        const config = readValue(0);
        const terminated = accept(';');

        skip();

        if (position < source.length) {
            if (bare || !terminated || (!userscript && !wrapped && !version)) {
                fail('Paste one literal config object or declaration without extra expressions.');
            }

            checkRemainder();
        }

        return { config, version };
    }

    function exportPreferences(settings) {
        validateSettings(settings, { allowBlankKeywords: true });

        return JSON.stringify(settings, null, 4) + '\n';
    }

    function readBackup(settings) {
        if (hasFutureSchema(settings)) {
            throw new Error('Install a newer script to restore this backup.');
        }

        validateSettings(settings, { allowBlankKeywords: true });

        return { label: '2.0 backup', settings, warnings: [] };
    }

    function readPreferences(source, requireJson = false) {
        if (!source.trim()) {
            throw new Error('Line 1. This copy is empty. Choose a saved file or configure filters manually.');
        }

        if (requireJson || source.trimStart().startsWith('{')) {
            let value;

            try {
                value = parseBackup(source);
            } catch (problem) {
                if (requireJson) {
                    throw problem;
                }
            }

            if (value) {
                return Object.hasOwn(value, 'schemaVersion') || Object.hasOwn(value, 'shared')
                    ? readBackup(value)
                    : reviewLegacy(value);
            }
        }

        const { config, version } = parseLegacy(source);

        return reviewLegacy(config, version);
    }

    const frameHtml = `
        <!doctype html>
        <html lang="en" data-theme="{{theme}}">
            <head>
                \x3cmeta charset="utf-8">
                \x3cmeta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-{{nonce}}'; style-src 'nonce-{{nonce}}'; base-uri 'none'; form-action 'none'">
                <style nonce="{{nonce}}">{{styles}}</style>
            </head>
            <body>
                <textarea disabled spellcheck="false" autocomplete="off" aria-label="Paste settings" placeholder="Paste your settings here"></textarea>
                \x3cscript nonce="{{nonce}}">{{script}}\x3c/script>
            </body>
        </html>
    `;

    const frameScript = `
        const token = document.currentScript.nonce;

        function connect(event) {
            if (event.data !== token || !event.ports.length) {
                return;
            }

            window.removeEventListener('message', connect);
            const port = event.ports[0];
            const input = document.querySelector('textarea');

            input.onbeforeinput = event => event.preventDefault();
            window.addEventListener('paste', (event) => {
                event.preventDefault();
                port.postMessage({ text: event.clipboardData.getData('text/plain') });
                port.close();
            }, { once: true });

            window.onkeydown = (event) => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    port.postMessage({ close: true });
                }
            };

            // The frame still receives paste when a tap moves focus from the field to its document.
            function updateFocus() {
                input.classList.toggle('focused', document.hasFocus());
            }

            window.addEventListener('focus', updateFocus, true);
            window.addEventListener('blur', updateFocus, true);
            input.disabled = false;
            input.focus();
            updateFocus();
            port.postMessage({ ready: true });
        }

        window.addEventListener('message', connect);
    `;

    const frameStyles = `
        html,
        body {
            margin: 0;
            height: 100%;
        }

        html {
            color-scheme: light;
            --focus: #08669e;
        }

        html[data-theme="dark"] {
            color-scheme: dark;
            --focus: #7cd0ff;
        }

        textarea {
            display: block;
            box-sizing: border-box;
            width: 100%;
            height: 100%;
            margin: 0;
            padding: 10px;
            resize: none;
            border: 1px solid GrayText;
            border-radius: 6px;
            background: transparent;
            color: CanvasText;
            font: 14px/1.4 sans-serif;
        }

        textarea::placeholder {
            color: inherit;
            opacity: .72;
        }

        textarea:focus,
        textarea.focused {
            outline: 2px solid var(--focus);
            outline-offset: -2px;
        }
    `;

    const hostStyles = `
        iframe {
            display: block;
            width: 100%;
            height: 68px;
            border: 0;
        }
    `;

    // A paste event crosses a shadow boundary. Give it a separate, opaque document
    // and return plain text on a one-use port that page listeners cannot see.
    const pasteDocument = frameHtml.replace('{{styles}}', () => frameStyles).replace('{{script}}', () => frameScript);

    function openPaste(host, { read, close, unavailable }) {
        const document = host.ownerDocument;
        const window = document.defaultView;
        const frame = document.createElement('iframe');
        const channel = new window.MessageChannel();
        const token = Array.from(window.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
        const theme = host.closest('.site-theme-dark') ? 'dark' : 'light';
        const shadow = host.attachShadow({ mode: 'closed' });

        frame.title = 'Paste settings privately';
        frame.setAttribute('sandbox', 'allow-scripts');
        frame.srcdoc = pasteDocument.replaceAll('{{nonce}}', token).replace('{{theme}}', theme);
        addStyles(document, hostStyles, shadow);

        channel.port1.onmessage = ({ data }) => {
            if (data.ready) {
                window.clearTimeout(timeout);
            } else if (data.close) {
                close();
            } else {
                read(data.text);
            }
        };

        frame.onload = () => {
            frame.onload = null;

            try {
                frame.focus();
                // Opaque sandbox origins require "*". Send only the handshake to this frame.
                frame.contentWindow.postMessage(token, '*', [channel.port2]);
            } catch {
                unavailable();
            }
        };

        shadow.append(frame);
        const timeout = window.setTimeout(unavailable, 4000);

        return () => {
            window.clearTimeout(timeout);
            channel.port1.close();
            frame.onload = null;
            host.remove();
        };
    }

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

    function compare({ view }, draft, saved, recovery) {
        const { root, summary, list } = view('review-comparison');
        let changed = false;

        function row(name, value, before) {
            const { term, description, previous } = view('review-row');

            term.textContent = name;
            description.prepend(value);

            if (saved && value !== before) {
                changed = true;
                previous.textContent = 'Saved · ' + before;
            } else {
                previous.remove();
            }

            list.append(term, description);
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

        if (saved) {
            summary.textContent = changed ? 'Changed values show the saved version below.' : 'These match your saved preferences.';
        } else if (recovery) {
            return list;
        }

        return root;
    }

    function reviewIssue({ ui, problem, focusProblem, clearBlankKeywords }, blankKeywords) {
        const { root, fix, blankHelp, clear } = ui.view('review-issue');
        const message = problem?.message ?? 'A keyword contains only whitespace.';

        root.prepend('Incomplete draft. ' + message);

        if (problem?.field) {
            fix.onclick = () => focusProblem(problem);
        } else {
            fix.remove();
        }

        if (blankKeywords) {
            clear.onclick = clearBlankKeywords;
        } else {
            blankHelp.remove();
            clear.remove();
        }

        return root;
    }

    function showReview(options, saved) {
        const { ui, container, draft, review, problem, showPage, discardReview } = options;
        const { root, title, recoveryHelp, linked, details, defaults, preferences, discard } = ui.view('review');
        const { original, warnings, recovery } = review;
        const blankKeywords = hasBlankKeywords(draft);

        title.textContent = 'Review ' + review.label;
        defaults.onclick = () => showPage('defaults');
        preferences.onclick = () => showPage('preferences');
        discard.onclick = discardReview;

        if (recovery) {
            discard.textContent = 'Discard review';

            if (!saved) {
                recoveryHelp.textContent = 'This is the last working copy kept by your userscript manager.';
            }
        } else {
            recoveryHelp.remove();
        }

        for (const message of warnings) {
            const warning = ui.view('warning').root;

            warning.textContent = message;
            linked.before(warning);
        }

        if (!original?.options.linkedConditions.flat().length) {
            linked.remove();
        }

        if (problem || blankKeywords) {
            details.before(reviewIssue(options, blankKeywords));
        }

        if (!problem) {
            details.before(compare(ui, draft, saved, recovery));
        }

        if (original) {
            for (const [name, values] of Object.entries(original)) {
                const { heading, fields } = ui.view('original-settings');
                const lines = Object.entries(values).map(([field, value]) => `${field} = ${JSON.stringify(value)}`);

                heading.textContent = name;
                fields.textContent = lines.join('\n');
                details.append(heading, fields);
            }
        } else {
            details.remove();
        }

        container.append(root);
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

    function renderTransfer(options, saved) {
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

    const transferTemplates = `
        <template id="transfer">
            <section>
                <h3>Import 1.x settings or restore a backup</h3>
                <p>Choose a 1.8–1.8.6 script, text file or 2.0 JSON backup. You can also paste the script or its config. Review your copy locally before applying.</p>
                <div class="aff-tools" data-ref="tools">
                    <button type="button" class="aff-file" data-ref="file">Choose file</button>
                    <button type="button" class="aff-paste" data-ref="paste">Paste text</button>
                </div>
                <div class="aff-source" data-ref="target"></div>
                <div class="aff-error" role="alert" tabindex="-1" data-ref="error"></div>
                <details>
                    <summary>No backup of your edited script?</summary>
                    <p>Check your manager backups or another browser, profile or device that still has the edited script. Save it before it updates. A fresh download contains only defaults and cannot recover your edits. If no copy survives, choose Defaults to rebuild your shared rules.</p>
                </details>
            </section>
            <section>
                <h3>Export preferences</h3>
                <p data-ref="exportHelp">Save a JSON copy of the last applied settings, including inactive custom rules.</p>
                <button type="button" class="aff-export" data-ref="backup">Download saved backup</button>
            </section>
            <section data-ref="previous">
                <h3>Previous settings</h3>
                <p data-ref="restoreHelp">Compare your saved settings with the copy from before your last change.</p>
                <button type="button" class="aff-link aff-restore" data-ref="restore">Review previous settings</button>
            </section>
        </template>

        <template id="paste-host">
            <div class="aff-paste-host"></div>
        </template>

        <template id="image-choice">
            <h3>Did Images also match GIFs?</h3>
            <p>No version was found. Versions 1.8 through 1.8.2 included GIFs. From 1.8.3, GIFs were separate.</p>
            <div class="aff-tools">
                <button type="button" class="aff-include" data-ref="include">Include GIFs</button>
                <button type="button" data-ref="separate">Keep separate</button>
                <button type="button" class="aff-another-file" data-ref="another">Choose another file</button>
                <button type="button" class="aff-back" data-ref="back">Back</button>
            </div>
        </template>

        <template id="review">
            <section class="aff-review">
                <h3 tabindex="-1" data-ref="title"></h3>
                <p data-ref="recoveryHelp">These are the settings from before your last saved change.</p>
                <p data-ref="linked">Linked conditions replace their individual switches, even when those switches were off.</p>
                <details data-ref="details">
                    <summary>Original 1.x settings</summary>
                </details>
                <p>Apply to all feeds saves this draft. Discard changes closes the editor without saving.</p>
                <div class="aff-tools">
                    <button type="button" class="aff-link" data-ref="defaults">Edit defaults</button>
                    <button type="button" class="aff-link" data-ref="preferences">Edit preferences</button>
                    <button type="button" class="aff-link aff-discard" data-ref="discard">Start over</button>
                </div>
            </section>
        </template>

        <template id="review-issue">
            <div class="aff-warning">
                <button type="button" class="aff-link aff-fix-field" data-ref="fix">Go to field</button>
                <p data-ref="blankHelp">Removing blank keywords also clears them from inactive lists. If a list has no phrases left, its keyword rules are removed.</p>
                <button type="button" class="aff-link aff-remove-blank-keywords" data-ref="clear">Remove blank keywords</button>
            </div>
        </template>

        <template id="review-comparison">
            <div>
                <p data-ref="summary">No saved settings to replace.</p>
                <dl class="aff-compare" data-ref="list"></dl>
            </div>
        </template>

        <template id="review-row">
            <dt data-ref="term"></dt>
            <dd data-ref="description"><span class="aff-before" data-ref="previous"></span></dd>
        </template>

        <template id="original-settings">
            <strong data-ref="heading"></strong>
            <p data-ref="fields"></p>
        </template>
    `;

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

    function createFilterControls({ view }, { onOpen, onPause, banner, getSetupState }) {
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

    const feedTemplates = `
        <template id="filters-icon">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M3 7H8M13 7H21M3 17H11M16 17H21M13 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M16 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0"
                      stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"></path>
            </svg>
        </template>

        <template id="filter-controls">
            <span class="aff-ui aff-controls">
                <button type="button" class="aff-open" aria-haspopup="dialog" data-ref="open">Filters<span class="aff-state" data-ref="state"></span></button>
                <button type="button" class="aff-pause" data-ref="pause">Pause</button>
                <span class="aff-announcement" data-ref="announcement" role="status"></span>
            </span>
        </template>

        <template id="banner">
            <span class="aff-ui aff-banner" role="status"></span>
        </template>

        <template id="setup">
            <strong>Set up activity filters</strong>
            <button type="button" class="aff-configure" data-ref="configure">Configure</button>
            <button type="button" class="aff-import" data-ref="importSettings">Import 1.x settings</button>
            <button type="button" class="aff-later" data-ref="later" title="Use Filters to reopen setup. This reminder returns on reload until you save settings.">Later</button>
        </template>

        <template id="imported">
            <strong>Settings imported</strong>
            <button type="button" data-ref="recover"></button>
            <button type="button" data-ref="dismiss">Dismiss</button>
        </template>

        <template id="loading">
            <div class="aff-ui aff-loading">
                <div role="status">
                    <strong data-ref="title"></strong>
                    <span data-ref="progress"></span>
                </div>
            </div>
        </template>

        <template id="feed-status">
            <div class="aff-ui aff-feed-status">
                <div role="status">
                    <strong data-ref="heading"></strong>
                    <span data-ref="detail"></span>
                </div>
            </div>
        </template>

        <template id="search-actions">
            <button type="button" class="anilist-feed-cancel" data-ref="stop">Stop search</button>
            <button type="button" data-ref="more">Continue loading</button>
            <button type="button" class="aff-dismiss-search" data-ref="dismiss">Dismiss</button>
            <button type="button" class="aff-scroll" data-ref="scroll">Scroll down to continue</button>
        </template>

        <template id="result-actions">
            <button type="button" class="aff-retry" data-ref="retry">Retry</button>
            <button type="button" class="aff-pause-filters" data-ref="pause">Pause</button>
            <button type="button" class="aff-edit-filters" data-ref="edit">Edit filters</button>
        </template>
    `;

    const MAX_AUTO_PAGES = 10;
    const PAGE_TIMEOUT_MS = 15000;
    const BATCH_DELAY_MS = 150;

    function findLoadTrigger(feed) {
        const adjacent = feed.nextElementSibling;
        const scroller = feed.querySelector(':scope > .scroller')
            || (adjacent?.matches('.scroller') ? adjacent : null);

        const button = scroller?.querySelector(LOAD_MORE) || feed.querySelector(':scope > .load-more');

        return button || scroller;
    }

    class FeedLoader {
        constructor(feed, targetLoadCount, ui, isCurrent, previousTrigger) {
            this.feed = feed;
            this.window = feed.ownerDocument.defaultView;
            this.targetLoadCount = targetLoadCount;
            this.ui = ui;
            this.isCurrent = isCurrent;
            this.trigger = previousTrigger;
            this.switchView();
        }

        switchView() {
            this.stop();
            this.previousTrigger = this.trigger?.isConnected ? this.trigger : null;
            this.trigger = undefined;
            this.activities = new ActivityBatches(this.activities);
            this.startBatch();
        }

        startBatch() {
            this.activities.startBatch();
            this.remainingPages = MAX_AUTO_PAGES;
            this.state = 'ready';
        }

        handleClick(target) {
            const button = target.closest?.(LOAD_MORE);

            if (!button || this.autoClick || !this.isCurrent() || button !== findLoadTrigger(this.feed)) {
                return;
            }

            this.startBatch();
            this.waitForPage(button);
        }

        recordEntries(entries, removed, checkPagination) {
            const trigger = checkPagination || this.trigger === undefined ? findLoadTrigger(this.feed) : this.trigger;
            const paginationChanged = trigger !== this.trigger;
            const { changed, arrived } = this.activities.update(this.feed, entries, removed);

            this.trigger = trigger;

            if (trigger !== this.previousTrigger) {
                this.previousTrigger = null;
            }

            if (this.state === 'stopped' || (!changed && !paginationChanged)) {
                return;
            }

            if (this.state === 'cancelled' || this.state === 'timeout') {
                return this.showResult();
            }

            const pending = this.state === 'waiting' || this.state === 'settling';

            if (this.state === 'limit' || (pending && !this.activities.hasResponse)) {
                const counts = this.counts();

                if (this.state === 'limit' && (!trigger || counts.visible >= counts.target)) {
                    return this.stop('cancelled');
                }

                this.ui.update(counts);

                if (this.state === 'settling') {
                    this.armTimeout();
                }

                return this.updateScroll();
            }

            if (!this.viewReady()) {
                return this.showResult();
            }

            if (this.state === 'waiting' || arrived || !this.timer) {
                this.state = pending ? 'settling' : 'ready';
                this.ui.offerScroll(null);
                this.schedule(BATCH_DELAY_MS, () => this.continueLoading());
            }
        }

        viewReady() {
            return this.activities.hasCards || (this.trigger !== this.previousTrigger && this.trigger?.matches(LOAD_MORE));
        }

        schedule(delay, action) {
            this.window.clearTimeout(this.timer);
            this.timer = this.window.setTimeout(action, delay);
        }

        armTimeout() {
            const remaining = Math.ceil(this.deadline - this.window.performance.now());

            if (remaining <= 0) {
                return this.stop('timeout');
            }

            this.state = 'waiting';
            this.schedule(remaining, () => this.stop('timeout'));
        }

        waitForPage(trigger, counts = this.counts()) {
            this.activities.startRequest();
            this.deadline = this.window.performance.now() + PAGE_TIMEOUT_MS;
            this.trigger = trigger;
            this.armTimeout();
            this.ui.show(counts);
            this.updateScroll();
        }

        updateScroll() {
            if (this.state !== 'waiting' || !this.isCurrent()) {
                return;
            }

            const offscreen = this.trigger?.getBoundingClientRect().top >= this.window.innerHeight;

            const scroll = () => {
                if (this.state === 'waiting' && this.isCurrent()) {
                    findLoadTrigger(this.feed)?.scrollIntoView({ block: 'center' });
                }
            };

            this.ui.offerScroll(offscreen ? scroll : null);
        }

        counts() {
            return this.activities.counts(this.targetLoadCount);
        }

        showResult(counts = this.counts()) {
            const ended = !this.trigger;
            const timedOut = this.state === 'timeout' && !(this.activities.hasResponse && ended);
            const canRetry = timedOut && this.trigger && this.viewReady();

            this.ui.showResult(this.feed, counts, {
                timedOut,
                ended,
                retry: canRetry ? () => this.resume() : null,
            });
        }

        resume() {
            if (this.state === 'limit') {
                this.remainingPages = MAX_AUTO_PAGES;
            }

            this.state = 'ready';
            this.continueLoading();
        }

        continueLoading() {
            this.timer = null;

            if (this.state === 'settling') {
                this.state = 'ready';
            }

            if (this.state !== 'ready' || !this.isCurrent()) {
                return this.stop();
            }

            const trigger = findLoadTrigger(this.feed);
            const counts = this.counts();

            this.trigger = trigger;

            if (!trigger || !this.viewReady() || counts.visible >= counts.target) {
                return this.showResult(counts);
            }

            if (!this.remainingPages) {
                this.state = 'limit';
                this.ui.show(counts, () => this.resume());

                return;
            }

            this.remainingPages--;
            this.waitForPage(trigger, counts);

            if (!trigger.matches(LOAD_MORE)) {
                this.window.dispatchEvent(new this.window.Event('scroll'));

                return;
            }

            this.autoClick = true;

            try {
                trigger.click();
            } finally {
                this.autoClick = false;
            }
        }

        stop(state = 'stopped') {
            this.window.clearTimeout(this.timer);
            this.timer = null;
            this.state = state;

            if (state === 'stopped' || !this.isCurrent()) {
                this.ui.hide();
            } else {
                this.showResult();
            }
        }
    }

    const styles = `
        div.activity-entry[data-anilist-feed-filtered] {
            display: none !important;
        }

        .aff-feed-status,
        .aff-loading {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            box-sizing: border-box;
            background: var(--aff-panel);
        }

        :is(.aff-loading, .aff-feed-status) [role="status"] {
            display: grid;
            gap: 1px;
            margin-right: auto;
            overflow-wrap: anywhere;
        }

        :is(.aff-loading, .aff-feed-status) [role="status"] span {
            color: var(--aff-muted);
            font-size: 13px;
            font-variant-numeric: tabular-nums;
        }

        :is(.aff-loading, .aff-feed-status) button {
            min-height: 36px;
        }

        .aff-feed-status {
            grid-column: 1 / -1;
            gap: 8px;
            margin-block: 4px 12px;
            padding: 12px 16px;
            border-radius: 8px;
        }

        .aff-feed-status button {
            padding-inline: 10px;
            background: var(--aff-tint);
            color: var(--aff-link);
        }

        .aff-feed-status :is(.aff-retry, .aff-pause-filters) {
            background: var(--aff-selected);
        }

        .aff-loading {
            position: fixed;
            right: max(16px, env(safe-area-inset-right));
            bottom: max(16px, env(safe-area-inset-bottom));
            z-index: 9999;
            gap: 12px;
            max-width: calc(100vw - 32px);
            padding: 10px 12px 10px 16px;
            border: 1px solid var(--aff-line);
            border-radius: 12px;
            box-shadow: 0 4px 24px rgba(6, 13, 34, .18);
        }

        /* Leave AniList's fixed menu reachable on narrow displays. */
        body:has(.mobile-nav .hamburger) .aff-loading {
            bottom: calc(90px + env(safe-area-inset-bottom));
            max-height: calc(100dvh - 106px - env(safe-area-inset-bottom));
            overflow-y: auto;
        }

        .aff-loading:not(.anilist-feed-limit)::before {
            content: "";
            flex: none;
            width: 18px;
            height: 18px;
            border: 3px solid var(--aff-selected);
            border-top-color: var(--aff-blue);
            border-right-color: var(--aff-blue);
            border-radius: 50%;
        }

        @media (prefers-reduced-motion: no-preference) {
            .aff-loading:not(.anilist-feed-limit)::before {
                animation: aff-search 1s linear infinite;
            }

            @keyframes aff-search {
                to {
                    transform: rotate(1turn);
                }
            }
        }

        .aff-loading :is(.anilist-feed-cancel, .aff-dismiss-search) {
            background: var(--aff-tint);
        }

        .aff-loading .aff-scroll,
        .aff-loading.anilist-feed-limit button:first-of-type {
            background: var(--aff-selected);
            color: var(--aff-link);
        }

        @media (max-width: 420px) {
            .aff-loading {
                justify-content: center;
                gap: 10px;
                padding-inline: 10px;
            }

            .aff-loading.anilist-feed-limit button,
            .aff-loading .aff-scroll {
                max-width: 112px;
                padding-inline: 8px;
            }
        }
    `;

    function progressText({ visible, target, newOnly }) {
        return `${visible} of ${target} found · ${newOnly ? 'new' : 'total'} activities`;
    }

    function mountedResults(feed) {
        const previous = feed.previousElementSibling;
        const results = Array.from(feed.children).filter(child => child.matches('.aff-feed-status'));

        if (previous?.matches('.aff-feed-status')) {
            results.push(previous);
        }

        return results;
    }

    function clearResults(feed) {
        for (const result of mountedResults(feed)) {
            result.remove();
        }
    }

    function mountResult(feed, notice, atEnd) {
        if (atEnd) {
            const scroller = feed.querySelector(':scope > .scroller, :scope > .load-more');

            if (scroller && scroller.previousElementSibling !== notice) {
                scroller.before(notice);
            } else if (!scroller && feed.lastElementChild !== notice) {
                feed.append(notice);
            }

            return;
        }

        const header = feed.querySelector(':scope > .section-header');

        if (header && header.nextElementSibling !== notice) {
            header.after(notice);
        } else if (!header && feed.previousElementSibling !== notice) {
            feed.before(notice);
        }
    }

    function resultMessage(counts, { timedOut, ended }) {
        const { total, allHidden, visible, target } = counts;
        const hidden = total === 1 ? 'The only loaded activity is hidden' : `All ${total} loaded activities hidden`;

        if (timedOut && visible < target) {
            return { label: 'Loading timed out', description: allHidden ? hidden : progressText(counts) };
        }

        if (!total) {
            return { label: 'Waiting for activities' };
        }

        if (allHidden) {
            return { label: hidden, description: ended ? 'No more results' : '' };
        }

        if (ended && visible < target) {
            return { label: 'No more results', description: progressText(counts) };
        }
    }

    function promptActions(container, templates, restoreFocus) {
        const active = new Map();

        function remove(name) {
            const button = active.get(name);

            button.onclick = null;
            button.remove();
            active.delete(name);
        }

        function set(name, onClick) {
            const current = active.get(name);

            if (onClick) {
                const button = current ?? templates[name].cloneNode(true);

                button.onclick = onClick;

                if (!current) {
                    active.set(name, button);
                    container.append(button);
                }

                return button;
            }

            if (current) {
                if (container.ownerDocument.activeElement === current) {
                    restoreFocus?.();
                }

                remove(name);
            }
        }

        function clear() {
            for (const name of active.keys()) {
                remove(name);
            }

            container.remove();
        }

        return { set, clear };
    }

    function createLoadingPrompt({ document, view }, { onStop, onPause, onOpen, onChange, focusFilters }) {
        const { root: panel, title, progress } = view('loading');
        const { root: notice, heading, detail } = view('feed-status');
        const results = promptActions(notice, view('result-actions'), focusFilters);
        const search = promptActions(panel, view('search-actions'), () => {
            panel.querySelector('button').focus({ preventScroll: true });
        });

        function update(counts) {
            showText(progress, progressText(counts));
        }

        function hasFocus(replacement) {
            const focused = document.activeElement;

            return panel.contains(focused) || notice.contains(focused)
                || (!!replacement && mountedResults(replacement).some(result => result.contains(focused)));
        }

        function hide() {
            const focused = hasFocus();
            const searching = panel.isConnected;

            search.clear();
            results.clear();

            if (focused) {
                focusFilters?.();
            }

            if (searching) {
                onChange?.();
            }
        }

        function offerScroll(onScroll) {
            search.set('scroll', onScroll);
        }

        function show(counts, onContinue) {
            update(counts);

            if (panel.isConnected && !onContinue && !panel.classList.contains('anilist-feed-limit')) {
                return;
            }

            const focused = hasFocus();

            results.clear();
            search.clear();
            panel.classList.toggle('anilist-feed-limit', !!onContinue);
            title.textContent = onContinue ? 'Search limit reached' : 'Searching feed';
            const action = onContinue ? search.set('more', onContinue) : search.set('stop', onStop);

            if (onContinue) {
                search.set('dismiss', onStop);
            }

            document.body.append(panel);

            if (focused) {
                action.focus({ preventScroll: true });
            }

            onChange?.();
        }

        function showResult(feed, counts, state) {
            const message = resultMessage(counts, state);

            if (!message) {
                return hide();
            }

            if (panel.isConnected) {
                hide();
            }

            showText(heading, message.label);
            showText(detail, message.description ?? '');
            results.set('retry', state.retry);
            results.set('pause', counts.allHidden && onPause);
            results.set('edit', (counts.total || state.timedOut) && onOpen);
            mountResult(feed, notice, counts.newOnly && counts.total && !counts.allHidden);
        }

        return { show, update, hide, offerScroll, showResult, clearResults, hasFocus, isSearching: () => panel.isConnected };
    }

    function visitCards(node, visit) {
        if (node.nodeType !== node.ELEMENT_NODE) {
            return;
        }

        if (node.matches(ACTIVITY)) {
            visit(node);
        }

        node.querySelectorAll(ACTIVITY).forEach(visit);
    }

    function changedCards(feed, records) {
        const entries = new Set();
        let removed = false;

        for (const { target, addedNodes, removedNodes } of records) {
            if (!feed.contains(target)) {
                continue;
            }

            const element = target.nodeType === target.ELEMENT_NODE ? target : target.parentElement;

            if (element.closest('.reply-wrap, .aff-ui')) {
                continue;
            }

            const card = element.closest(ACTIVITY);

            if (card && inFeed(feed, card)) {
                entries.add(card);
            }

            for (const node of addedNodes) {
                visitCards(node, (entry) => {
                    if (inFeed(feed, entry)) {
                        entries.add(entry);
                    }
                });
            }

            for (const node of removedNodes) {
                if (node.nodeType !== node.ELEMENT_NODE || node.matches('.aff-ui')) {
                    continue;
                }

                if (!card || node.matches(ACTIVITY) || node.querySelector(ACTIVITY)) {
                    removed = true;

                    break;
                }
            }
        }

        return { entries, removed };
    }

    function watchFeed(window, settings, {
        ui = createUi(window.document, feedTemplates),
        onOpen,
        onChange,
        onLeave,
        onResume,
        banner,
        getSetupState,
    } = {}) {
        const { document } = window;
        const marked = new Set();
        let shouldHide;
        let path;
        let feed;
        let controls;
        let style;
        let loader;
        let previousTrigger;
        let toggle;
        let view;
        let paused = false;
        const isCurrent = () => path === window.location.pathname && feed?.isConnected;
        const stopSearch = () => loader?.stop('cancelled');
        const focusControls = () => controls?.focus();
        const prompt = createLoadingPrompt(ui, {
            onStop: stopSearch,
            onPause: togglePause,
            onOpen,
            onChange,
            focusFilters: focusControls,
        });

        const viewObserver = new window.MutationObserver(watchView);

        function watchView() {
            if (!isCurrent()) {
                return;
            }

            const nextToggle = feedHeader(feed, '.feed-type-toggle');

            if (toggle !== nextToggle) {
                viewObserver.disconnect();
                toggle = nextToggle;

                if (toggle) {
                    viewObserver.observe(toggle, { attributeFilter: ['class'], subtree: true });
                }
            }

            const selected = toggle?.querySelector(':scope > .active')?.textContent.trim();

            if (selected) {
                if (view && view !== selected) {
                    loader?.switchView();
                }

                view = selected;
            }
        }

        function cards() {
            return feed ? Array.from(feed.querySelectorAll(ACTIVITY)).filter(entry => inFeed(feed, entry)) : [];
        }

        function unmark(entry) {
            entry.removeAttribute(FILTERED);
        }

        function stopFiltering() {
            loader?.stop();
            style?.remove();
            style = null;
            loader = null;
            shouldHide = null;
            marked.forEach(unmark);
            marked.clear();
            feed?.querySelectorAll(`[${FILTERED}]`).forEach(unmark);
        }

        function filter(entries, removed = false, checkPagination = false) {
            if (!loader) {
                return;
            }

            if (removed) {
                pruneEntries(feed, marked, unmark);
            }

            for (const entry of entries) {
                if (entry.toggleAttribute(FILTERED, shouldHide(entry))) {
                    marked.add(entry);
                } else {
                    marked.delete(entry);
                }
            }

            loader.recordEntries(entries, removed, checkPagination);
        }

        function refreshControls() {
            const rules = feed && settings && activeRules(settings, currentFeed(path));

            controls?.update({ rules, paused });
            controls?.mount(feed);

            return rules;
        }

        function togglePause() {
            paused = !paused;

            if (!paused && onResume) {
                settings = onResume();
            }

            configure();
        }

        function configure() {
            stopFiltering();

            if (!feed) {
                return;
            }

            prompt.clearResults(feed);
            const rules = refreshControls();

            watchView();

            if (rules && !paused) {
                shouldHide = createRuleFilter(rules);
                style = addStyles(document, styles);
                loader = new FeedLoader(feed, settings.targetLoadCount, prompt, isCurrent, previousTrigger);
                filter(cards());
            }

            previousTrigger = null;
        }

        function releaseFeed(leaving) {
            previousTrigger = !leaving && loader?.trigger?.isConnected ? loader.trigger : null;

            if (leaving) {
                onLeave?.();
                paused = false;
            }

            viewObserver.disconnect();
            toggle = null;
            view = null;
            controls?.dispose();
            controls = null;
            stopFiltering();
            feed = null;
        }

        function replaceFeed(nextPath, next) {
            const leaving = path !== nextPath;
            const restoreFocus = !leaving && prompt.hasFocus(next);

            if (feed || (path && leaving)) {
                releaseFeed(leaving);
            }

            path = nextPath;
            feed = next;

            if (feed && onOpen) {
                controls = createFilterControls(ui, {
                    onOpen,
                    banner,
                    getSetupState,
                    onPause: togglePause,
                });
            }

            configure();

            if (restoreFocus) {
                focusControls();
            }

            onChange?.();
        }

        function update(records) {
            const nextPath = window.location.pathname;
            const next = currentFeed(nextPath) ? document.querySelector(FEED) : null;

            if (path !== nextPath || feed !== next) {
                return replaceFeed(nextPath, next);
            }

            if (!feed) {
                if (!previousTrigger?.isConnected) {
                    previousTrigger = null;
                }

                return;
            }

            const structureChanged = records.some(({ target }) => target === feed || target === feed.parentElement);

            if (structureChanged || records.some(({ target }) => target.closest?.('.section-header'))) {
                controls?.mount(feed);
                watchView();
            }

            const checkPagination = structureChanged || records.some(({ target }) => {
                const scroller = target.closest?.('.scroller');

                return scroller && (scroller.parentElement === feed || scroller === feed.nextElementSibling);
            });

            const { entries, removed } = changedCards(feed, records);

            if (entries.size || removed || checkPagination) {
                filter(entries, removed, checkPagination);
                onChange?.();
            }
        }

        function recheckImage({ target }) {
            const card = target.matches?.('img') && target.closest(ACTIVITY);

            if (isCurrent() && card && inFeed(feed, card) && !target.closest('.reply-wrap')) {
                filter([card]);
                onChange?.();
            }
        }

        const observer = new window.MutationObserver(update);

        observer.observe(document.body, {
            childList: true,
            characterData: true,
            attributeFilter: ['src', 'srcset', 'sizes', 'href', 'data-activity-id', 'id'],
            subtree: true,
        });

        const listeners = new window.AbortController();
        const { signal } = listeners;

        document.addEventListener('click', event => loader?.handleClick(event.target), { capture: true, signal });
        document.addEventListener('load', recheckImage, { capture: true, signal });
        document.addEventListener('error', recheckImage, { capture: true, signal });

        const navigate = () => update([]);
        const updateScroll = () => loader?.updateScroll();

        window.addEventListener('scroll', updateScroll, { passive: true, signal });
        window.addEventListener('resize', updateScroll, { signal });
        window.addEventListener('popstate', navigate, { signal });
        window.navigation?.addEventListener('currententrychange', navigate, { signal });
        window.addEventListener('pagehide', () => loader?.stop(), { signal });
        update([]);

        return {
            cards,
            canLoadMore(hasCards = !!cards().length) {
                const trigger = feed && findLoadTrigger(feed);

                return !!trigger && (hasCards || trigger.matches(LOAD_MORE));
            },
            isPaused: () => paused,
            isSearching: prompt.isSearching,
            stopSearch,
            refreshControls,
            focusControls,
            announce: message => controls?.announce(message),
            apply(verified) {
                const restart = shouldRestartFeed(settings, verified, currentFeed(path), { paused, searching: prompt.isSearching() });

                settings = verified;

                if (restart) {
                    paused = false;
                    configure();
                } else {
                    refreshControls();
                }
            },
            dispose() {
                observer.disconnect();
                listeners.abort();
                releaseFeed(true);
            },
        };
    }

    const uiStyles = `
        .aff-ui {
            --aff-panel: rgb(var(--color-foreground, 250, 250, 250));
            --aff-tint: rgb(var(--color-background, 237, 241, 245));
            --aff-line: rgb(var(--color-gray-300, 221, 230, 238));
            --aff-ink: rgb(var(--color-gray-1100, 38, 52, 63));
            --aff-muted: rgb(var(--color-gray-900, 81, 97, 112));
            --aff-blue: rgb(var(--color-blue, 61, 180, 242));
            --aff-link: #08669e;
            --aff-error: #b32646;
            --aff-selected: rgba(var(--color-blue, 61, 180, 242), .12);
            color: var(--aff-ink);
            font: 400 14px/1.45 Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            text-align: left;
        }

        .site-theme-dark .aff-ui {
            --aff-link: #7cd0ff;
            --aff-error: #ff93a8;
            color-scheme: dark;
        }

        .aff-ui *,
        .aff-dialog,
        .aff-banner {
            box-sizing: border-box;
        }

        :is(.aff-dialog, .aff-controls) [hidden] {
            display: none !important;
        }

        .aff-ui button,
        .aff-dialog :is(input, select, textarea) {
            margin: 0;
            border-radius: 6px;
            color: inherit;
            font: inherit;
            line-height: 1.3;
        }

        .aff-ui button {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            border: 0;
            padding: 8px 14px;
            background: transparent;
            font-weight: 500;
            cursor: pointer;
        }

        .aff-ui button:hover {
            color: var(--aff-link);
            background-color: var(--aff-selected);
        }

        .aff-ui :focus-visible {
            outline: 2px solid var(--aff-link);
            outline-offset: 2px;
        }

        .aff-dialog .aff-primary,
        .aff-loading.anilist-feed-limit button:first-of-type {
            min-width: 96px;
        }

        .aff-dialog .aff-primary {
            background: var(--aff-blue);
            color: #0b1622;
        }

        .aff-dialog .aff-primary:hover,
        .aff-loading.anilist-feed-limit button:first-of-type:hover {
            color: #0b1622;
            background: #75ceff;
        }

        .section-header:has(> .aff-controls),
        .aff-banner,
        .aff-dialog .aff-tools {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
        }

        .aff-controls {
            display: inline-flex;
            align-items: center;
            gap: 3px;
            margin-inline-start: auto;
            font-size: 13px;
        }

        .aff-controls button {
            padding: 5px 8px;
            min-height: 32px;
        }

        .aff-controls .aff-open {
            background: var(--aff-panel);
        }

        .aff-state {
            min-width: 20px;
            padding: 2px 6px;
            border-radius: 5px;
            background: var(--aff-tint);
            color: var(--aff-muted);
            font-size: 12px;
        }

        .aff-controls .aff-announcement {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
        }

        .aff-banner {
            flex: 1 0 100%;
            grid-column: 1 / -1;
            margin-block: 4px 10px;
            border-radius: 8px;
            padding: 10px 12px;
            background: var(--aff-panel);
            font-size: 13px;
        }

        .aff-banner strong {
            margin-right: auto;
        }

        .aff-banner button,
        .aff-dialog :is(.aff-export, .aff-tools button) {
            padding: 7px 10px;
            background: var(--aff-tint);
            color: var(--aff-link);
        }

        .aff-active .aff-state,
        .aff-banner .aff-configure {
            background: var(--aff-selected);
            color: var(--aff-link);
        }

        .aff-controls.aff-attention .aff-state {
            color: var(--aff-error);
        }

        @media (max-width: 560px) {
            /* AniList's Social grid can be wider than the viewport on small phones. */
            .section-header:has(> .aff-controls),
            .aff-feed-status,
            .aff-banner {
                max-width: calc(100vw - 40px);
            }

            .aff-banner strong {
                flex-basis: 100%;
            }
        }
    `;

    function storageNotice({ status, settings, previous, message }) {
        if (status === 'damaged' && previous) {
            return 'Saved filters are damaged. Review your recovery copy before applying changes.';
        }

        if (message) {
            return message;
        }

        if (!settings && previous) {
            return 'Your current settings are missing. A recovery copy is available.';
        }

        if (settings && hasBlankKeywords(settings)) {
            return 'Blank keywords need attention. Filtering is off for affected feeds. Removing blank terms also removes keyword rules with no phrases left.';
        }

        return '';
    }

    function initializeApp(window, manager = {}) {
        const { document } = window;

        // Two manager sandboxes can see the same page but cannot share a JS singleton.
        if (document.querySelector('style[data-anilist-filter-editor]')) {
            return () => {};
        }

        const storage = createStorage(manager);
        const initial = storage.read();
        const ui = createUi(document, feedTemplates, editorTemplates, ruleTemplates, transferTemplates);
        const style = addStyles(document, uiStyles + editorStyles);
        const banner = createBanner(ui, {
            onOpen: open,
            onDismiss(message) {
                if (message) {
                    feed.focusControls();
                }

                feed.announce(message);
            },
        });

        let active = initial.settings;
        let warning = storageNotice(initial);
        let editor;
        let dismissedNotice;
        let disposed = false;

        style.setAttribute('data-anilist-filter-editor', '');

        if (initial.status === 'empty' && !initial.previous) {
            banner.showSetup();
        }

        const feed = watchFeed(window, active, {
            ui,
            banner: banner.element,
            getSetupState: () => ({ needsSetup: !active, warning }),
            onOpen: () => open(),
            onResume() {
                const latest = storage.read();

                warning = storageNotice(latest);

                if (latest.status !== 'unavailable') {
                    active = latest.settings;
                }

                return active;
            },
            onChange: () => editor?.refresh(),
            onLeave: () => editor?.close(),
        });

        function withSaveLock(write) {
            const locks = window.navigator?.locks;

            if (!locks) {
                return write();
            }

            const owner = editor;

            function commit(lock) {
                if (disposed || owner !== editor) {
                    return;
                }

                if (!lock) {
                    throw new Error('Another tab is saving filters. Try again when it finishes.');
                }

                write();
            }

            return new Promise((resolve, reject) => {
                locks.request(SETTINGS_KEY, { ifAvailable: true }, (lock) => {
                    try {
                        commit(lock);
                        resolve();
                    } catch (problem) {
                        reject(problem);
                    }
                }).catch(reject);
            });
        }

        function applyVerified(verified, { importedFrom, announcement } = {}) {
            warning = '';
            active = verified;
            banner.dismiss(announcement);

            if (importedFrom && !sameSettings(verified, importedFrom)) {
                showImportRecovery(verified, importedFrom);
            }

            feed.apply(verified);
        }

        function showImportRecovery(imported, before) {
            const needsReview = hasBlankKeywords(before);

            banner.showImport(needsReview, recover);

            async function recover({ currentTarget }) {
                try {
                    if (needsReview) {
                        const snapshot = storage.readRecovery(imported, before);

                        open('transfer', snapshot)?.reviewPrevious();

                        return;
                    }

                    await withSaveLock(() => {
                        if (banner.hasAction(currentTarget)) {
                            applyVerified(storage.restore(imported, before), { announcement: 'Previous settings restored.' });
                        }
                    });
                } catch (problem) {
                    if (!banner.hasAction(currentTarget)) {
                        return;
                    }

                    warning = problem.message;
                    feed.refreshControls();
                    banner.showError(problem.message);
                }
            }
        }

        function open(initialPage = 'filters', snapshot) {
            if (editor || disposed) {
                return;
            }

            snapshot ??= storage.read();
            const { settings: saved } = snapshot;
            const unavailable = saveUnavailable(snapshot);
            const notice = storageNotice(snapshot);
            const feedName = currentFeed(window.location.pathname);

            warning = notice || (!sameSettings(saved, active) ? 'Saved settings changed. Open Filters and apply the latest settings.' : '');

            if (saved && banner.isSetup()) {
                banner.dismiss();
            }

            feed.refreshControls();
            editor = openEditor({
                ui,
                feedName,
                settings: saved ?? active ?? defaultSettings(),
                appliedSettings: active,
                hasSavedSettings: !!saved,
                initialPage,
                renderTransfer: options => renderTransfer(options, saved),
                previous: recoveryCopy(snapshot),
                saveUnavailable: unavailable,
                notice: !saved && !unavailable && notice === dismissedNotice ? '' : notice,
                onReload() {
                    editor.close();
                    open();
                },
                onDismissNotice() {
                    dismissedNotice = notice;
                },
                feed,
                onApply: (draft, imported) => withSaveLock(() => apply(draft, imported)),
                onClose() {
                    editor = null;
                },
            });

            function apply(draft, imported) {
                let verified;

                try {
                    verified = storage.save(draft, snapshot);
                } catch (problem) {
                    warning = 'Your last save failed. Open Filters to check your settings.';
                    feed.refreshControls();

                    throw problem;
                }

                dismissedNotice = null;
                applyVerified(verified, { importedFrom: imported && saved });
            }

            return editor;
        }

        function registerOptionalMenu() {
            try {
                return manager.registerMenuCommand('Activity filters…', () => open());
            } catch {
                return null;
            }
        }

        const menu = manager.registerMenuCommand ? registerOptionalMenu() : null;

        return () => {
            if (disposed) {
                return;
            }

            disposed = true;
            editor?.close();
            feed.dispose();
            banner.clear();
            style.remove();

            if (menu != null && manager.unregisterMenuCommand) {
                manager.unregisterMenuCommand(menu);
            }
        };
    }

    initializeApp(window, {
        getValue: typeof GM_getValue === 'function' && GM_getValue,
        setValue: typeof GM_setValue === 'function' && GM_setValue,
        registerMenuCommand: typeof GM_registerMenuCommand === 'function' && GM_registerMenuCommand,
        unregisterMenuCommand: typeof GM_unregisterMenuCommand === 'function' && GM_unregisterMenuCommand,
    });
})();
