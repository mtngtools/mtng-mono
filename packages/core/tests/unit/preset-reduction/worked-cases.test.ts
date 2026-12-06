import { describe, expect, it } from 'vitest';
import type { PhaseLibrary, PresentationPhaseCue } from '../../../src/index';
import { REMAINING, concrete, expectWarnings, input, level, reduce } from './helpers';

// The spec's worked cases, under the defaults (presentation-timing §Worked cases): the session level
// sets defaultKeys.phasePresets.intro = "intro-next" and defaultKeys.cueSets.talk = "talk-standard".

const TALK_STANDARD: PresentationPhaseCue[] = [{ label: 'warn', at: 5 }, { label: 'over', at: 0 }];

const session: PhaseLibrary = {
    defaultKeys: { phasePresets: { intro: 'intro-next' }, cueSets: { talk: 'talk-standard' } },
    cueSets: { 'talk-standard': TALK_STANDARD },
    hintSets: { remaining: [REMAINING] },
    phasePresets: {
        intro: { 'intro-next': { source: 'no-time', load: 'next' } },
        qa: { 'qa-remaining': { source: 'no-time', load: 'auto', timerHintsRef: 'remaining' } },
    },
};

describe('preset reduction: the worked cases', () => {
    it("A: talk only, 30 minutes — the intro is added by step 4, and the talk gets talk-standard's cues from step 5", () => {
        const reduction = reduce(input({ talk: concrete(30) }), level(session));

        expect(reduction.timing).toStrictEqual({
            phases: {
                intro: { source: 'no-time', load: 'next' },
                talk: { source: 'concrete', minutes: 30, phaseCues: TALK_STANDARD },
            },
        });
        expectWarnings(reduction);
    });

    it("B: the intro keeps its label and takes step 4's load, the talk is as in A, and qa is added by step 3", () => {
        const reduction = reduce(
            input({ intro: { source: 'no-time', label: 'Welcome' }, talk: concrete(30) }, { prQaPreset: 'qa-remaining' }),
            level(session),
        );

        expect(reduction.timing).toStrictEqual({
            phases: {
                intro: { source: 'no-time', label: 'Welcome', load: 'next' },
                talk: { source: 'concrete', minutes: 30, phaseCues: TALK_STANDARD },
                qa: { source: 'no-time', load: 'auto', timerHints: [REMAINING] },
            },
        });
        expectWarnings(reduction);
    });
});
