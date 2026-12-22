import { FILTERED, SELECTORS } from './selectors.mjs';

export class ActivityHandler {
    constructor(config) {
        this.config = config;
        this.conditions = {
            uncommented: node => this._evaluateUncommentedRemoval(node),
            unliked: node => this._evaluateUnlikedRemoval(node),
            text: node => this._evaluateTextRemoval(node),
            images: node => this._evaluateImageRemoval(node),
            gifs: node => this._evaluateGifRemoval(node),
            videos: node => this._evaluateVideoRemoval(node),
            containsStrings: node => this._evaluateStringRemoval(node)
        };
    }

    processActivityNode(node) {
        const groups = this._conditionGroups();
        const matches = groups.some(group => group.every(name => this.conditions[name](node)));
        // Reversing an empty filter must still leave the feed visible.
        const hide = groups.length > 0 && (this.config.options.reverseConditions ? !matches : matches);
        node.toggleAttribute(FILTERED, hide);
    }

    _conditionGroups() {
        const { remove, options: { linkedConditions } } = this.config;
        const linked = new Set(linkedConditions.flat());
        let groups = [];

        // A flat list is one group. In a mixed list, each bare name is its own group.
        if (linked.size) {
            groups = linkedConditions.some(Array.isArray)
                ? linkedConditions.map(item => Array.isArray(item) ? item : [item])
                : [linkedConditions];
        }

        // Linked conditions only participate in their groups, regardless of their switches.
        for (const name of Object.keys(this.conditions)) {
            if (linked.has(name)) continue;
            const value = remove[name];
            if (value === true || (Array.isArray(value) && value.flat().length > 0)) {
                groups.push([name]);
            }
        }
        return groups;
    }

    _evaluateStringRemoval(node) {
        const { remove: { containsStrings }, options: { caseSensitive } } = this.config;

        const matches = substr => {
            const text = node.textContent;

            return caseSensitive
                ? text.includes(substr)
                : text.toLowerCase().includes(substr.toLowerCase());
        };

        return containsStrings.some(group =>
            Array.isArray(group)
                ? group.every(matches)
                : matches(group)
        );
    }

    _evaluateTextRemoval(node) {
        const hasTextClass =
            node.classList.contains(SELECTORS.ACTIVITY.TEXT) || node.classList.contains(SELECTORS.ACTIVITY.MESSAGE);

        return hasTextClass && !(
            this._evaluateImageRemoval(node) ||
            this._evaluateGifRemoval(node) ||
            this._evaluateVideoRemoval(node)
        );
    }

    _evaluateVideoRemoval(node) {
        return node.querySelector(SELECTORS.CLASS.VIDEO) || node.querySelector(SELECTORS.SPAN.YOUTUBE);
    }

    _hasImage(node, gif) {
        return Array.from(node.querySelectorAll(SELECTORS.CLASS.IMAGE)).some(img =>
            /\.gif(?:[?#]|$)/i.test(img.src) === gif
        );
    }

    _evaluateImageRemoval(node) {
        return this._hasImage(node, false);
    }

    _evaluateGifRemoval(node) {
        return this._hasImage(node, true);
    }

    _evaluateUncommentedRemoval(node) {
        const replies = node.querySelector(SELECTORS.DIV.REPLIES);

        return !replies || !replies.querySelector(SELECTORS.SPAN.COUNT);
    }

    _evaluateUnlikedRemoval(node) {
        const likes = node.querySelector(SELECTORS.DIV.LIKES);

        return !likes || !likes.querySelector(SELECTORS.SPAN.COUNT);
    }
}
