import { describe, expect, it } from 'vitest';
import type { PresentationPhaseCue, PresentationPhaseTimerHint } from '../../../src/index';
import {
    PROTECT_QA, REMAINING, TIMES_UP, WARN,
    allPresets, concrete, cueSets, expectWarnings, input, level, noTime, phaseOf, reduce, talkInput, talkPresets,
} from './helpers';

// The named half of the ladder, per field: the input phase, the named all-phases preset, one phase
// preset, then nothing — and the levels a key or ref resolves across.

const INPUT_WARN: PresentationPhaseCue = { label: 'input-warn', at: 5 };
const PRESET_WARN: PresentationPhaseCue = { label: 'preset-warn', at: 5 };
const CUSTOM: PresentationPhaseTimerHint = { kind: 'x-custom' };

describe('preset reduction: the ladder', () => {
    it('step 1 beats the presets field by field', () => {
        const reduction = reduce(
            input({ talk: concrete(5, { phaseCues: [INPUT_WARN] }) }, { prPhasesPreset: 'lightning' }),
            level(allPresets({ lightning: { talk: { label: 'Lightning', load: 'auto', phaseCues: [PRESET_WARN], timerHints: [CUSTOM] } } })),
        );

        expect(phaseOf(reduction, 'talk')).toStrictEqual({
            source: 'concrete', minutes: 5, label: 'Lightning', load: 'auto', phaseCues: [INPUT_WARN], timerHints: [CUSTOM],
        });
    });

    it('fields merge across steps 1, 2 and 3', () => {
        const talk = phaseOf(reduce(
            input({ talk: concrete(30, { label: 'Keynote' }) }, { prPhasesPreset: 'workshop', prTalkPreset: 'long-talk' }),
            level({
                phasePresets: {
                    all: { workshop: { talk: { load: 'auto-paused' } } },
                    talk: { 'long-talk': { load: 'auto', phaseCues: [PRESET_WARN], timerHints: [PROTECT_QA] } },
                },
            }),
        ), 'talk');

        expect(talk.label).toBe('Keynote');
        expect(talk.load).toBe('auto-paused');
        expect(talk.phaseCues).toStrictEqual([PRESET_WARN]);
        expect(talk.timerHints).toStrictEqual([PROTECT_QA]);
    });

    it("the all-phases preset's own fields sit above the phase preset", () => {
        const talk = phaseOf(reduce(
            talkInput({ prPhasesPreset: 'workshop', prTalkPreset: 'short-talk' }),
            level({
                phasePresets: {
                    all: { workshop: { talk: { label: 'Workshop talk' } } },
                    talk: { 'short-talk': { label: 'Short talk', load: 'auto' } },
                },
            }),
        ), 'talk');

        expect(talk.label).toBe('Workshop talk');
        expect(talk.load).toBe('auto');
    });

    it("the all-phases preset's phasePresetRef is step 3 when the presentation names none", () => {
        const talk = phaseOf(reduce(
            talkInput({ prPhasesPreset: 'workshop' }),
            level({
                phasePresets: {
                    all: { workshop: { talk: { phasePresetRef: 'long-talk' } } },
                    talk: { 'long-talk': { label: 'Long talk', timerHints: [CUSTOM] } },
                },
            }),
        ), 'talk');

        expect(talk.label).toBe('Long talk');
        expect(talk.timerHints).toStrictEqual([CUSTOM]);
    });

    it("the presentation's phase key beats the phasePresetRef, and phase presets never stack", () => {
        const talk = phaseOf(reduce(
            talkInput({ prPhasesPreset: 'workshop', prTalkPreset: 'short-talk' }),
            level({
                phasePresets: {
                    all: { workshop: { talk: { phasePresetRef: 'long-talk' } } },
                    talk: {
                        'long-talk': { label: 'Long talk', timerHints: [CUSTOM] },
                        'short-talk': { label: 'Short talk', load: 'auto' },
                    },
                },
            }),
        ), 'talk');

        expect(talk.label).toBe('Short talk');
        expect(talk.load).toBe('auto');
        expect(talk).not.toHaveProperty('timerHints');
    });

    it('a phase key that finds nothing gives way to the phasePresetRef', () => {
        const reduction = reduce(
            talkInput({ prPhasesPreset: 'workshop', prTalkPreset: 'shrot-talk' }),
            level({
                phasePresets: {
                    all: { workshop: { talk: { phasePresetRef: 'long-talk' } } },
                    talk: { 'long-talk': { label: 'Long talk' } },
                },
            }),
        );

        expect(phaseOf(reduction, 'talk').label).toBe('Long talk');
        expectWarnings(reduction, ['KeyNotFound', 'talk', 'shrot-talk']);
    });

    it('an empty array counts as set, and arrays replace whole', () => {
        const talk = phaseOf(reduce(
            input({ talk: concrete(30, { phaseCues: [] }) }, { prTalkPreset: 'short-talk' }),
            level(talkPresets({ 'short-talk': { phaseCues: [WARN, TIMES_UP], timerHints: [] } })),
        ), 'talk');

        expect(talk.phaseCues).toStrictEqual([]);
        expect(talk.timerHints).toStrictEqual([]);
    });

    it('an empty label counts as set', () => {
        const talk = phaseOf(reduce(
            input({ talk: concrete(30, { label: '' }) }, { prTalkPreset: 'short-talk' }),
            level(talkPresets({ 'short-talk': { label: 'Short talk' } })),
        ), 'talk');

        expect(talk.label).toBe('');
    });

    it('inline beats ref on one step, with no warning', () => {
        const reduction = reduce(
            input({ talk: concrete(30, { phaseCues: [INPUT_WARN], cuesRef: 'talk-standard' }) }, { prTalkPreset: 'short-talk' }),
            level({
                cueSets: { 'talk-standard': [WARN] },
                hintSets: { 'talk-protect': [PROTECT_QA] },
                phasePresets: { talk: { 'short-talk': { timerHints: [CUSTOM], timerHintsRef: 'no-such-set' } } },
            }),
        );

        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([INPUT_WARN]);
        expect(phaseOf(reduction, 'talk').timerHints).toStrictEqual([CUSTOM]);
        expectWarnings(reduction);
    });

    it("a ref resolves to its set's array, and the ref is gone", () => {
        const hints = [REMAINING];
        const qa = phaseOf(reduce(
            input({ qa: concrete(10, { timerHintsRef: 'qa-remaining' }) }),
            level({ hintSets: { 'qa-remaining': hints } }),
        ), 'qa');

        expect(qa.timerHints).toStrictEqual([REMAINING]);
        expect(qa).not.toHaveProperty('timerHintsRef');
    });

    it('a ref that finds nothing is not set, and the next step answers', () => {
        const reduction = reduce(
            input({ talk: concrete(30, { cuesRef: 'talk-standrad' }) }, { prTalkPreset: 'short-talk' }),
            level(talkPresets({ 'short-talk': { phaseCues: [PRESET_WARN] } })),
        );

        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([PRESET_WARN]);
        expectWarnings(reduction, ['RefNotFound', 'talk', 'talk-standrad']);
    });

    it('step 6 leaves label, load, cues and hints unset', () => {
        expect(phaseOf(reduce(talkInput()), 'talk')).toStrictEqual({ source: 'concrete', minutes: 30 });
    });

    it('every ref is resolved away, including one that found nothing', () => {
        const talk = phaseOf(reduce(input({ talk: concrete(30, { cuesRef: 'gone', timerHintsRef: 'gone' }) })), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30 });
    });

    it('keys and refs resolve across every level, highest first', () => {
        const sessionWarn: PresentationPhaseCue = { label: 'session-warn', at: 3 };
        const meetingWarn: PresentationPhaseCue = { label: 'meeting-warn', at: 5 };

        const reduction = reduce(
            talkInput({ prTalkPreset: 'long-talk' }),
            level(cueSets({ 'talk-standard': [sessionWarn] })),
            level({
                cueSets: { 'talk-standard': [meetingWarn] },
                phasePresets: { talk: { 'long-talk': { label: 'Long talk', cuesRef: 'talk-standard' } } },
            }, 'meeting-data'),
        );

        expect(phaseOf(reduction, 'talk').label).toBe('Long talk');
        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([sessionWarn]);
    });

    it("a higher level's preset replaces a lower level's preset with the same key, whole", () => {
        const talk = phaseOf(reduce(
            talkInput({ prTalkPreset: 'standard-talk' }),
            level(talkPresets({ 'standard-talk': { label: 'Session talk' } })),
            level(talkPresets({ 'standard-talk': { label: 'Meeting talk', load: 'auto' } }), 'meeting-data'),
        ), 'talk');

        expect(talk.label).toBe('Session talk');
        expect(talk).not.toHaveProperty('load');
    });

    it("a higher level's all-phases preset replaces a lower one's, whole", () => {
        const reduction = reduce(
            input({ talk: concrete(), qa: concrete(10) }, { prPhasesPreset: 'workshop' }),
            level(allPresets({ workshop: { talk: { label: 'Session workshop' } } })),
            level(allPresets({
                workshop: {
                    intro: { source: 'no-time', label: 'Welcome' },
                    talk: { label: 'Meeting workshop', load: 'auto' },
                    qa: { load: 'auto-paused' },
                },
            }), 'meeting-data'),
        );

        expect(reduction.timing.phases).not.toHaveProperty('intro');
        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Session workshop' });
        expect(phaseOf(reduction, 'qa')).toStrictEqual({ source: 'concrete', minutes: 10 });
    });

    it('reversing the level order reverses the winner', () => {
        const talk = phaseOf(reduce(
            talkInput({ prTalkPreset: 'standard-talk' }),
            level(talkPresets({ 'standard-talk': { label: 'Meeting talk', load: 'auto' } }), 'meeting-data'),
            level(talkPresets({ 'standard-talk': { label: 'Session talk' } })),
        ), 'talk');

        expect(talk.label).toBe('Meeting talk');
        expect(talk.load).toBe('auto');
    });

    it('a key only a lower level defines is found there', () => {
        const talk = phaseOf(reduce(
            talkInput({ prTalkPreset: 'standard-talk' }),
            level(talkPresets({ 'other-talk': { label: 'Other' } })),
            level(talkPresets({ 'standard-talk': { label: 'Meeting talk' } }), 'meeting-data'),
        ), 'talk');

        expect(talk.label).toBe('Meeting talk');
    });

    it('keys are scoped per kind, and sets per family', () => {
        const reduction = reduce(
            input(
                { intro: noTime(), talk: concrete(30, { cuesRef: 'protect' }), qa: concrete(10) },
                { prPhasesPreset: 'long-talk', prTalkPreset: 'standard', prQaPreset: 'standard' },
            ),
            level({
                hintSets: { protect: [PROTECT_QA] },
                phasePresets: {
                    all: { standard: { intro: { label: 'All standard intro' } } },
                    talk: { standard: { label: 'Talk standard' }, 'long-talk': { label: 'Long talk' } },
                    qa: { standard: { label: 'Qa standard' } },
                },
            }, 'meeting-data'),
        );

        expect(phaseOf(reduction, 'intro')).not.toHaveProperty('label');
        expect(phaseOf(reduction, 'talk').label).toBe('Talk standard');
        expect(phaseOf(reduction, 'talk')).not.toHaveProperty('phaseCues');
        expect(phaseOf(reduction, 'qa').label).toBe('Qa standard');
        expectWarnings(reduction, ['KeyNotFound', undefined, 'long-talk'], ['RefNotFound', 'talk', 'protect']);
    });

    it('levels need no names, and may share one', () => {
        const presentation = talkInput({ prTalkPreset: 'standard-talk' });
        const session = talkPresets({ 'standard-talk': { label: 'Session talk' } });
        const meeting = talkPresets({ 'standard-talk': { label: 'Meeting talk' } });

        expect(phaseOf(reduce(presentation, level(session, null), level(meeting, null)), 'talk').label).toBe('Session talk');
        expect(phaseOf(reduce(presentation, level(session, 'room-config'), level(meeting, 'room-config')), 'talk').label).toBe('Session talk');
    });
});
