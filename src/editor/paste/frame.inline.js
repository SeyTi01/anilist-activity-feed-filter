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
