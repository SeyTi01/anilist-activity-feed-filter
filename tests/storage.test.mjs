import { expect } from 'chai';
import { defaultSettings } from '../src/settings.mjs';
import { createStorage, SettingsConflictError } from '../src/storage.mjs';
import { createManager } from './fixtures/index.mjs';

const primary = 'activityFeedFilter.settings';
const backup = 'activityFeedFilter.previous';

function edited() {
    const settings = defaultSettings();

    settings.shared.groups.push(['images', 'unliked']);

    return settings;
}

describe('Userscript manager settings', () => {
    it('never writes on first use and distinguishes saved defaults after a reload or update', () => {
        const { api, storage, values } = createManager();

        expect(storage.read()).to.deep.equal({ status: 'empty', settings: null, previous: null });
        expect(values.size).to.equal(0);
        const draft = defaultSettings();
        const saved = storage.save(draft);

        draft.shared.groups.push(['images']);
        expect(saved).to.deep.equal(defaultSettings());
        saved.targetLoadCount = 100;
        const updated = createStorage(api);

        expect(updated.read()).to.deep.equal({ status: 'saved', settings: defaultSettings(), previous: null });
    });

    it('keeps the previous distinct confirmed settings across updates and can restore either direction', () => {
        const { api, storage } = createManager(defaultSettings());

        storage.save(edited());
        storage.save(edited());
        const updated = createStorage(api);

        expect(updated.read().previous).to.deep.equal(defaultSettings());
        expect(updated.restore()).to.deep.equal(defaultSettings());
        expect(updated.read().settings).to.deep.equal(defaultSettings());
        expect(updated.restore()).to.deep.equal(edited());
    });

    it('validates drafts and never stores unexpected fields or the source of an import', () => {
        const { storage, values } = createManager();

        expect(() => storage.save({ ...edited(), source: 'raw script' })).to.throw(/source/);
        expect(() => storage.save({ ...edited(), targetLoadCount: 0 })).to.throw(/targetLoadCount/);
        expect(() => storage.restore()).to.throw(/No previous/);
        expect(values.size).to.equal(0);
    });

    it('can read the first schema as a manager object and saves canonical JSON only on confirmation', () => {
        const { storage, values } = createManager(defaultSettings());
        const original = defaultSettings();

        values.set(primary, original);
        const read = storage.read();

        read.settings.targetLoadCount++;
        expect(values.get(primary)).to.equal(original);
        expect(original.targetLoadCount).to.equal(2);
        storage.save(read.settings);
        expect(JSON.parse(values.get(primary))).to.deep.equal(read.settings);
        expect(storage.restore()).to.deep.equal(original);
    });

    for (const [description, raw] of [
        ['partial JSON', '{'],
        ['a null manager value', null],
        ['null data', 'null'],
        ['missing fields', '{}'],
        ['invalid target', JSON.stringify({ ...edited(), targetLoadCount: null })],
    ]) {
        it('offers recovery without using or replacing ' + description, () => {
            const { storage, values } = createManager(defaultSettings());

            storage.save(edited());
            values.set(primary, raw);
            expect(storage.read()).to.include({ status: 'damaged', settings: null });
            expect(values.get(primary)).to.equal(raw);
            expect(storage.restore()).to.deep.equal(defaultSettings());
            expect(storage.read().settings).to.deep.equal(defaultSettings());
        });
    }

    for (const slot of ['current', 'previous']) {
        it(`blocks saving and recovery over a newer ${slot} schema`, () => {
            const { storage, values } = createManager(defaultSettings());

            storage.save(edited());
            const future = JSON.stringify({ schemaVersion: 999, unknown: true });

            values.set(slot === 'current' ? primary : backup, future);
            const snapshot = new Map(values);

            expect(storage.read().status).to.equal('future');
            expect(() => storage.save(edited())).to.throw(/newer script/);
            expect(() => storage.restore(edited(), defaultSettings())).to.throw(/newer script/);
            expect(values).to.deep.equal(snapshot);
        });
    }

    it('handles missing grants and read errors without guessing that storage is empty', () => {
        const { api, values } = createManager();

        const fail = () => {
            throw new Error('Access denied');
        };

        for (const permissions of [undefined, { getValue: api.getValue }, { setValue: api.setValue }, { ...api, getValue: fail }]) {
            const storage = createStorage(permissions);

            expect(storage.read()).to.include({ status: 'unavailable', settings: null });
            expect(() => storage.save(edited())).to.throw(/permissions/);
            expect(() => storage.restore(edited(), defaultSettings())).to.throw(/permissions/);
        }

        expect(values.size).to.equal(0);
    });

    it('never touches the working copy when writing the recovery copy fails', () => {
        const { api, values } = createManager(edited());
        const attempted = [];
        const storage = createStorage({
            ...api,
            setValue(name, value) {
                attempted.push(name);

                if (name !== backup) {
                    values.set(name, value);
                }
            },
        });

        expect(() => storage.save(defaultSettings())).to.throw(/verify/);
        expect(attempted).to.include(backup);
        expect(attempted).not.to.include(primary);
        expect(storage.read().settings).to.deep.equal(edited());
    });

    for (const failure of ['ignored', 'partial', 'exception']) {
        it(`rejects a write on ${failure} failure and leaves working settings available`, () => {
            const { api } = createManager(edited());
            let fail = true;
            const storage = createStorage({
                ...api,
                setValue(key, value) {
                    if (key !== primary || !fail) {
                        api.setValue(key, value);
                    } else {
                        fail = false;

                        if (failure === 'partial') {
                            api.setValue(key, value.slice(0, -1));
                        } else if (failure === 'exception') {
                            throw new Error('Write blocked');
                        }
                    }
                },
            });

            expect(() => storage.save(defaultSettings())).to.throw(/verify/);
            expect(storage.read().settings).to.deep.equal(edited());
            expect(createStorage(api).read().settings).to.deep.equal(edited());
        });
    }

    it('does not activate a first save on reload if verifying it threw after the write succeeded', () => {
        const { api, storage, values } = createManager();
        const broken = createStorage({
            ...api,
            getValue(key) {
                if (key === primary && values.has(key)) {
                    throw new Error('Verification unavailable');
                }

                return api.getValue(key);
            },
        });

        expect(() => broken.save(edited())).to.throw(/verify/);
        expect(storage.read().status).to.equal('empty');
        expect(storage.save(defaultSettings())).to.deep.equal(defaultSettings());
        expect(storage.read().previous).to.be.null;
    });

    it('keeps the previous settings if a read and save reorder fields', () => {
        const { storage, values } = createManager(defaultSettings());

        storage.save(edited());
        const snapshot = storage.read();

        values.set(primary, JSON.stringify(edited()));
        storage.save(Object.fromEntries(Object.entries(edited()).reverse()), snapshot);
        expect(storage.read().previous).to.deep.equal(defaultSettings());
    });

    it('protects another tab’s first save when the editor opened with empty storage', () => {
        const { storage, values } = createManager();
        const empty = storage.read();

        storage.save(edited());
        const saved = new Map(values);

        expect(() => storage.save(defaultSettings(), empty)).to.throw(SettingsConflictError);
        expect(values).to.deep.equal(saved);
    });

    it('checks both copies when intervening saves return to the same current settings', () => {
        const { storage, values } = createManager(defaultSettings());
        const imported = edited();

        storage.save(imported);
        const snapshot = storage.read();

        storage.save({ ...imported, targetLoadCount: 7 });
        storage.save(imported);
        const saved = new Map(values);

        expect(() => storage.save(snapshot.previous, snapshot)).to.throw(SettingsConflictError);
        expect(() => storage.restore(imported, snapshot.previous)).to.throw(/changed since import/);
        expect(values).to.deep.equal(saved);
        values.delete(backup);
        expect(() => storage.restore(imported, snapshot.previous)).to.throw(/changed since import.*Open Filters/);
    });

    for (const slot of [primary, backup]) {
        it('can retry a failed restore after a partial write to ' + slot, () => {
            const { api, storage } = createManager(defaultSettings());

            storage.save(edited());
            const broken = createStorage({
                ...api,
                setValue: (key, value) => api.setValue(key, key === slot ? '{' : value),
            });

            expect(() => broken.restore()).to.throw(/verify/);
            expect(storage.read()).to.deep.equal({ status: 'saved', settings: edited(), previous: defaultSettings() });
            expect(storage.restore()).to.deep.equal(defaultSettings());
            expect(storage.read().previous).to.deep.equal(edited());
        });
    }

    it('retains the working rules and recovery pair when the final commit is interrupted', () => {
        const { api, storage } = createManager(defaultSettings());

        storage.save(edited());
        const broken = createStorage({
            ...api,
            setValue(key, value) {
                if (value !== null) {
                    api.setValue(key, value);
                }
            },
        });

        expect(() => broken.restore()).to.throw(/Previous settings are available in Import & export/);
        expect(storage.read()).to.deep.equal({ status: 'saved', settings: edited(), previous: defaultSettings() });
        expect(storage.restore()).to.deep.equal(defaultSettings());
    });

    it('does not turn a damaged configuration into a first use prompt on interrupted recovery', () => {
        const { api, values, storage } = createManager(defaultSettings());

        storage.save(edited());
        values.set(primary, '{');
        const broken = createStorage({
            ...api,
            setValue: (key, value) => api.setValue(key, key === primary ? '{' : value),
        });

        expect(() => broken.restore()).to.throw(/verify/);
        expect(storage.read().status).to.equal('damaged');
        expect(storage.read().previous).to.deep.equal(defaultSettings());
        expect(storage.restore()).to.deep.equal(defaultSettings());
    });
});
