import { ACTIVITY, FILTERED } from './selectors.mjs';

const POSITION = 'position: fixed; bottom: 10px; right: 10px;';

export function showConfigError(document, message) {
    const error = document.createElement('div');

    error.className = 'config-error-message';
    error.textContent = message;
    error.style.cssText = `${POSITION}
        z-index: 10000; background-color: rgba(255,0,0,0.85); color: #fff;
        padding: 12px 20px; border-radius: 4px; font: 1.4rem Roboto, sans-serif;
        box-shadow: 0 2px 6px rgba(0,0,0,0.3);`;
    document.body.appendChild(error);
    document.defaultView.setTimeout(() => error.remove(), 5000);
}

export class UIHandler {
    constructor(document, onCancel) {
        this.document = document;
        this.onCancel = onCancel;
        this.style = document.createElement('style');
        this.style.textContent = `
            ${ACTIVITY}[${FILTERED}] { display: none !important; }
            .anilist-feed-limit {
                ${POSITION}
                z-index: 9999;
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: center;
                gap: 12px;
                max-width: calc(100vw - 20px);
                box-sizing: border-box;
                padding: 10px 10px 10px 16px;
                border-radius: 6px;
                background: rgb(var(--color-background-blue-dark, 21, 31, 46));
                color: white;
                box-shadow: 0 3px 14px rgba(0, 0, 0, .2);
                font: 500 15px/1.4 Roboto, sans-serif;
            }
            .anilist-feed-limit button {
                border: 0;
                border-radius: 4px;
                padding: 8px 12px;
                background: #3db4f2;
                color: #0b1622;
                font: inherit;
                cursor: pointer;
            }
            .anilist-feed-limit button:hover { background: #75ceff; }
            .anilist-feed-limit button:focus-visible { outline: 2px solid white; outline-offset: 2px; }
        `;
        document.head.appendChild(this.style);
    }

    showCancelButton() {
        if (!this.cancelButton) {
            const button = this.document.createElement('button');

            button.type = 'button';
            button.className = 'cancel-button';
            button.textContent = 'Cancel';
            button.style.cssText = `${POSITION}
                z-index: 9999; line-height: 1.3; box-sizing: border-box;
                background-color: rgb(var(--color-background-blue-dark));
                color: rgb(var(--color-text-bright)); font: 1.6rem Roboto, sans-serif;`;
            button.addEventListener('click', this.onCancel);
            this.document.body.appendChild(button);
            this.cancelButton = button;
        }

        this.cancelButton.style.display = 'block';
    }

    hideCancelButton() {
        if (this.cancelButton) {
            this.cancelButton.style.display = 'none';
        }
    }

    showLimit(onContinue) {
        const prompt = this.document.createElement('div');
        const message = this.document.createElement('span');
        const button = this.document.createElement('button');

        prompt.className = 'anilist-feed-limit';
        message.setAttribute('role', 'status');
        message.textContent = 'Search limit reached';
        button.type = 'button';
        button.textContent = 'Continue loading';
        button.onclick = onContinue;
        prompt.append(message, button);
        this.document.body.appendChild(prompt);
        this.limit = prompt;
    }

    hideLimit() {
        if (this.limit) {
            this.limit.querySelector('button').onclick = null;
            this.limit.remove();
            this.limit = null;
        }
    }

    dispose() {
        this.hideLimit();
        this.style.remove();
        this.cancelButton?.removeEventListener('click', this.onCancel);
        this.cancelButton?.remove();
    }
}
