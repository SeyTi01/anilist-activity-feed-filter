const chai = require('chai');
const sinon = require('sinon');
const { expect } = chai;
const { UIHandler } = require('../src/activityFeedFilter.user');
const { JSDOM } = require('jsdom');

describe('UIHandler', () => {
    let uiHandler, dom;

    beforeEach(() => {
        dom = new JSDOM('<body></body>');
        global.document = dom.window.document;
        uiHandler = new UIHandler();
    });

    afterEach(() => {
        dom.window.close();
        delete global.document;
        sinon.restore();
    });

    it('reuses one cancel control and listener across loads', () => {
        uiHandler.onCancel = sinon.spy();
        uiHandler.showCancelButton();
        uiHandler.hideCancelButton();
        expect(uiHandler.cancelButton.style.display).to.equal('none');
        uiHandler.showCancelButton();
        expect(document.querySelectorAll('.cancel-button')).to.have.length(1);
        expect(uiHandler.cancelButton.style.display).to.equal('block');
        uiHandler.cancelButton.click();
        expect(uiHandler.onCancel.calledOnce).to.be.true;
    });

    it('should show an error message that disappears after 5 seconds', () => {
        const clock = sinon.useFakeTimers();

        expect(document.querySelector('.config-error-message')).to.be.null;

        uiHandler.displayErrorMessage('Test error');
        const errorDiv = document.querySelector('.config-error-message');

        expect(errorDiv).to.exist;
        expect(errorDiv.textContent).to.equal('Test error');
        expect(errorDiv.style.display).to.not.equal('none');

        clock.tick(5000);

        expect(errorDiv.style.display).to.equal('none');

        clock.restore();
    });
});
