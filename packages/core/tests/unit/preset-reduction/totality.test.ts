import { describe, expect, it, vi } from 'vitest';
import { reducePresets, type PhaseLevel, type PresentationPhaseCue, type PresetReducerOptions, type PresetReductionInput } from '../../../src/index';
import { WARN, concrete, expectWarnings, input, level, phaseOf, reduce, talkInput, talkPresets } from './helpers';

// reducePresets is pure, sync and total: a value missing or malformed where the types promise one reads
// as absent, an option outside its values behaves as its default, it logs nothing, and its result shares
// nothing with its arguments. Most of these only an untyped caller can reach, so those tests widen their
// argument on purpose.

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

    it('an option outside its values behaves as its default, each on its own', () => {
        const library = level({ phasePresets: { talk: { 'short-talk': { label: 'Short talk' } }, intro: { 'intro-next': { load: 'next' } } } });
        const cases: [PresetReductionInput, Record<string, unknown>][] = [
            [talkInput({ prTalkPreset: 'SHORT-TALK' }), { keyCaseHandling: 'ignorecase' }],
            [talkInput({ prTalkPreset: 'short-talk ' }), { keySpaceHandling: true }],
            [talkInput({ prIntroPreset: 'intro-next' }), { phaseAddHandling: 'sourceOrLoad' }],
        ];

        for (const [presentation, options] of cases) {
            const odd = reducePresets(presentation, [library], untyped<PresetReducerOptions>(options));
            expect(odd).toStrictEqual(reducePresets(presentation, [library]));
            expect(odd.timing.phases).toStrictEqual({ talk: { source: 'concrete', minutes: 30 } });
        }
    });

    it('a library entry of the wrong shape reads as absent, so a lower level answers', () => {
        const reduction = reduce(
            talkInput({ prTalkPreset: 'long-talk' }),
            level(untyped({ phasePresets: { talk: { 'long-talk': 5 } }, cueSets: { 'talk-standard': 'oops' } })),
            level(untyped({ phasePresets: { talk: { 'long-talk': [] } }, cueSets: { 'talk-standard': { 0: 'oops' } } }), 'room-data'),
            level({ phasePresets: { talk: { 'long-talk': { label: 'Real', cuesRef: 'talk-standard' } } }, cueSets: { 'talk-standard': [WARN] } }, 'meeting-data'),
        );

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Real', phaseCues: [WARN] });
        expectWarnings(reduction);
    });

    it('a named entry of the wrong shape is not there, so it skips no default', () => {
        const reduction = reduce(talkInput({ prTalkPreset: 'long-talk' }), level(untyped({
            defaultKeys: { phasePresets: { talk: 'default-talk' } },
            phasePresets: { talk: { 'long-talk': 'oops', 'default-talk': { label: 'Default' } } },
        })));

        expect(phaseOf(reduction, 'talk').label).toBe('Default');
        expectWarnings(reduction, ['KeyNotFound', 'talk', 'long-talk']);
    });

    it('an input phase loses every member that names something to look up', () => {
        const talk = phaseOf(reduce(
            input({ talk: untyped({ ...concrete(), phasePresetRef: 'long-talk', prTalkPreset: 'long-talk', prPhasesPreset: 'workshop' }) }),
            level({ phasePresets: { talk: { 'long-talk': { label: 'Never read' } } } }),
        ), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30 });
    });

    it('a phase key named __proto__ passes through as an own phase', () => {
        const presentation = untyped<PresetReductionInput>(JSON.parse(
            '{"prId":"pr-1","prPhasesCalculated":{"phases":{"talk":{"source":"concrete","minutes":30},"__proto__":{"source":"no-time","label":"x"}}}}',
        ));

        const phases = untyped<Record<string, unknown>>(reducePresets(presentation, []).timing.phases);

        expect(Object.keys(phases)).toStrictEqual(['talk', '__proto__']);
        expect(Object.getPrototypeOf(phases)).toBe(Object.prototype);
        expect(Object.getOwnPropertyDescriptor(phases, '__proto__')?.value).toStrictEqual({ source: 'no-time', label: 'x' });
    });

    it('the result shares nothing with the input or the libraries', () => {
        const notes = ['calculated'];
        const cues: PresentationPhaseCue[] = [{ label: 'warn', at: 5 }];
        const presentation: PresetReductionInput = {
            prId: 'pr-1',
            prPhasesCalculated: { phases: { talk: concrete(30, { cuesRef: 'talk-standard' }) }, resolverNotes: notes },
        };
        const levels = [level({ cueSets: { 'talk-standard': cues } })];
        const expected = { phases: { talk: { source: 'concrete', minutes: 30, phaseCues: [{ label: 'warn', at: 5 }] } }, resolverNotes: ['calculated'] };

        const first = reducePresets(presentation, levels);
        first.timing.resolverNotes?.push('a warning the caller appends');
        const [cue] = phaseOf(first, 'talk').phaseCues ?? [];
        if (cue !== undefined) Object.assign(cue, { label: 'changed' });
        phaseOf(first, 'talk').phaseCues?.push({ label: 'extra', at: 1 });

        expect(notes).toStrictEqual(['calculated']);
        expect(cues).toStrictEqual([{ label: 'warn', at: 5 }]);
        expect(reducePresets(presentation, levels).timing).toStrictEqual(expected);
    });

    it('logs nothing', () => {
        const methods = ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const;
        const spies = methods.map((method) => vi.spyOn(console, method).mockImplementation(() => undefined));
        try {
            reducePresets(
                talkInput({ prTalkPreset: 'gone', prPhasesPreset: 'gone' }),
                [level({ defaultKeys: { cueSets: { talk: 'gone' } } })],
                { keyCaseHandling: 'IgnoreCase' },
                true,
            );
            for (const spy of spies) expect(spy).not.toHaveBeenCalled();
        } finally {
            for (const spy of spies) spy.mockRestore();
        }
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
