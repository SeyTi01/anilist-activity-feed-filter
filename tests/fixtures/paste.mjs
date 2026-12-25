import { expect } from 'chai';
import { JSDOM } from 'jsdom';

export function pasteBackup({ document, window, get }, text) {
    // jsdom has no srcdoc browsing context. Run the bundled frame in its own document.
    const createElement = document.createElement.bind(document);
    const frame = createElement('iframe');

    window.MessageChannel = MessageChannel;
    document.createElement = tag => tag === 'iframe' ? frame : createElement(tag);

    try {
        get('.aff-paste').click();
    } finally {
        document.createElement = createElement;
    }

    expect(frame.getAttribute('sandbox')).to.equal('allow-scripts');
    const { window: child } = new JSDOM(frame.srcdoc, { runScripts: 'dangerously' });

    try {
        const input = child.document.querySelector('textarea');

        function postMessage(token, origin, ports) {
            const connect = data => child.dispatchEvent(new child.MessageEvent('message', { data, ports }));

            connect('wrong token');
            expect(input.disabled).to.be.true;
            connect(token);
        }

        Object.defineProperty(frame, 'contentWindow', { value: { postMessage } });
        frame.onload();
        expect(input.disabled).to.be.false;
        const paste = new child.Event('paste', { bubbles: true, cancelable: true });

        paste.clipboardData = { getData: type => type === 'text/plain' ? text : '' };
        input.dispatchEvent(paste);
        expect(paste.defaultPrevented).to.be.true;
        expect(input.value).to.be.empty;
    } finally {
        child.close();
    }
}
