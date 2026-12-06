import { describe, expect, it } from 'vitest';
import type { AllPhasesPresetPhase, PhaseLibrary, PhasePreset, PresentationPhaseCue } from '../../../src/index';
import { PROTECT_QA, REMAINING, WARN, concrete, expectWarnings, input, level, phaseOf, reduce, reduceWith, talkInput } from './helpers';

// The default half of the ladder: step 4's default presets, level first, and step 5's default cue and
// hint keys; each default key from the highest level that sets it; and the same-kind skip.

const OTHER: PresentationPhaseCue = { label: 'other', at: 2 };
const chained = (body: AllPhasesPresetPhase): PhasePreset => body;

describe('preset reduction: defaults', () => {
    it("step 4 takes the default all-phases preset's fields, then the default phase preset", () => {
        const talk = phaseOf(reduce(talkInput(), level({
            defaultKeys: { phasePresets: { all: 'workshop', talk: 'long-talk' } },
            phasePresets: {
                all: { workshop: { talk: { label: 'Workshop' } } },
                talk: { 'long-talk': { label: 'Long talk', load: 'auto' } },
            },
        })), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Workshop', load: 'auto' });
    });

    it("on one level, the default phase key beats the default all-phases preset's phasePresetRef", () => {
        const talk = phaseOf(reduce(talkInput(), level({
            defaultKeys: { phasePresets: { all: 'workshop', talk: 'key-talk' } },
            phasePresets: {
                all: { workshop: { talk: { phasePresetRef: 'ref-talk' } } },
                talk: { 'ref-talk': { label: 'By ref' }, 'key-talk': { label: 'By key' } },
            },
        })), 'talk');

        expect(talk.label).toBe('By key');
    });

    it("across levels, a higher level's default all-phases preset and its choice go first", () => {
        const talk = phaseOf(reduce(
            talkInput(),
            level({
                defaultKeys: { phasePresets: { all: 'workshop' } },
                phasePresets: { all: { workshop: { talk: { phasePresetRef: 'session-talk' } } } },
            }),
            level({
                defaultKeys: { phasePresets: { talk: 'meeting-talk' } },
                phasePresets: { talk: { 'session-talk': { label: 'Session' }, 'meeting-talk': { label: 'Meeting', load: 'auto' } } },
            }, 'meeting-data'),
        ), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Session' });
    });

    it("across levels, a higher level's default phase preset goes before a lower level's default all-phases preset", () => {
        const talk = phaseOf(reduce(
            talkInput(),
            level({ defaultKeys: { phasePresets: { talk: 'session-talk' } }, phasePresets: { talk: { 'session-talk': { label: 'Session' } } } }),
            level({
                defaultKeys: { phasePresets: { all: 'workshop' } },
                phasePresets: { all: { workshop: { talk: { label: 'Workshop', load: 'auto' } } } },
            }, 'meeting-data'),
        ), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Session', load: 'auto' });
    });

    it("a higher level's choice that finds nothing is no choice, so the lower level's applies", () => {
        const reduction = reduce(
            talkInput(),
            level({ defaultKeys: { phasePresets: { talk: 'gone' } } }),
            level({ defaultKeys: { phasePresets: { talk: 'meeting-talk' } }, phasePresets: { talk: { 'meeting-talk': { label: 'Meeting' } } } }, 'meeting-data'),
        );

        expect(phaseOf(reduction, 'talk').label).toBe('Meeting');
        expectWarnings(reduction, ['KeyNotFound', 'talk', 'gone']);
    });

    it('step 5 fills only the cues and hints still unset', () => {
        const talk = phaseOf(reduce(
            input({ talk: concrete(30, { phaseCues: [OTHER] }) }),
            level({
                defaultKeys: { cueSets: { talk: 'talk-standard' }, hintSets: { talk: 'talk-protect' } },
                cueSets: { 'talk-standard': [WARN] },
                hintSets: { 'talk-protect': [PROTECT_QA] },
            }),
        ), 'talk');

        expect(talk.phaseCues).toStrictEqual([OTHER]);
        expect(talk.timerHints).toStrictEqual([PROTECT_QA]);
    });

    it("steps never change order, so a higher level's default cue key loses to a lower level's default preset's cues", () => {
        const talk = phaseOf(reduce(
            talkInput(),
            level({ defaultKeys: { cueSets: { talk: 'talk-standard' } }, cueSets: { 'talk-standard': [WARN] } }),
            level({ defaultKeys: { phasePresets: { talk: 'long-talk' } }, phasePresets: { talk: { 'long-talk': { phaseCues: [OTHER] } } } }, 'meeting-data'),
        ), 'talk');

        expect(talk.phaseCues).toStrictEqual([OTHER]);
    });

    it('each default key comes from the highest level that sets it, slot by slot', () => {
        const talk = phaseOf(reduce(
            talkInput(),
            level({ defaultKeys: { cueSets: { talk: 'session-cues' } }, cueSets: { 'session-cues': [WARN] } }),
            level({
                defaultKeys: { cueSets: { talk: 'meeting-cues' }, hintSets: { talk: 'meeting-hints' } },
                cueSets: { 'meeting-cues': [OTHER] },
                hintSets: { 'meeting-hints': [REMAINING] },
            }, 'meeting-data'),
        ), 'talk');

        expect(talk.phaseCues).toStrictEqual([WARN]);
        expect(talk.timerHints).toStrictEqual([REMAINING]);
    });

    it('a default key resolves across every level', () => {
        const talk = phaseOf(reduce(
            talkInput(),
            level({ defaultKeys: { cueSets: { talk: 'talk-standard' } } }),
            level({ cueSets: { 'talk-standard': [WARN] } }, 'meeting-data'),
        ), 'talk');

        expect(talk.phaseCues).toStrictEqual([WARN]);
    });

    it("a default key that finds nothing warns, and gives way to the next level's", () => {
        const reduction = reduce(
            talkInput(),
            level({ defaultKeys: { cueSets: { talk: 'gone' } } }),
            level({ defaultKeys: { cueSets: { talk: 'talk-standard' } }, cueSets: { 'talk-standard': [WARN] } }, 'meeting-data'),
        );

        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([WARN]);
        expectWarnings(reduction, ['KeyNotFound', 'talk', 'gone']);
    });

    it('a blank default key gives way, with no warning', () => {
        const reduction = reduce(
            talkInput(),
            level({ defaultKeys: { cueSets: { talk: ' ' }, phasePresets: { all: '\t' } } }),
            level({ defaultKeys: { cueSets: { talk: 'talk-standard' } }, cueSets: { 'talk-standard': [WARN], ' ': [OTHER] } }, 'meeting-data'),
        );

        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([WARN]);
        expectWarnings(reduction);
    });

    it('a default key matches under the key options', () => {
        const talk = phaseOf(reduceWith(
            talkInput(),
            { keySpaceHandling: 'Trim' },
            false,
            level({ defaultKeys: { cueSets: { talk: ' talk-standard\t' } }, cueSets: { 'talk-standard': [WARN] } }),
        ), 'talk');

        expect(talk.phaseCues).toStrictEqual([WARN]);
    });

    it("an empty default preset or set turns a lower level's default off", () => {
        const talk = phaseOf(reduce(
            talkInput(),
            level({ defaultKeys: { phasePresets: { talk: 'off' }, cueSets: { talk: 'none' } }, phasePresets: { talk: { off: {} } }, cueSets: { none: [] } }),
            level({
                defaultKeys: { phasePresets: { talk: 'real' }, cueSets: { talk: 'real' } },
                phasePresets: { talk: { real: { label: 'Real', load: 'auto' } } },
                cueSets: { real: [WARN] },
            }, 'meeting-data'),
        ), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30, phaseCues: [] });
    });

    it('a named phase preset skips the default phase preset', () => {
        const talk = phaseOf(reduce(talkInput({ prTalkPreset: 'named' }), level({
            defaultKeys: { phasePresets: { talk: 'default-talk' } },
            phasePresets: { talk: { named: { label: 'Named' }, 'default-talk': { label: 'Default', load: 'auto' } } },
        })), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Named' });
    });

    it("a phase preset the named all-phases preset's phasePresetRef names skips the default phase preset", () => {
        const talk = phaseOf(reduce(talkInput({ prPhasesPreset: 'workshop' }), level({
            defaultKeys: { phasePresets: { talk: 'default-talk' } },
            phasePresets: {
                all: { workshop: { talk: { phasePresetRef: 'long-talk' } } },
                talk: { 'long-talk': { label: 'Long talk' }, 'default-talk': { label: 'Default', load: 'auto' } },
            },
        })), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Long talk' });
    });

    it('a named phase key that finds nothing skips nothing', () => {
        const reduction = reduce(talkInput({ prTalkPreset: 'gone' }), level({
            defaultKeys: { phasePresets: { talk: 'default-talk' } },
            phasePresets: { talk: { 'default-talk': { label: 'Default' } } },
        }));

        expect(phaseOf(reduction, 'talk').label).toBe('Default');
        expectWarnings(reduction, ['KeyNotFound', 'talk', 'gone']);
    });

    it('a named all-phases preset skips the default one, for each phase it has a body for', () => {
        const reduction = reduce(input({ talk: concrete(), qa: concrete(10) }, { prPhasesPreset: 'named' }), level({
            defaultKeys: { phasePresets: { all: 'default-all' } },
            phasePresets: { all: { named: { talk: { label: 'Named' } }, 'default-all': { talk: { load: 'auto' }, qa: { load: 'next' } } } },
        }));

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Named' });
        expect(phaseOf(reduction, 'qa')).toStrictEqual({ source: 'concrete', minutes: 10, load: 'next' });
    });

    it('an empty named body still skips the default all-phases preset', () => {
        const talk = phaseOf(reduce(talkInput({ prPhasesPreset: 'named' }), level({
            defaultKeys: { phasePresets: { all: 'default-all' } },
            phasePresets: { all: { named: { talk: {} }, 'default-all': { talk: { load: 'auto' } } } },
        })), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30 });
    });

    it('a skipped default all-phases preset is skipped with its phasePresetRef', () => {
        const talk = phaseOf(reduce(talkInput({ prPhasesPreset: 'named' }), level({
            defaultKeys: { phasePresets: { all: 'default-all' } },
            phasePresets: {
                all: { named: { talk: {} }, 'default-all': { talk: { phasePresetRef: 'long-talk' } } },
                talk: { 'long-talk': { label: 'Long talk' } },
            },
        })), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30 });
    });

    it('presets of different kinds still combine, and default cue and hint keys are unaffected', () => {
        const talk = phaseOf(reduce(talkInput({ prTalkPreset: 'named' }), level({
            defaultKeys: { phasePresets: { all: 'default-all' }, cueSets: { talk: 'talk-standard' } },
            phasePresets: { all: { 'default-all': { talk: { load: 'auto' } } }, talk: { named: { label: 'Named' } } },
            cueSets: { 'talk-standard': [WARN] },
        })), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Named', load: 'auto', phaseCues: [WARN] });
    });

    it("a default preset's source adds the phase", () => {
        const reduction = reduce(talkInput(), level({
            defaultKeys: { phasePresets: { qa: 'qa-open' } },
            phasePresets: { qa: { 'qa-open': { source: 'no-time', label: 'Questions' } } },
        }));

        expect(phaseOf(reduction, 'qa')).toStrictEqual({ source: 'no-time', label: 'Questions' });
    });

    it("a default preset's load adds the phase under SourceOrLoad only", () => {
        const library = level({ defaultKeys: { phasePresets: { all: 'default-all' } }, phasePresets: { all: { 'default-all': { qa: { load: 'auto' } } } } });

        expect(Object.keys(reduce(talkInput(), library).timing.phases)).toStrictEqual(['talk']);
        expect(phaseOf(reduceWith(talkInput(), { phaseAddHandling: 'SourceOrLoad' }, false, library), 'qa')).toStrictEqual({ source: 'no-time', load: 'auto' });
    });

    it("a named preset skips the default of its kind, and so the default's add", () => {
        const reduction = reduce(talkInput({ prIntroPreset: 'named-intro' }), level({
            defaultKeys: { phasePresets: { intro: 'intro-next' } },
            phasePresets: { intro: { 'named-intro': { label: 'Named' }, 'intro-next': { source: 'no-time', load: 'next' } } },
        }));

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
    });

    it('a named load lands on a phase a default of another kind added', () => {
        const reduction = reduce(talkInput({ prIntroPreset: 'named-intro' }), level({
            defaultKeys: { phasePresets: { all: 'default-all' } },
            phasePresets: { all: { 'default-all': { intro: { source: 'no-time' } } }, intro: { 'named-intro': { load: 'auto' } } },
        }));

        expect(phaseOf(reduction, 'intro')).toStrictEqual({ source: 'no-time', load: 'auto' });
    });

    it('a default key a same-kind skip stops never warns', () => {
        const reduction = reduce(
            input({ talk: concrete(), qa: concrete(10) }, { prTalkPreset: 'named', prPhasesPreset: 'named-all' }),
            level({
                defaultKeys: { phasePresets: { talk: 'gone', all: 'gone-all' } },
                phasePresets: { talk: { named: { label: 'Named' } }, all: { 'named-all': { talk: {}, qa: {}, intro: {} } } },
            }),
        );

        expectWarnings(reduction);
    });

    it("a lower level's default phase key is never looked up once a higher level has chosen", () => {
        const reduction = reduce(
            talkInput(),
            level({
                defaultKeys: { phasePresets: { all: 'workshop' } },
                phasePresets: { all: { workshop: { talk: { phasePresetRef: 'long-talk' } } }, talk: { 'long-talk': { label: 'Long talk' } } },
            }),
            level({ defaultKeys: { phasePresets: { talk: 'gone' } } }, 'meeting-data'),
        );

        expect(phaseOf(reduction, 'talk').label).toBe('Long talk');
        expectWarnings(reduction);
    });

    const WORKSHOP_TALK: AllPhasesPresetPhase = { label: 'Workshop', load: 'auto', phaseCues: [], timerHints: [] };

    it.each<[string, PhaseLibrary]>([
        ['its key', { defaultKeys: { phasePresets: { all: 'workshop', talk: 'gone' } }, phasePresets: { all: { workshop: { talk: WORKSHOP_TALK } } } }],
        ["the all-phases preset's phasePresetRef", {
            defaultKeys: { phasePresets: { all: 'workshop' } },
            phasePresets: { all: { workshop: { talk: { ...WORKSHOP_TALK, phasePresetRef: 'gone' } } } },
        }],
        ['a chain on it', {
            defaultKeys: { phasePresets: { all: 'workshop', talk: 'long-talk' } },
            phasePresets: {
                all: { workshop: { talk: WORKSHOP_TALK } },
                talk: { 'long-talk': chained({ label: 'Long talk', phasePresetRef: 'short-talk' }), 'short-talk': { load: 'next' } },
            },
        }],
    ])('step 4 never looks up the default phase preset (%s) when the all-phases body ahead of it sets every field', (_, library) => {
        const reduction = reduce(talkInput(), level(library));

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, ...WORKSHOP_TALK });
        expectWarnings(reduction);
    });

    it('a field the all-phases body leaves unset reaches the default phase preset, whose key warns', () => {
        const reduction = reduce(talkInput(), level({
            defaultKeys: { phasePresets: { all: 'workshop', talk: 'gone' } },
            phasePresets: { all: { workshop: { talk: { label: 'Workshop' } } } },
        }));

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Workshop' });
        expectWarnings(reduction, ['KeyNotFound', 'talk', 'gone']);
    });

    it("a higher level's default phase key is looked up to order step 4, though the all-phases body sets every field", () => {
        const reduction = reduce(
            talkInput(),
            level({ defaultKeys: { phasePresets: { talk: 'gone' } } }),
            level({ defaultKeys: { phasePresets: { all: 'workshop' } }, phasePresets: { all: { workshop: { talk: WORKSHOP_TALK } } } }, 'meeting-data'),
        );

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, ...WORKSHOP_TALK });
        expectWarnings(reduction, ['KeyNotFound', 'talk', 'gone']);
    });

    it('a phase the default all-phases body adds never looks up the default phase preset behind it', () => {
        const reduction = reduce(talkInput(), level({
            defaultKeys: { phasePresets: { all: 'workshop', qa: 'gone' } },
            phasePresets: { all: { workshop: { qa: { source: 'no-time', ...WORKSHOP_TALK } } } },
        }));

        expect(phaseOf(reduction, 'qa')).toStrictEqual({ source: 'no-time', ...WORKSHOP_TALK });
        expectWarnings(reduction);
    });

    it("a dangling phasePresetRef in the default all-phases preset, for a phase never output, never warns", () => {
        const reduction = reduce(talkInput(), level({
            defaultKeys: { phasePresets: { all: 'workshop' } },
            phasePresets: { all: { workshop: { qa: { phasePresetRef: 'qa-gone', label: 'Questions' } } } },
        }));

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
        expectWarnings(reduction);
    });

    it('a chain in a default phase preset is ignored, with a warning', () => {
        const reduction = reduce(talkInput(), level({
            defaultKeys: { phasePresets: { talk: 'long-talk' } },
            phasePresets: { talk: { 'long-talk': chained({ label: 'Long talk', phasePresetRef: 'short-talk' }), 'short-talk': { load: 'auto' } } },
        }));

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Long talk' });
        expectWarnings(reduction, ['ChainIgnored', 'talk', 'short-talk']);
    });
});
