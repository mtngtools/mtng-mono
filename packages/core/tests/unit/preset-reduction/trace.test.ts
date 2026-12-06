import { describe, expect, it } from 'vitest';
import type { PresetReduction, PresetReductionInput, PhaseLevel } from '../../../src/index';
import { PROTECT_QA, WARN, allPresets, concrete, cueSets, input, level, reduce, reduceWith, talkInput, talkPresets, traceOf } from './helpers';

// The trace's contents, which the shared set doesn't cover: where each field came from, keys a higher
// level hid, blank keys skipped, each phase's origin, a source ignored and an add blocked.

const traced = (reductionInput: PresetReductionInput, ...levels: PhaseLevel[]): PresetReduction =>
    reduceWith(reductionInput, undefined, true, ...levels);

const fieldSources = (reduction: PresetReduction) =>
    Object.fromEntries(traceOf(reduction, 'FieldSource').map((entry) => [entry.field, entry]));

describe('preset reduction: the trace', () => {
    it('there is no trace unless the call asks for one', () => {
        expect(reduce(talkInput())).not.toHaveProperty('trace');
        expect(reduceWith(talkInput(), undefined, false)).not.toHaveProperty('trace');
        expect(traced(talkInput()).trace).toBeInstanceOf(Array);
    });

    it("a field from the input names the presentation's own input, with no position", () => {
        const reduction = traced(input({ talk: concrete(30, { label: 'Keynote' }) }));

        expect(fieldSources(reduction).label).toStrictEqual({
            kind: 'FieldSource', phase: 'talk', field: 'label', step: 1, levelName: 'presentation-data',
        });
    });

    it('a field from a preset names its step, level and key', () => {
        const reduction = traced(
            talkInput({ prPhasesPreset: 'workshop', prTalkPreset: 'short-talk' }),
            level(allPresets({ workshop: { talk: { label: 'Workshop' } } })),
            level(talkPresets({ 'short-talk': { load: 'auto' } }), 'meeting-data'),
        );

        const fields = fieldSources(reduction);
        expect(fields.label).toStrictEqual({
            kind: 'FieldSource', phase: 'talk', field: 'label', step: 2, levelPosition: 1, levelName: 'session-data', key: 'workshop',
        });
        expect(fields.load).toStrictEqual({
            kind: 'FieldSource', phase: 'talk', field: 'load', step: 3, levelPosition: 2, levelName: 'meeting-data', key: 'short-talk',
        });
    });

    it('a field no step sets comes from step 6', () => {
        const entries = traceOf(traced(talkInput()), 'FieldSource');

        expect(entries.map((entry) => entry.field)).toStrictEqual(['label', 'load', 'phaseCues', 'timerHints']);
        for (const entry of entries) {
            expect(entry.step).toBe(6);
            expect(entry).not.toHaveProperty('levelPosition');
            expect(entry).not.toHaveProperty('key');
        }
    });

    it('a field from a ref names the set, and says which ref led there', () => {
        const reduction = traced(
            input({ talk: concrete(30, { cuesRef: 'talk-standard' }) }, { prTalkPreset: 'long-talk' }),
            level(cueSets({ 'talk-standard': [WARN] })),
            level({ phasePresets: { talk: { 'long-talk': { timerHintsRef: 'talk-protect' } } }, hintSets: { 'talk-protect': [PROTECT_QA] } }, 'meeting-data'),
        );

        const fields = fieldSources(reduction);
        expect(fields.phaseCues).toMatchObject({ step: 1, levelPosition: 1, levelName: 'session-data', key: 'talk-standard' });
        expect(fields.phaseCues?.detail).toContain('cuesRef');
        expect(fields.phaseCues?.detail).toContain('presentation-data');
        expect(fields.timerHints).toMatchObject({ step: 3, levelPosition: 2, levelName: 'meeting-data', key: 'talk-protect' });
        expect(fields.timerHints?.detail).toContain('timerHintsRef');
        expect(fields.timerHints?.detail).toContain('long-talk');
    });

    it('a phase preset named by a phasePresetRef says so', () => {
        const reduction = traced(
            talkInput({ prPhasesPreset: 'workshop' }),
            level({
                phasePresets: {
                    all: { workshop: { talk: { phasePresetRef: 'long-talk' } } },
                    talk: { 'long-talk': { label: 'Long talk' } },
                },
            }),
        );

        expect(fieldSources(reduction).label).toMatchObject({ step: 3, key: 'long-talk' });
        expect(fieldSources(reduction).label?.detail).toContain('phasePresetRef');
    });

    it('a key a higher level hid is traced at its own level', () => {
        const reduction = traced(
            talkInput({ prTalkPreset: 'standard-talk' }),
            level(talkPresets({ 'standard-talk': { label: 'Session talk' } })),
            level(talkPresets({ other: { label: 'Other' } }), 'room-data'),
            level(talkPresets({ 'standard-talk': { label: 'Meeting talk' } }), 'meeting-data'),
        );

        const hidden = traceOf(reduction, 'HiddenKey');
        expect(hidden).toHaveLength(1);
        expect(hidden[0]).toMatchObject({ phase: 'talk', field: 'prTalkPreset', levelPosition: 3, levelName: 'meeting-data', key: 'standard-talk' });
        expect(hidden[0]?.detail).toContain('level 1');
    });

    it('a blank key skipped is traced where it was written', () => {
        const reduction = traced(
            talkInput({ prPhasesPreset: ' ', prTalkPreset: 'short-talk' }),
            level(talkPresets({ 'short-talk': { cuesRef: '\t' } })),
        );

        const skipped = traceOf(reduction, 'BlankKeySkipped');
        expect(skipped).toContainEqual({ kind: 'BlankKeySkipped', field: 'prPhasesPreset', step: 2, levelName: 'presentation-data' });
        expect(skipped).toContainEqual({
            kind: 'BlankKeySkipped', phase: 'talk', field: 'cuesRef', step: 3, levelPosition: 1, levelName: 'session-data', key: 'short-talk',
        });
        expect(reduction.warnings).toStrictEqual([]);
    });

    it('an input phase is traced as from the input', () => {
        expect(traceOf(traced(talkInput()), 'PhaseOrigin')).toStrictEqual([
            { kind: 'PhaseOrigin', phase: 'talk', step: 1, levelName: 'presentation-data', detail: 'in the input' },
        ]);
    });

    it('an added phase is traced with the step and what added it', () => {
        const reduction = reduceWith(
            talkInput({ prPhasesPreset: 'workshop', prQaPreset: 'qa-held' }),
            { phaseAddHandling: 'SourceOrLoad' },
            true,
            level({ phasePresets: { all: { workshop: { intro: { source: 'no-time' } } }, qa: { 'qa-held': { load: 'auto-paused' } } } }),
        );

        const origins = Object.fromEntries(traceOf(reduction, 'PhaseOrigin').map((entry) => [entry.phase, entry]));
        expect(origins.intro).toStrictEqual({
            kind: 'PhaseOrigin', phase: 'intro', field: 'source', step: 2, levelPosition: 1, levelName: 'session-data', key: 'workshop', detail: 'added by source',
        });
        expect(origins.qa).toStrictEqual({
            kind: 'PhaseOrigin', phase: 'qa', field: 'load', step: 3, levelPosition: 1, levelName: 'session-data', key: 'qa-held', detail: 'added by load',
        });
    });

    it('a source on a phase the input has is traced as ignored', () => {
        const reduction = traced(talkInput({ prTalkPreset: 'short-talk' }), level(talkPresets({ 'short-talk': { source: 'no-time' } })));

        const ignored = traceOf(reduction, 'SourceIgnored');
        expect(ignored).toHaveLength(1);
        expect(ignored[0]).toMatchObject({ phase: 'talk', field: 'source', step: 3, key: 'short-talk' });
    });

    it('a load under SourceOnly is traced as an add blocked', () => {
        const reduction = traced(talkInput({ prIntroPreset: 'intro-next' }), level({ phasePresets: { intro: { 'intro-next': { load: 'next' } } } }));

        const blocked = traceOf(reduction, 'AddBlocked');
        expect(blocked).toHaveLength(1);
        expect(blocked[0]).toMatchObject({ phase: 'intro', field: 'load', step: 3, key: 'intro-next' });
        expect(blocked[0]?.detail).toContain('SourceOnly');
        expect(traceOf(reduction, 'PhaseOrigin').filter((entry) => entry.phase === 'intro')).toStrictEqual([]);
    });

    it('an unnamed level is traced by position alone', () => {
        const reduction = traced(talkInput({ prTalkPreset: 'short-talk' }), level(talkPresets({ 'short-talk': { label: 'Short talk' } }), null));

        expect(fieldSources(reduction).label).toMatchObject({ levelPosition: 1 });
        expect(fieldSources(reduction).label).not.toHaveProperty('levelName');
    });

    it('an entry holds only the members it has', () => {
        const trace = traced(talkInput({ prTalkPreset: 'gone' })).trace ?? [];
        expect(trace.length).toBeGreaterThan(0);
        for (const entry of trace) {
            for (const value of Object.values(entry)) expect(value).not.toBeUndefined();
        }
    });
});
