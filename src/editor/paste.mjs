import { addStyles } from '../dom.mjs';
import frameHtml from './paste/frame.html';
import frameScript from './paste/frame.inline.js';
import frameStyles from './paste/frame.css';
import hostStyles from './paste/host.css';

// A paste event crosses a shadow boundary. Give it a separate, opaque document
// and return plain text on a one-use port that page listeners cannot see.
const pasteDocument = frameHtml.replace('{{styles}}', () => frameStyles).replace('{{script}}', () => frameScript);

export function openPaste(host, { read, close, unavailable }) {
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
