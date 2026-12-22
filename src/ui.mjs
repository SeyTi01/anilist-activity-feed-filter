import { cancelButtonStyle, configErrorStyle, feedStyles } from './styles.mjs';

export function showConfigError(document, message) {
    const error = document.createElement('div');

    error.className = 'config-error-message';
    error.textContent = message;
    error.style.cssText = configErrorStyle;
    document.body.appendChild(error);
    document.defaultView.setTimeout(() => error.remove(), 5000);
}

export class UIHandler {
    constructor(document, onCancel) {
        this.document = document;
        this.onCancel = onCancel;
        this.style = document.createElement('style');
        this.style.textContent = feedStyles;
        document.head.appendChild(this.style);
    }

    showCancelButton() {
        if (!this.cancelButton) {
            const button = this.document.createElement('button');

            button.type = 'button';
            button.className = 'cancel-button';
            button.textContent = 'Cancel';
            button.style.cssText = cancelButtonStyle;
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
