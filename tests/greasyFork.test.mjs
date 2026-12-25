import { expect } from 'chai';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = join(import.meta.dirname, '../scripts/prepareGreasyFork.mjs');
const filename = 'activityFeedFilter.user.js';

describe('Greasy Fork production source', function () {
    this.timeout(15000);

    let cwd;

    function git(...args) {
        return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_ALLOW_PROTOCOL: 'file' } }).trim();
    }

    beforeEach(() => {
        cwd = mkdtempSync(join(tmpdir(), 'anilist-sync-'));
        mkdirSync(join(cwd, 'out'));
        git('init', '-q', '-b', 'main');
        git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'Source');
        git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    });

    afterEach(() => rmSync(cwd, { recursive: true, force: true }));

    function prepare(version, body = 'first', packageVersion = version) {
        const output = join(cwd, 'output');

        writeFileSync(output, '');
        writeFileSync(join(cwd, 'package.json'), JSON.stringify({ version: packageVersion }));
        writeFileSync(join(cwd, 'out', filename), `// ==UserScript==\n// @version      ${version}\n// ==/UserScript==\n${body}\n`);
        execFileSync(process.execPath, [script], {
            cwd,
            stdio: 'pipe',
            env: { ...process.env, GIT_ALLOW_PROTOCOL: 'file', GITHUB_OUTPUT: output },
        });

        return readFileSync(output, 'utf8').trim().replace(/^commit=/, '');
    }

    it('keeps only the exact bundle and advances its own history for a newer version', () => {
        const first = prepare('2.0.9');

        expect(git('ls-tree', '--name-only', first)).to.equal(filename);
        expect(git('rev-list', '--parents', '-1', first)).to.equal(first);
        expect(git('rev-parse', `${first}:${filename}`)).to.equal(git('hash-object', '--no-filters', `out/${filename}`));
        git('update-ref', 'refs/remotes/origin/greasyfork', first);
        expect(prepare('2.0.9')).to.equal('');
        expect(() => prepare('2.0.9', 'changed')).to.throw(/higher than 2\.0\.9/);
        expect(() => prepare('2.0.8')).to.throw(/higher than 2\.0\.9/);
        expect(git('rev-parse', `${prepare('2.0.10')}^`)).to.equal(first);
    });

    it('rejects legacy, preview, ambiguous and mismatched versions even on the first run', () => {
        expect(() => prepare('1.8.6')).to.throw(/at least 2\.0\.0/);
        expect(() => prepare('2.0.0-beta.2')).to.throw(/stable @version/);
        expect(() => prepare('2.0.0\n// @version 2.0.1')).to.throw(/stable @version/);
        expect(() => prepare('2.0.0', 'first', '2.0.1')).to.throw(/must match/);
    });

    it('skips a build that is no longer the tip of main', () => {
        git('switch', '-q', '-c', 'old-build');
        git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'Other');
        expect(prepare('2.0.0')).to.equal('');
    });
});
