import { describe, expect, it } from 'vitest';
import type { AgendaPhase, AllPhasesPresetPhase, PhasePreset } from '../../../src/index';
import { PROTECT_QA, TIMES_UP, WARN, allPresets, concrete, expectWarnings, input, level, noTime, phaseOf, reduce, reduceWith, talkInput, talkPresets } from './helpers';

// The warnings: what writes each, that a key or ref warns only when the ladder needs its answer, once
// per (kind, phase, key), and that no text quotes a field's value.

/**
 * A phase preset carrying a phasePresetRef: a chain. The library types refuse it as an object literal,
 * so it reaches a library the way a widened value does.
 */
const chained = (body: AllPhasesPresetPhase): PhasePreset => body;

describe('preset reduction: warnings', () => {
    it('each presentation key that finds nothing warns, and the all-phases key has no phase', () => {
        const reduction = reduce(input(
            { intro: noTime(), talk: concrete(), qa: concrete(10) },
            { prPhasesPreset: 'workshop', prIntroPreset: 'welcome', prTalkPreset: 'short-talk', prQaPreset: 'qa-remaining' },
        ));

        expectWarnings(
            reduction,
            ['KeyNotFound', undefined, 'workshop'],
            ['KeyNotFound', 'intro', 'welcome'],
            ['KeyNotFound', 'talk', 'short-talk'],
            ['KeyNotFound', 'qa', 'qa-remaining'],
        );
        expect(reduction.warnings.find((warning) => warning.key === 'workshop')).not.toHaveProperty('phase');
    });

    it('each ref that finds nothing warns, phasePresetRef included', () => {
        const reduction = reduce(
            input({ talk: concrete(30, { cuesRef: 'talk-cues', timerHintsRef: 'talk-hints' }) }, { prPhasesPreset: 'workshop' }),
            level(allPresets({ workshop: { talk: { phasePresetRef: 'long-tlak' } } })),
        );

        expectWarnings(
            reduction,
            ['RefNotFound', 'talk', 'talk-cues'],
            ['RefNotFound', 'talk', 'talk-hints'],
            ['RefNotFound', 'talk', 'long-tlak'],
        );
    });

    it('a warning is written once per kind, phase and key', () => {
        const reduction = reduce(
            input({ intro: noTime({ cuesRef: 'old' }), talk: concrete(30, { cuesRef: 'old' }) }, { prPhasesPreset: 'gone', prTalkPreset: 'long-talk' }),
            level(talkPresets({ 'long-talk': { label: 'Long talk', cuesRef: 'old' } })),
        );

        expect(reduction.warnings).toHaveLength(3);
        expectWarnings(reduction, ['KeyNotFound', undefined, 'gone'], ['RefNotFound', 'intro', 'old'], ['RefNotFound', 'talk', 'old']);
    });

    it('a ref beside an inline array, or below the step that won, never warns', () => {
        const reduction = reduce(
            input({ talk: concrete(30, { phaseCues: [WARN], cuesRef: 'talk-old', timerHints: [PROTECT_QA] }) }, { prTalkPreset: 'long-talk' }),
            level(talkPresets({ 'long-talk': { label: 'Long talk', cuesRef: 'talk-old', timerHintsRef: 'talk-protect-old' } })),
        );

        expect(phaseOf(reduction, 'talk').label).toBe('Long talk');
        expectWarnings(reduction);
    });

    it('a ref in a preset for a phase never output never warns', () => {
        const reduction = reduce(
            talkInput({ prPhasesPreset: 'workshop', prIntroPreset: 'intro-held' }),
            level({
                phasePresets: {
                    all: { workshop: { qa: { load: 'auto', phasePresetRef: 'qa-gone', cuesRef: 'qa-cues-gone' } } },
                    intro: { 'intro-held': { load: 'next', cuesRef: 'intro-old' } },
                },
            }),
        );

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
        expectWarnings(reduction);
    });

    it('a ref for an added phase warns', () => {
        const reduction = reduce(
            talkInput({ prIntroPreset: 'welcome' }),
            level({ phasePresets: { intro: { welcome: { source: 'no-time', cuesRef: 'intro-old' } } } }),
        );

        expect(phaseOf(reduction, 'intro').source).toBe('no-time');
        expectWarnings(reduction, ['RefNotFound', 'intro', 'intro-old']);
    });

    it('a presentation key for a phase the input lacks warns, because it could add the phase', () => {
        const reduction = reduce(talkInput({ prIntroPreset: 'welcome' }));

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
        expectWarnings(reduction, ['KeyNotFound', 'intro', 'welcome']);
    });

    it('a key no step needs never warns', () => {
        const full: AgendaPhase = { source: 'concrete', minutes: 10, label: 'Set', load: 'auto', phaseCues: [WARN], timerHints: [PROTECT_QA] };

        const reduction = reduce(input({ intro: full, talk: full, qa: full }, { prPhasesPreset: 'gone', prTalkPreset: 'also-gone' }));

        expectWarnings(reduction);
    });

    it("under SourceOrLoad, a phase key no field needs after step 2's load added the phase never warns", () => {
        const reduction = reduceWith(
            talkInput({ prPhasesPreset: 'workshop', prQaPreset: 'qa-gone' }),
            { phaseAddHandling: 'SourceOrLoad' },
            false,
            level(allPresets({ workshop: { qa: { load: 'auto', label: 'Questions', phaseCues: [], timerHints: [] } } })),
        );

        expect(phaseOf(reduction, 'qa')).toStrictEqual({ source: 'no-time', load: 'auto', label: 'Questions', phaseCues: [], timerHints: [] });
        expectWarnings(reduction);
    });

    it("a phasePresetRef the presentation's phase key overrules is never looked up", () => {
        const reduction = reduce(
            talkInput({ prPhasesPreset: 'workshop', prTalkPreset: 'short-talk' }),
            level({
                phasePresets: {
                    all: { workshop: { talk: { phasePresetRef: 'long-tlak' } } },
                    talk: { 'short-talk': { label: 'Short talk' } },
                },
            }),
        );

        expect(phaseOf(reduction, 'talk').label).toBe('Short talk');
        expectWarnings(reduction);
    });

    it('a chain from a named phase preset is ignored, with a warning', () => {
        const reduction = reduce(
            talkInput({ prTalkPreset: 'long-talk' }),
            level(talkPresets({
                'long-talk': chained({ label: 'Long talk', phasePresetRef: 'short-talk' }),
                'short-talk': { load: 'auto' },
            })),
        );

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Long talk' });
        expectWarnings(reduction, ['ChainIgnored', 'talk', 'short-talk']);
    });

    it('a chain from the phase preset a phasePresetRef names is ignored, with a warning', () => {
        const reduction = reduce(
            talkInput({ prPhasesPreset: 'workshop' }),
            level({
                phasePresets: {
                    all: { workshop: { talk: { phasePresetRef: 'long-talk' } } },
                    talk: {
                        'long-talk': chained({ label: 'Long talk', phasePresetRef: 'short-talk' }),
                        'short-talk': { load: 'auto' },
                    },
                },
            }),
        );

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Long talk' });
        expectWarnings(reduction, ['ChainIgnored', 'talk', 'short-talk']);
    });

    it('a chain warns once per phase and name, and not for a phase never output', () => {
        const chain = chained({ label: 'Chained', phasePresetRef: 'other' });

        const reduction = reduce(
            input({ talk: concrete(), qa: concrete(10) }, { prIntroPreset: 'chained', prTalkPreset: 'chained', prQaPreset: 'chained' }),
            level({ phasePresets: { intro: { chained: chain }, talk: { chained: chain }, qa: { chained: chain } } }),
        );

        expectWarnings(reduction, ['ChainIgnored', 'talk', 'other'], ['ChainIgnored', 'qa', 'other']);
    });

    it('a blank chain is not a chain', () => {
        const reduction = reduce(
            talkInput({ prTalkPreset: 'long-talk' }),
            level(talkPresets({ 'long-talk': chained({ label: 'Long talk', phasePresetRef: ' ' }) })),
        );

        expectWarnings(reduction);
    });

    it('an ambiguous ref in a preset for a phase never output never warns', () => {
        const reduction = reduceWith(
            talkInput({ prPhasesPreset: 'workshop' }),
            { keyCaseHandling: 'IgnoreCase' },
            false,
            level({
                phasePresets: {
                    all: { workshop: { qa: { phasePresetRef: 'QA-HELD' } } },
                    qa: { 'Qa-held': { label: 'One' }, 'qa-held': { label: 'Two' } },
                },
            }),
        );

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
        expectWarnings(reduction);
    });

    it('an ambiguous presentation key for a phase the input lacks warns', () => {
        const reduction = reduceWith(
            talkInput({ prQaPreset: 'QA-HELD' }),
            { keyCaseHandling: 'IgnoreCase' },
            false,
            level({ phasePresets: { qa: { 'Qa-held': { label: 'One' }, 'qa-held': { label: 'Two' } } } }),
        );

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
        expectWarnings(reduction, ['AmbiguousKeyMatch', 'qa', 'QA-HELD']);
    });

    it('an ambiguous set ref in a phase that is output warns', () => {
        const reduction = reduceWith(
            input({ talk: concrete(30, { cuesRef: 'TALK' }) }),
            { keyCaseHandling: 'IgnoreCase' },
            false,
            level({ cueSets: { tALK: [TIMES_UP], Talk: [WARN] } }),
        );

        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([WARN]);
        expectWarnings(reduction, ['AmbiguousKeyMatch', 'talk', 'TALK']);
    });

    it('an ambiguous default key warns', () => {
        const reduction = reduceWith(
            talkInput(),
            { keyCaseHandling: 'IgnoreCase' },
            false,
            level({ defaultKeys: { cueSets: { talk: 'STANDARD' } }, cueSets: { standard: [TIMES_UP], Standard: [WARN] } }),
        );

        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([WARN]);
        expectWarnings(reduction, ['AmbiguousKeyMatch', 'talk', 'STANDARD']);
    });

    it("a phasePresetRef finds only the phase's own presets", () => {
        const reduction = reduce(talkInput({ prPhasesPreset: 'workshop' }), level({
            phasePresets: {
                all: { workshop: { talk: { phasePresetRef: 'held' } }, held: { talk: { label: 'All-phases' } } },
                qa: { held: { label: 'Qa' } },
            },
        }));

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30 });
        expectWarnings(reduction, ['RefNotFound', 'talk', 'held']);
    });

    it("no text quotes a field's value or the presentation id", () => {
        const reduction = reduceWith(
            {
                prId: 'secret-id',
                prPhasesCalculated: { phases: { talk: concrete(30, { label: 'secret-label', cuesRef: 'gone' }) } },
                prPhasesPreset: 'workshop',
                prTalkPreset: 'Long-Talk',
            },
            { keyCaseHandling: 'IgnoreCase' },
            true,
            level({
                phasePresets: {
                    all: { workshop: { talk: { label: 'secret-workshop', phasePresetRef: 'gone-too' } } },
                    talk: {
                        'LONG-TALK': chained({ label: 'secret-a', load: 'auto', phasePresetRef: 'chain' }),
                        'long-talk': { label: 'secret-b' },
                    },
                },
            }),
        );

        expect(reduction.warnings.map((warning) => warning.kind).sort()).toStrictEqual(['AmbiguousKeyMatch', 'ChainIgnored', 'RefNotFound']);
        for (const warning of reduction.warnings) expect(warning.text).not.toContain('secret');
        expect(reduction.trace?.length).toBeGreaterThan(0);
        for (const entry of reduction.trace ?? []) expect(JSON.stringify(entry)).not.toContain('secret');
    });
});
