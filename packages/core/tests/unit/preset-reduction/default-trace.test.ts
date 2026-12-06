import { describe, expect, it } from 'vitest';
import type { PhaseLevel, PresetReducerOptions, PresetReduction, PresetReductionInput } from '../../../src/index';
import { WARN, expectWarnings, input, concrete, level, reduceWith, talkInput, traceOf } from './helpers';

// What the trace says about the defaults: each gate's check and its evidence, the level that set each
// default key, a default key a higher level hid, a same-kind skip, and an add a gate blocked.

const traced = (reductionInput: PresetReductionInput, options: PresetReducerOptions | undefined, ...levels: PhaseLevel[]): PresetReduction =>
    reduceWith(reductionInput, options, true, ...levels);

const gates = (reduction: PresetReduction) => traceOf(reduction, 'DefaultCheck').filter((entry) => entry.field === undefined);

describe('preset reduction: the defaults in the trace', () => {
    it("each gate's check is traced per phase, with the option, its evidence and its result", () => {
        const reduction = traced(talkInput(), { cueHintDefaultHandling: 'IfNothingSet' }, level({ defaultKeys: { phasePresets: { talk: 'long-talk' } }, phasePresets: { talk: { 'long-talk': { label: 'Long talk' } } } }));

        const talk = gates(reduction).filter((entry) => entry.phase === 'talk');
        expect(talk.map((entry) => entry.step)).toStrictEqual([4, 5]);
        expect(talk[0]?.detail).toContain('PresetDefaultHandling is Always');
        expect(talk[0]?.detail).toContain('the defaults apply');
        expect(talk[1]?.detail).toContain('CueHintDefaultHandling is IfNothingSet');
        expect(talk[1]?.detail).toContain('label');
        expect(talk[1]?.detail).toContain('the defaults do not apply');
        for (const entry of talk) {
            expect(entry).not.toHaveProperty('levelPosition');
            expect(entry).not.toHaveProperty('key');
        }
    });

    it("a phase that doesn't exist has its step 4 gate traced, and no step 5 gate", () => {
        const qa = gates(traced(talkInput(), { presetDefaultHandling: 'IfPhaseExists' })).filter((entry) => entry.phase === 'qa');

        expect(qa).toHaveLength(1);
        expect(qa[0]).toMatchObject({ step: 4 });
        expect(qa[0]?.detail).toContain('the phase does not exist');
    });

    it('the level that set a default key is traced, with where the key resolved', () => {
        const reduction = traced(
            talkInput(),
            undefined,
            level({ defaultKeys: { cueSets: { talk: 'talk-standard' } } }),
            level({ cueSets: { 'talk-standard': [WARN] } }, 'meeting-data'),
        );

        const sources = traceOf(reduction, 'DefaultKeySource');
        expect(sources).toHaveLength(1);
        expect(sources[0]).toMatchObject({
            phase: 'talk', field: 'defaultKeys.cueSets.talk', step: 5, levelPosition: 1, levelName: 'session-data', key: 'talk-standard',
        });
        expect(sources[0]?.detail).toContain('meeting-data');
    });

    it('a default key that gave way is traced too, and the one that won after it', () => {
        const reduction = traced(
            talkInput(),
            undefined,
            level({ defaultKeys: { cueSets: { talk: 'gone' } } }),
            level({ defaultKeys: { cueSets: { talk: 'talk-standard' } }, cueSets: { 'talk-standard': [WARN] } }, 'meeting-data'),
        );

        const sources = traceOf(reduction, 'DefaultKeySource');
        expect(sources.map((entry) => [entry.levelName, entry.key])).toStrictEqual([['session-data', 'gone'], ['meeting-data', 'talk-standard']]);
        expect(sources[0]?.detail).toContain('finds nothing');
        expect(traceOf(reduction, 'HiddenKey')).toStrictEqual([]);
    });

    it('a default key a higher level hid is traced at its own level', () => {
        const reduction = traced(
            talkInput(),
            undefined,
            level({ defaultKeys: { phasePresets: { all: 'session-all' } }, phasePresets: { all: { 'session-all': { talk: { label: 'Session' } } } } }),
            level({ defaultKeys: { phasePresets: { all: 'meeting-all' } } }, 'meeting-data'),
        );

        const hidden = traceOf(reduction, 'HiddenKey');
        expect(hidden).toHaveLength(1);
        expect(hidden[0]).toMatchObject({ field: 'defaultKeys.phasePresets.all', step: 4, levelPosition: 2, levelName: 'meeting-data', key: 'meeting-all' });
        expect(hidden[0]?.detail).toContain('level 1');
    });

    it('a blank default key is traced as skipped where it was written', () => {
        const reduction = traced(talkInput(), undefined, level({ defaultKeys: { cueSets: { talk: ' ' } } }));

        expect(traceOf(reduction, 'BlankKeySkipped')).toContainEqual({
            kind: 'BlankKeySkipped', phase: 'talk', field: 'defaultKeys.cueSets.talk', step: 5, levelPosition: 1, levelName: 'session-data',
        });
        expect(traceOf(reduction, 'DefaultKeySource')).toStrictEqual([]);
    });

    it('a same-kind skip is traced on the default key it skips, naming the named preset', () => {
        const reduction = traced(
            talkInput({ prTalkPreset: 'named' }),
            undefined,
            level({ defaultKeys: { phasePresets: { talk: 'default-talk' } }, phasePresets: { talk: { named: { label: 'Named' }, 'default-talk': { load: 'auto' } } } }),
        );

        const skips = traceOf(reduction, 'DefaultCheck').filter((entry) => entry.field !== undefined);
        expect(skips).toHaveLength(1);
        expect(skips[0]).toMatchObject({ phase: 'talk', field: 'defaultKeys.phasePresets.talk', step: 4, levelName: 'session-data', key: 'named' });
        expect(skips[0]?.detail).toContain('skipped');
    });

    it('no same-kind skip is traced when no level sets the default key', () => {
        const reduction = traced(talkInput({ prTalkPreset: 'named' }), undefined, level({ phasePresets: { talk: { named: { label: 'Named' } } } }));

        expect(traceOf(reduction, 'DefaultCheck').filter((entry) => entry.field !== undefined)).toStrictEqual([]);
    });

    it('a field from a default is traced with step 4 or 5 and the default key that named it', () => {
        const reduction = traced(talkInput(), undefined, level({
            defaultKeys: { phasePresets: { talk: 'long-talk' }, cueSets: { talk: 'talk-standard' } },
            phasePresets: { talk: { 'long-talk': { label: 'Long talk' } } },
            cueSets: { 'talk-standard': [WARN] },
        }));

        const fields = Object.fromEntries(traceOf(reduction, 'FieldSource').map((entry) => [entry.field, entry]));
        expect(fields.label).toMatchObject({ step: 4, levelName: 'session-data', key: 'long-talk' });
        expect(fields.label?.detail).toContain('defaultKeys.phasePresets.talk');
        expect(fields.phaseCues).toMatchObject({ step: 5, levelName: 'session-data', key: 'talk-standard' });
    });

    it('a phase a default preset added is traced with step 4', () => {
        const reduction = traced(talkInput(), undefined, level({
            defaultKeys: { phasePresets: { intro: 'intro-next' } },
            phasePresets: { intro: { 'intro-next': { source: 'no-time', load: 'next' } } },
        }));

        expect(traceOf(reduction, 'PhaseOrigin').find((entry) => entry.phase === 'intro')).toMatchObject({
            field: 'source', step: 4, levelName: 'session-data', key: 'intro-next', detail: 'added by source',
        });
    });

    it('an add a gate blocked is traced, with the gate', () => {
        const reduction = traced(talkInput(), { presetDefaultHandling: 'IfPhaseExists' }, level({
            defaultKeys: { phasePresets: { intro: 'intro-next' } },
            phasePresets: { intro: { 'intro-next': { source: 'no-time', load: 'next' } } },
        }));

        const blocked = traceOf(reduction, 'AddBlocked');
        expect(blocked).toHaveLength(1);
        expect(blocked[0]).toMatchObject({ phase: 'intro', field: 'source', step: 4, levelName: 'session-data', key: 'intro-next' });
        expect(blocked[0]?.detail).toContain('IfPhaseExists');
        expect(traceOf(reduction, 'PhaseOrigin').filter((entry) => entry.phase === 'intro')).toStrictEqual([]);
    });

    it('looking up a gated default for the trace writes no warning and no other entry', () => {
        const reduction = traced(talkInput(), { presetDefaultHandling: 'Never' }, level({
            defaultKeys: { phasePresets: { intro: 'gone' } },
        }));

        expectWarnings(reduction);
        expect(traceOf(reduction, 'DefaultKeySource')).toStrictEqual([]);
        expect(traceOf(reduction, 'AddBlocked')).toStrictEqual([]);
    });

    it("looking up a gated default for the trace holds back no warning a later phase needs", () => {
        const levels = [level({ defaultKeys: { phasePresets: { all: 'gone' } } })];
        const presentation = input({ talk: concrete() });
        const options: PresetReducerOptions = { presetDefaultHandling: 'IfPhaseExists' };

        const withTrace = traced(presentation, options, ...levels);
        const without = reduceWith(presentation, options, false, ...levels);

        expectWarnings(withTrace, ['KeyNotFound', undefined, 'gone']);
        expect(withTrace.warnings).toStrictEqual(without.warnings);
        expect(withTrace.timing).toStrictEqual(without.timing);
    });
});
