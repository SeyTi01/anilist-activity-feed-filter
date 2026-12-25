// A paste event crosses a shadow boundary. Give it a separate, opaque document
// instead, and return plain text on a one-use port that page listeners cannot see.
function pasteDocument(token, dark) {
    return `<!doctype html>
<html lang="en">
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${token}'; style-src 'nonce-${token}'; base-uri 'none'; form-action 'none'">
    <style nonce="${token}">
        html, body { margin: 0; height: 100%; color-scheme: ${dark ? 'dark' : 'light'}; }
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
        textarea::placeholder { color: inherit; opacity: .72; }
        textarea:focus { outline: 2px solid ${dark ? '#7cd0ff' : '#08669e'}; outline-offset: -2px; }
    </style>
    <textarea disabled spellcheck="false" autocomplete="off" aria-label="Paste settings" placeholder="Paste your settings here"></textarea>
    <script nonce="${token}">
        function connect(event) {
            if (event.data !== '${token}' || !event.ports.length) {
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

            input.disabled = false;
            input.focus();
            port.postMessage({ ready: true });
        }

        window.addEventListener('message', connect);
    </script>
</html>`;
}

export function openPaste(host, { read, close, unavailable }) {
    const document = host.ownerDocument;
    const window = document.defaultView;
    const frame = document.createElement('iframe');
    const channel = new window.MessageChannel();
    const token = Array.from(window.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    const timeout = window.setTimeout(unavailable, 4000);

    frame.title = 'Paste settings privately';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.style.cssText = 'display:block;width:100%;height:68px;border:0';
    frame.srcdoc = pasteDocument(token, !!host.closest('.site-theme-dark'));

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

    host.attachShadow({ mode: 'closed' }).append(frame);

    return () => {
        window.clearTimeout(timeout);
        channel.port1.close();
        frame.onload = null;
        host.remove();
    };
}
