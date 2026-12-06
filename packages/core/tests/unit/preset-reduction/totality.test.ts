import { describe, expect, it } from 'vitest';
import { reducePresets, type PhaseLevel, type PresetReducerOptions, type PresetReductionInput } from '../../../src/index';
import { WARN, concrete, input, level, phaseOf, reduce, talkInput, talkPresets } from './helpers';

// reducePresets never throws: a value missing or malformed where the types promise one reads as absent,
// and an option outside its values behaves as its default. Only an untyped caller can reach these, so
// each test widens its argument on purpose.

const untyped = <T>(value: unknown): T => value as T;

describe('preset reduction: totality', () => {
    it('missing or malformed arguments reduce to no phases', () => {
        for (const bad of [undefined, null, 42, 'x', [], {}]) {
            expect(reducePresets(untyped<PresetReductionInput>(bad), untyped<PhaseLevel[]>(bad), untyped<PresetReducerOptions>(bad)).timing)
                .toStrictEqual({ phases: {} });
        }
    });

    it('missing or malformed calculated phases reduce to no phases', () => {
        for (const bad of [undefined, null, 7, 'phases']) {
            expect(reducePresets(untyped<PresetReductionInput>({ prId: 'pr-1', prPhasesCalculated: bad }), []).timing).toStrictEqual({ phases: {} });
            expect(reducePresets(untyped<PresetReductionInput>({ prId: 'pr-1', prPhasesCalculated: { phases: bad } }), []).timing.phases).toStrictEqual({});
        }
    });

    it('missing or malformed levels, libraries, entries and phases read as absent', () => {
        const reduction = reducePresets(
            untyped<PresetReductionInput>({
                prId: 'pr-1',
                prPhasesCalculated: { phases: { intro: null, talk: concrete(30, { cuesRef: 'talk-standard' }), qa: 'qa' } },
                prPhasesPreset: 'workshop',
                prTalkPreset: 'long-talk',
            }),
            untyped<PhaseLevel[]>([
                null,
                'level',
                { name: 7, library: null },
                { library: { phasePresets: null, cueSets: 'sets' } },
                { library: { phasePresets: { all: { workshop: null }, talk: { 'long-talk': null } }, cueSets: { 'talk-standard': null } } },
                { library: { phasePresets: { all: { workshop: 'workshop' }, talk: { 'long-talk': 5 } } } },
                level({ cueSets: { 'talk-standard': [WARN] } }),
            ]),
            undefined,
            true,
        );

        expect(reduction.timing.phases).toStrictEqual({ talk: { source: 'concrete', minutes: 30, phaseCues: [WARN] } });
    });

    it('an option outside its values behaves as its default', () => {
        const presentation = talkInput({ prTalkPreset: 'SHORT-TALK ', prIntroPreset: 'intro-next' });
        const library = level({ phasePresets: { talk: { 'short-talk': { label: 'Short talk' } }, intro: { 'intro-next': { load: 'next' } } } });

        const odd = reducePresets(presentation, [library], untyped<PresetReducerOptions>({
            keyCaseHandling: 'ignorecase', keySpaceHandling: true, phaseAddHandling: 'sourceOrLoad',
        }));

        expect(odd).toStrictEqual(reducePresets(presentation, [library]));
        expect(odd.timing.phases).toStrictEqual({ talk: { source: 'concrete', minutes: 30 } });
    });

    it('a phase key outside intro, talk and qa passes through, with its refs resolved', () => {
        const reduction = reduce(
            untyped<PresetReductionInput>({
                prId: 'pr-1',
                prPhasesCalculated: { phases: { talk: concrete(), warmup: { source: 'no-time', cuesRef: 'warm' } } },
                prPhasesPreset: 'workshop',
            }),
            level({ cueSets: { warm: [WARN] }, phasePresets: { all: { workshop: untyped({ warmup: { label: 'Never read' } }) } } }),
        );

        expect(untyped<Record<string, unknown>>(reduction.timing.phases).warmup).toStrictEqual({ source: 'no-time', phaseCues: [WARN] });
    });

    it('an input phase keeps every member it came with but its refs', () => {
        const talk = phaseOf(reduce(input({ talk: untyped({ ...concrete(), cuesRef: 'gone', hostNote: 'kept' }) })), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30, hostNote: 'kept' });
    });

    it('the same call gives the same result', () => {
        const presentation = talkInput({ prTalkPreset: 'short-talk', prPhasesPreset: 'gone' });
        const levels = [level(talkPresets({ 'short-talk': { label: 'Short talk', cuesRef: 'gone' } }))];

        expect(reducePresets(presentation, levels, undefined, true)).toStrictEqual(reducePresets(presentation, levels, undefined, true));
    });
});
