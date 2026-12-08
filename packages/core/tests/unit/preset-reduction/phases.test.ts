import { describe, expect, it } from 'vitest';
import type { PhaseLoad } from '../../../src/index';
import { WARN, allPresets, concrete, expectWarnings, input, level, noTime, phaseOf, reduce, reduceWith, talkInput, talkPresets } from './helpers';

// Adding a phase, and everything that passes through: a preset's `source` adds a phase the input lacks,
// a load adds one only under SourceOrLoad, and every input phase comes back with its timing as it came.

const SOURCE_OR_LOAD = { phaseAddHandling: 'SourceOrLoad' } as const;

describe('preset reduction: phases', () => {
    it("source 'no-time' in the all-phases preset adds a bare no-time phase", () => {
        const reduction = reduce(talkInput({ prPhasesPreset: 'workshop' }), level(allPresets({ workshop: { intro: { source: 'no-time' } } })));

        expect(phaseOf(reduction, 'intro')).toStrictEqual({ source: 'no-time' });
    });

    it("source 'no-time' in a phase preset adds the phase with the fields the ladder gives it", () => {
        const reduction = reduce(
            talkInput({ prPhasesPreset: 'workshop', prIntroPreset: 'welcome' }),
            level({
                cueSets: { 'intro-cues': [WARN] },
                phasePresets: {
                    all: { workshop: { intro: { label: 'Workshop welcome' } } },
                    intro: { welcome: { source: 'no-time', label: 'Welcome', load: 'next', cuesRef: 'intro-cues' } },
                },
            }),
        );

        expect(phaseOf(reduction, 'intro')).toStrictEqual({ source: 'no-time', label: 'Workshop welcome', load: 'next', phaseCues: [WARN] });
    });

    it('source in the phase preset a phasePresetRef names adds the phase', () => {
        const reduction = reduce(
            talkInput({ prPhasesPreset: 'workshop' }),
            level({
                phasePresets: {
                    all: { workshop: { qa: { phasePresetRef: 'qa-open' } } },
                    qa: { 'qa-open': { source: 'no-time', label: 'Questions' } },
                },
            }),
        );

        expect(phaseOf(reduction, 'qa')).toStrictEqual({ source: 'no-time', label: 'Questions' });
    });

    it("source on a phase the input has is ignored, and the calculation's timing stands", () => {
        const reduction = reduce(
            input({ talk: { source: 'fill', minutes: 25, start: 1000, end: 1_501_000 } }, { prTalkPreset: 'short-talk' }),
            level({ phasePresets: { talk: { 'short-talk': { source: 'no-time', label: 'Short talk' } } } }),
        );

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'fill', minutes: 25, start: 1000, end: 1_501_000, label: 'Short talk' });
        expectWarnings(reduction);
    });

    it("under SourceOnly a preset's load adds no phase", () => {
        const reduction = reduce(
            talkInput({ prPhasesPreset: 'workshop', prQaPreset: 'qa-held' }),
            level({
                phasePresets: {
                    all: { workshop: { intro: { load: 'next' } } },
                    qa: { 'qa-held': { load: 'auto-paused', label: 'Questions' } },
                },
            }),
        );

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
    });

    it.each<PhaseLoad>(['auto', 'auto-paused', 'clear', 'ignore', 'next'])(
        'under SourceOrLoad any load from a preset step adds the phase, %s included',
        (load) => {
            const reduction = reduceWith(
                talkInput({ prQaPreset: 'qa-preset' }),
                SOURCE_OR_LOAD,
                false,
                level({ phasePresets: { qa: { 'qa-preset': { load } } } }),
            );

            expect(phaseOf(reduction, 'qa')).toStrictEqual({ source: 'no-time', load });
        },
    );

    it("under SourceOrLoad the all-phases preset's load adds the phase", () => {
        const reduction = reduceWith(
            talkInput({ prPhasesPreset: 'workshop' }),
            SOURCE_OR_LOAD,
            false,
            level(allPresets({ workshop: { intro: { load: 'next', label: 'Welcome' } } })),
        );

        expect(phaseOf(reduction, 'intro')).toStrictEqual({ source: 'no-time', load: 'next', label: 'Welcome' });
    });

    it('a label alone adds no phase', () => {
        const reduction = reduceWith(
            talkInput({ prPhasesPreset: 'workshop', prQaPreset: 'qa-labelled' }),
            SOURCE_OR_LOAD,
            false,
            level({
                phasePresets: {
                    all: { workshop: { intro: { label: 'Welcome', phaseCues: [WARN] } } },
                    qa: { 'qa-labelled': { label: 'Questions' } },
                },
            }),
        );

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
    });

    it('every input phase passes through with its timing, fit and notes as they came', () => {
        const notes = ['≥2 fill normalized'];
        const reduction = reduce({
            prId: 'pr-1',
            prPhasesCalculated: {
                phases: {
                    intro: { source: 'normalized-no-time', minutes: 0, start: 0, end: 0 },
                    talk: { source: 'normalized-fill', minutes: 20, start: 0, end: 1_200_000 },
                    qa: { source: 'concrete', minutes: 10, start: 1_200_000, end: 1_800_000 },
                },
                fit: { fit: 'slack', slackMin: 5 },
                resolverNotes: notes,
            },
            prPhasesPreset: 'missing',
        });

        expect(reduction.timing).toStrictEqual({
            phases: {
                intro: { source: 'normalized-no-time', minutes: 0, start: 0, end: 0 },
                talk: { source: 'normalized-fill', minutes: 20, start: 0, end: 1_200_000 },
                qa: { source: 'concrete', minutes: 10, start: 1_200_000, end: 1_800_000 },
            },
            fit: { fit: 'slack', slackMin: 5 },
            resolverNotes: ['≥2 fill normalized'],
        });
    });

    it('a no-time phase without minutes passes through without them', () => {
        const reduction = reduce(input({ intro: noTime(), talk: concrete() }));

        expect(reduction.timing).toStrictEqual({ phases: { intro: { source: 'no-time' }, talk: { source: 'concrete', minutes: 30 } } });
    });

    it('no phases in gives no phases out', () => {
        expect(reduce(input({})).timing).toStrictEqual({ phases: {} });
    });

    it('with no timing, reduction starts from no phases: a no-time preset adds its phase, a preset with no source adds nothing', () => {
        const reduction = reduce(
            { prId: 'pr-1', prIntroPreset: 'welcome', prTalkPreset: 'long-talk' },
            level({
                phasePresets: {
                    intro: { welcome: { source: 'no-time', label: 'Welcome', load: 'next' } },
                    talk: { 'long-talk': { label: 'Long talk' } },
                },
            }),
        );

        expect(reduction.timing).toStrictEqual({ phases: { intro: { source: 'no-time', label: 'Welcome', load: 'next' } } });
        expectWarnings(reduction);
    });

    it('with no prId, reduction is the same: its timing, warnings and trace', () => {
        const phases = { intro: noTime({ cuesRef: 'gone' }), talk: concrete(30, { cuesRef: 'gone' }) };
        const keys = { prPhasesPreset: 'gone', prTalkPreset: 'long-talk' };
        const library = level(talkPresets({ 'long-talk': { label: 'Long talk', cuesRef: 'gone' } }));

        const withId = reduceWith(input(phases, keys), undefined, true, library);
        const withoutId = reduceWith({ prPhasesCalculated: { phases }, ...keys }, undefined, true, library);

        expectWarnings(withId, ['KeyNotFound', undefined, 'gone'], ['RefNotFound', 'intro', 'gone'], ['RefNotFound', 'talk', 'gone']);
        expect(withId.trace?.length, 'a trace').toBeGreaterThan(0);
        expect(withoutId).toStrictEqual(withId);
    });

    it('warnings never reach the resolver notes', () => {
        const reduction = reduce({
            prId: 'pr-1',
            prPhasesCalculated: { phases: { talk: concrete(30, { cuesRef: 'gone' }) }, fit: { fit: 'exact' }, resolverNotes: [] },
            prTalkPreset: 'gone-too',
        });

        expect(reduction.warnings).toHaveLength(2);
        expect(reduction.timing.resolverNotes).toStrictEqual([]);
    });

    it('the input is never changed', () => {
        const presentation = input({ talk: concrete(30, { cuesRef: 'talk-standard' }) }, { prQaPreset: 'qa-open' });
        const library = { cueSets: { 'talk-standard': [WARN] }, phasePresets: { qa: { 'qa-open': { source: 'no-time' as const } } } };
        const before = JSON.stringify([presentation, library]);

        reduce(presentation, level(library));

        expect(JSON.stringify([presentation, library])).toBe(before);
    });
});
