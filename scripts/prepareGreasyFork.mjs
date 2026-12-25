import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

const filename = 'activityFeedFilter.user.js';
const branch = 'refs/remotes/origin/greasyfork';

function git(args, input) {
    return execFileSync('git', args, { input, encoding: 'utf8' }).trimEnd();
}

function stableVersion(script) {
    const header = script.match(/^\/\/ ==UserScript==\r?\n([\s\S]*?)^\/\/ ==\/UserScript==$/m)?.[1] ?? '';
    const versions = Array.from(header.matchAll(/^\/\/ @version[ \t]+(.+)$/gm));
    const version = versions[0]?.[1];

    if (versions.length !== 1 || !/^[1-9]\d*\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
        throw new Error('Expected one stable @version (major.minor.patch).');
    }

    return version;
}

function prepare() {
    const source = git(['rev-parse', 'HEAD']);

    if (source !== git(['rev-parse', 'refs/remotes/origin/main'])) {
        console.log('Skipping an obsolete main build.');

        return;
    }

    const bundle = readFileSync(`out/${filename}`);
    const version = stableVersion(bundle.toString());
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

    if (version !== pkg.version || Number(version.split('.')[0]) < 2) {
        throw new Error('The bundle must match a stable package version of at least 2.0.0.');
    }

    const blob = git(['hash-object', '-w', '--stdin'], bundle);
    const previous = git(['for-each-ref', '--format=%(objectname)', branch]);

    if (previous) {
        const file = `${previous}:${filename}`;

        if (git(['rev-parse', file]) === blob) {
            console.log('This bundle is already available.');

            return;
        }

        const lastVersion = stableVersion(git(['show', file]));

        if (version.localeCompare(lastVersion, 'en', { numeric: true }) <= 0) {
            throw new Error(`Changed bundle needs a version higher than ${lastVersion}.`);
        }
    }

    const tree = git(['mktree'], `100644 blob ${blob}\t${filename}\n`);
    const parents = previous ? ['-p', previous] : [];
    const commit = git([
        '-c',
        'user.name=github-actions[bot]',
        '-c',
        'user.email=41898282+github-actions[bot]@users.noreply.github.com',
        'commit-tree',
        tree,
        ...parents,
        '-m',
        `Anilist Activity-Feed Filter ${version} from ${source}`,
    ]);

    appendFileSync(process.env.GITHUB_OUTPUT, `commit=${commit}\n`);
}

prepare();
