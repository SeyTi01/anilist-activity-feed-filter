import { expect } from 'chai';
import fs from 'node:fs';
import path from 'node:path';
import pkg from '../package.json' with { type: 'json' };
import { defaultSettings } from '../src/index.mjs';
import { activities, createFeedDom, createManager, pasteBackup } from './fixtures/index.mjs';

const script = fs.readFileSync(path.join(import.meta.dirname, '../out/activityFeedFilter.user.js'), 'utf8');

describe('Bundled userscript', () => {
    let dom;

    function runBundle({ cards, api = {} }) {
        dom = createFeedDom({ runScripts: 'outside-only', cards });

        for (const [name, method] of Object.entries(api)) {
            dom.window['GM_' + name] = method;
        }

        dom.window.eval(script);

        return dom;
    }

    afterEach(() => {
        dom?.dispose();
        dom = null;
    });

    it('ships a browser entry point with the package version', () => {
        expect(script).to.match(/^\/\/ ==UserScript==/);
        expect(script.match(/^\/\/ @name\s+(.+)$/m)[1]).to.equal('Anilist: Activity-Feed Filter');
        expect(script.match(/^\/\/ @namespace\s+(\S+)/m)[1]).to.equal('https://github.com/SeyTi01/');
        expect(script.match(/^\/\/ @version\s+(\S+)/m)[1]).to.equal(pkg.version);
        expect(Array.from(script.matchAll(/^\/\/ @grant\s+(\S+)/gm), match => match[1])).to.have.members([
            'GM_getValue',
            'GM_setValue',
            'GM_registerMenuCommand',
            'GM_unregisterMenuCommand',
        ]);

        expect(script).not.to.match(/require\(|module\.exports|^\s*(import|export)\s/m);
    });

    it('leaves the feed untouched and the editor reachable when no grants are present', async () => {
        const { get, clock, clicks, visibleCards } = runBundle({ cards: activities.unliked });

        await clock.tickAsync(200);
        expect(visibleCards()).to.have.length(1);
        expect(clicks).to.be.empty;
        get('.aff-open').click();
        expect(get('.aff-notice').textContent).to.include('permissions');
    });

    it('reviews private paste as literal text without saving or interpreting markup', async () => {
        const { api, values } = createManager();
        const dom = runBundle({ api });
        const backup = defaultSettings();
        const keyword = '<em>word</em> & `phrase`';

        backup.shared.keywords = [[keyword]];
        dom.get('.aff-import').click();
        pasteBackup(dom, JSON.stringify(backup));
        await dom.flush();
        expect(dom.get('.aff-paste-host')).to.be.null;
        expect(dom.get('.aff-review em')).to.be.null;
        expect(dom.get('.aff-review').textContent).to.include(keyword);
        expect(values.size).to.equal(0);
    });

    it('does not register competing observers if two managers run the same bundle', async () => {
        const cards = '<h2 class="section-header">Recent activity</h2>' + activities.text;
        const { window, all, observers, clock } = runBundle({ cards });
        const count = observers.length;

        window.eval(script);
        expect(observers).to.have.length(count);
        await clock.tickAsync(10);
        expect(all('.aff-controls')).to.have.length(1);
    });

    it('loads the default number of visible activities after defaults have been confirmed', async () => {
        const defaults = defaultSettings();
        const { api, commands } = createManager(defaults);
        const { append, clock, clicks, visibleCards } = runBundle({ api });
        const target = defaults.targetLoadCount;

        expect(commands.size).to.equal(1);

        for (let count = 1; count <= target; count++) {
            await append(count === 1 ? activities.unliked : activities.uncommented);
            await clock.tickAsync(200);
            expect(visibleCards()).to.have.length(count);
            expect(clicks).to.have.length(Math.min(count, target - 1));
        }
    });
});
