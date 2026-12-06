import { describe, expect, it } from 'vitest';
import type { DefaultHandling, PhaseLevel, PresetReducerOptions, PresentationPhaseCue } from '../../../src/index';
import { WARN, concrete, expectWarnings, input, level, noTime, phaseOf, reduceWith, talkInput } from './helpers';

// The gates: presetDefaultHandling over step 4 and cueHintDefaultHandling over step 5, each phase
// checked on its own, and a default its gate stops never looked up for the answer, so never warned.

const OTHER: PresentationPhaseCue = { label: 'other', at: 2 };

/** A level whose step 4 sets the talk's label and adds an intro, and whose step 5 sets the talk's cues. */
const defaults: PhaseLevel = level({
    defaultKeys: { phasePresets: { talk: 'long-talk', intro: 'intro-next' }, cueSets: { talk: 'talk-standard' } },
    phasePresets: { talk: { 'long-talk': { label: 'Long talk' } }, intro: { 'intro-next': { source: 'no-time', load: 'next' } } },
    cueSets: { 'talk-standard': [WARN] },
});

const presetGate = (presetDefaultHandling: DefaultHandling): PresetReducerOptions => ({ presetDefaultHandling });
const setGate = (cueHintDefaultHandling: DefaultHandling): PresetReducerOptions => ({ cueHintDefaultHandling });

describe('preset reduction: the default gates', () => {
    it('Always applies the defaults to every phase, and lets a default preset add one', () => {
        const reduction = reduceWith(talkInput(), presetGate('Always'), false, defaults);

        expect(reduction.timing.phases).toStrictEqual({
            intro: { source: 'no-time', load: 'next' },
            talk: { source: 'concrete', minutes: 30, label: 'Long talk', phaseCues: [WARN] },
        });
    });

    it('IfPhaseExists applies the defaults to a phase that exists, and never adds one', () => {
        const reduction = reduceWith(talkInput(), presetGate('IfPhaseExists'), false, defaults);

        expect(reduction.timing.phases).toStrictEqual({ talk: { source: 'concrete', minutes: 30, label: 'Long talk', phaseCues: [WARN] } });
    });

    it('IfPhaseExists counts a phase a named preset added', () => {
        const reduction = reduceWith(talkInput({ prIntroPreset: 'welcome' }), presetGate('IfPhaseExists'), false, level({
            defaultKeys: { phasePresets: { all: 'workshop' } },
            phasePresets: { intro: { welcome: { source: 'no-time', label: 'Welcome' } }, all: { workshop: { intro: { load: 'next' } } } },
        }));

        expect(phaseOf(reduction, 'intro')).toStrictEqual({ source: 'no-time', label: 'Welcome', load: 'next' });
    });

    it('IfNothingSet applies step 4 only where steps 1 to 3 set none of label, load, cues and hints', () => {
        const reduction = reduceWith(
            input({ talk: concrete(), qa: concrete(10, { load: 'auto' }) }),
            presetGate('IfNothingSet'),
            false,
            level({
                defaultKeys: { phasePresets: { all: 'workshop' } },
                phasePresets: { all: { workshop: { talk: { label: 'Talk' }, qa: { label: 'Questions' }, intro: { source: 'no-time' } } } },
            }),
        );

        expect(reduction.timing.phases).toStrictEqual({
            talk: { source: 'concrete', minutes: 30, label: 'Talk' },
            qa: { source: 'concrete', minutes: 10, load: 'auto' },
        });
    });

    it('IfNothingSet applies step 5 only where steps 1 to 4 set none of label, load, cues and hints', () => {
        const reduction = reduceWith(
            input({ talk: concrete(), qa: concrete(10) }),
            setGate('IfNothingSet'),
            false,
            level({
                defaultKeys: { phasePresets: { qa: 'qa-open' }, cueSets: { talk: 'standard', qa: 'standard' } },
                phasePresets: { qa: { 'qa-open': { label: 'Questions' } } },
                cueSets: { standard: [WARN] },
            }),
        );

        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([WARN]);
        expect(phaseOf(reduction, 'qa')).toStrictEqual({ source: 'concrete', minutes: 10, label: 'Questions' });
    });

    it('IfNothingSet counts an empty inline array as set', () => {
        const reduction = reduceWith(input({ talk: concrete(30, { timerHints: [] }) }), presetGate('IfNothingSet'), false, defaults);

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, timerHints: [], phaseCues: [WARN] });
    });

    it('IfNothingSet never adds a phase', () => {
        const reduction = reduceWith(talkInput(), { presetDefaultHandling: 'IfNothingSet', cueHintDefaultHandling: 'IfNothingSet' }, false, defaults);

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
    });

    it('Never turns its step off', () => {
        expect(reduceWith(talkInput(), presetGate('Never'), false, defaults).timing.phases)
            .toStrictEqual({ talk: { source: 'concrete', minutes: 30, phaseCues: [WARN] } });
        expect(reduceWith(talkInput(), setGate('Never'), false, defaults).timing.phases).toStrictEqual({
            intro: { source: 'no-time', load: 'next' },
            talk: { source: 'concrete', minutes: 30, label: 'Long talk' },
        });
    });

    it('each gate is checked for each phase on its own', () => {
        const reduction = reduceWith(
            input({ intro: noTime({ label: 'Welcome' }), talk: concrete() }),
            setGate('IfNothingSet'),
            false,
            level({ defaultKeys: { cueSets: { intro: 'standard', talk: 'standard' } }, cueSets: { standard: [OTHER] } }),
        );

        expect(phaseOf(reduction, 'intro')).toStrictEqual({ source: 'no-time', label: 'Welcome' });
        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([OTHER]);
    });

    it('a default its gate stops never warns', () => {
        const dangling = level({ defaultKeys: { phasePresets: { all: 'gone', intro: 'gone-intro', talk: 'gone-talk' }, cueSets: { talk: 'gone-cues' } } });

        expectWarnings(reduceWith(talkInput(), { presetDefaultHandling: 'Never', cueHintDefaultHandling: 'Never' }, true, dangling));
        expectWarnings(
            reduceWith(talkInput(), { presetDefaultHandling: 'IfPhaseExists', cueHintDefaultHandling: 'Never' }, true, dangling),
            ['KeyNotFound', undefined, 'gone'],
            ['KeyNotFound', 'talk', 'gone-talk'],
        );
    });

    it('a gate outside its values behaves as Always', () => {
        const odd = { presetDefaultHandling: 'never', cueHintDefaultHandling: 'Sometimes' } as unknown as PresetReducerOptions;

        expect(reduceWith(talkInput(), odd, true, defaults)).toStrictEqual(reduceWith(talkInput(), presetGate('Always'), true, defaults));
    });
});
