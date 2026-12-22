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
        this.style.textContent = `${ACTIVITY}[${FILTERED}] { display: none !important; }`;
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

    dispose() {
        this.style.remove();
        this.cancelButton?.removeEventListener('click', this.onCancel);
        this.cancelButton?.remove();
    }
}
