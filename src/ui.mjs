function addStyles(document, styles) {
    const style = document.createElement('style');

    style.textContent = styles;
    document.head.appendChild(style);

    return style;
}

export function showConfigError(document, message, styles) {
    const style = addStyles(document, styles);
    const error = document.createElement('div');

    error.className = 'config-error-message anilist-feed-error';
    error.textContent = message;
    document.body.appendChild(error);
    document.defaultView.setTimeout(() => {
        error.remove();
        style.remove();
    }, 5000);
}

export class UIHandler {
    constructor(document, onCancel, styles) {
        this.document = document;
        this.onCancel = onCancel;
        this.style = addStyles(document, styles);
    }

    showCancelButton() {
        if (!this.cancelButton) {
            const button = this.document.createElement('button');

            button.type = 'button';
            button.className = 'cancel-button anilist-feed-cancel';
            button.textContent = 'Cancel';
            button.addEventListener('click', this.onCancel);
            this.document.body.appendChild(button);
            this.cancelButton = button;
        }

        this.cancelButton.hidden = false;
    }

    hideCancelButton() {
        if (this.cancelButton) {
            this.cancelButton.hidden = true;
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
