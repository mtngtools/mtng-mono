import { describe, expect, it, vi } from 'vitest';
import {
    reducePresets, type PhaseLevel, type PhasePreset, type PresentationPhaseCue, type PresetReducerOptions, type PresetReductionInput, type PresetWarningKind,
} from '../../../src/index';
import {
    PROTECT_QA, REMAINING, TIMES_UP, WARN, concrete, expectWarnings, input, level, phaseOf, reduce, reduceWith, talkInput, talkPresets, traceOf,
} from './helpers';

// reducePresets is pure, sync and total: a value missing or malformed where the types promise one reads
// as absent, an option outside its values behaves as its default, it logs nothing, and its result keeps
// only the members the spec names and shares nothing with its arguments. Most of these only an untyped
// caller can reach, so those tests widen their argument on purpose.

const untyped = <T>(value: unknown): T => value as T;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

type Warning = [PresetWarningKind, 'talk' | undefined, string];

// Each ladder field and values of it the types don't allow, beside a rung's well-formed fields and a
// lower rung's, so a malformed field shows the lower rung's value and its well-formed siblings stand.
const MALFORMED: [field: 'label' | 'load' | 'phaseCues' | 'timerHints', bad: unknown[]][] = [
    ['label', [5, true, {}, ['Talk']]],
    ['load', ['later', 'Next', 3, {}]],
    ['phaseCues', [TIMES_UP, 'warn', 5]],
    ['timerHints', [PROTECT_QA, 'remaining', 5]],
];
const ABOVE: PhasePreset = { label: 'Above', load: 'next', phaseCues: [TIMES_UP], timerHints: [PROTECT_QA] };
const BELOW: PhasePreset = { label: 'Below', load: 'auto', phaseCues: [WARN], timerHints: [REMAINING] };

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
        for (const bad of [null, 'qa', []]) {
            const reduction = reducePresets(
                untyped<PresetReductionInput>({
                    prId: 'pr-1',
                    prPhasesCalculated: { phases: { intro: bad, talk: concrete(30, { cuesRef: 'talk-standard' }), qa: bad } },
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

            expect(reduction.timing.phases, `phases ${JSON.stringify(bad)}`).toStrictEqual({ talk: { source: 'concrete', minutes: 30, phaseCues: [WARN] } });
        }
    });

    it('an input phase that is an array reads as absent, so no default fills it', () => {
        const reduction = reduce(
            input(untyped({ talk: [] })),
            level({ defaultKeys: { cueSets: { talk: 'talk-standard' } }, cueSets: { 'talk-standard': [WARN] } }),
        );

        expect(reduction.timing.phases).toStrictEqual({});
    });

    it('an entry container that is an array reads as absent, so an index never names an entry', () => {
        const reduction = reduce(
            input({ talk: concrete(30, { cuesRef: '0' }) }, { prPhasesPreset: '0', prTalkPreset: '0' }),
            level(untyped({ phasePresets: { all: [{ talk: { load: 'next' } }], talk: [{ label: 'Index' }] }, cueSets: [[TIMES_UP]] })),
            level({ phasePresets: { talk: { '0': { label: 'Real' } } }, cueSets: { '0': [WARN] } }, 'room-data'),
        );

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Real', phaseCues: [WARN] });
        expectWarnings(reduction, ['KeyNotFound', undefined, '0']);
    });

    it('an array where the input has an object reads as absent, even one that carries the members', () => {
        const asArray = (members: object): unknown => Object.assign([], members);
        // The library answers both a ref and a default key, so a level or library read as present shows in
        // the cues or in the warnings.
        const library = { defaultKeys: { cueSets: { talk: 'talk-standard' } }, cueSets: { 'talk-standard': [WARN] } };
        const talk = concrete();
        const byRef = concrete(30, { cuesRef: 'talk-standard' });
        const cued = { phases: { talk: { ...talk, phaseCues: [WARN] } } };
        const bare = { phases: { talk } };
        const refMissing: Warning = ['RefNotFound', 'talk', 'talk-standard'];
        const cases: [string, unknown, unknown, unknown, Warning[]][] = [
            ['an object', { phases: { talk: byRef } }, [level(library)], cued, []],
            ['prPhasesCalculated', asArray({ phases: { talk }, resolverNotes: ['calculated'] }), [level(library)], { phases: {} }, []],
            ['phases', { phases: asArray({ talk }) }, [level(library)], { phases: {} }, []],
            ['a level', { phases: { talk: byRef } }, [asArray(level(library))], bare, [refMissing]],
            ['a library', { phases: { talk: byRef } }, [{ library: asArray(library) }], bare, [refMissing]],
            ['defaultKeys', { phases: { talk } }, [level(untyped({ ...library, defaultKeys: asArray(library.defaultKeys) }))], bare, []],
        ];

        for (const [shape, calculated, levels, timing, warnings] of cases) {
            const reduction = reducePresets(untyped({ prId: 'pr-1', prPhasesCalculated: calculated }), untyped(levels));
            expect(reduction.timing, shape).toStrictEqual(timing);
            expectWarnings(reduction, ...warnings);
        }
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

    it('a malformed ladder field on the input phase reads as absent, and the rest of the phase stands', () => {
        for (const [field, bads] of MALFORMED) {
            for (const bad of bads) {
                const reduction = reduce(
                    input({ talk: concrete(30, untyped({ ...ABOVE, [field]: bad })) }, { prTalkPreset: 'long-talk' }),
                    level(talkPresets({ 'long-talk': BELOW })),
                );

                expect(phaseOf(reduction, 'talk'), `${field}: ${JSON.stringify(bad)}`)
                    .toStrictEqual({ source: 'concrete', minutes: 30, ...ABOVE, [field]: BELOW[field] });
                expectWarnings(reduction);
            }
        }
    });

    it('a malformed ladder field in a preset body reads as absent, and the rest of the body stands', () => {
        for (const [field, bads] of MALFORMED) {
            for (const bad of bads) {
                const malformed = untyped<PhasePreset>({ ...ABOVE, [field]: bad });
                const inAllPhasesBody = reduce(
                    talkInput({ prPhasesPreset: 'workshop', prTalkPreset: 'long-talk' }),
                    level({ phasePresets: { all: { workshop: { talk: malformed } }, talk: { 'long-talk': BELOW } } }),
                );
                const inPhasePreset = reduce(
                    talkInput({ prTalkPreset: 'long-talk' }),
                    level({
                        defaultKeys: { phasePresets: { all: 'standard' } },
                        phasePresets: { all: { standard: { talk: BELOW } }, talk: { 'long-talk': malformed } },
                    }),
                );

                for (const reduction of [inAllPhasesBody, inPhasePreset]) {
                    expect(phaseOf(reduction, 'talk'), `${field}: ${JSON.stringify(bad)}`)
                        .toStrictEqual({ source: 'concrete', minutes: 30, ...ABOVE, [field]: BELOW[field] });
                    expectWarnings(reduction);
                }
            }
        }
    });

    it('malformed phaseCues or timerHints give way to the ref beside them', () => {
        const talk = phaseOf(reduce(
            input({ talk: concrete(30, untyped({ phaseCues: 'oops', cuesRef: 'talk-standard', timerHints: {}, timerHintsRef: 'talk-hints' })) }),
            level({ cueSets: { 'talk-standard': [WARN] }, hintSets: { 'talk-hints': [REMAINING] } }),
        ), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30, phaseCues: [WARN], timerHints: [REMAINING] });
    });

    it('a malformed load adds no phase, and no AddBlocked records one', () => {
        for (const [load, adds] of [['next', true], ['later', false]] as const) {
            const presets = { intro: { 'intro-preset': untyped<PhasePreset>({ load }) } };
            const named = talkInput({ prIntroPreset: 'intro-preset' });
            const gated = level({ defaultKeys: { phasePresets: { intro: 'intro-preset' } }, phasePresets: presets });

            const byLoad = reducePresets(named, [level({ phasePresets: presets })], { phaseAddHandling: 'SourceOrLoad' });
            const sourceOnly = reducePresets(named, [level({ phasePresets: presets })], undefined, true);
            const gateStopped = reducePresets(talkInput(), [gated], { presetDefaultHandling: 'Never', phaseAddHandling: 'SourceOrLoad' }, true);

            expect(Object.keys(byLoad.timing.phases), `load ${load}`).toStrictEqual(adds ? ['intro', 'talk'] : ['talk']);
            expect(traceOf(sourceOnly, 'AddBlocked').length, `load ${load}, SourceOnly`).toBe(adds ? 1 : 0);
            expect(traceOf(gateStopped, 'AddBlocked').length, `load ${load}, gate stopped`).toBe(adds ? 1 : 0);
        }
    });

    it('a malformed ladder field is not set, so IfNothingSet lets the defaults apply', () => {
        const reduction = reduceWith(
            input({ talk: concrete(30, untyped({ label: 5, load: 'later', phaseCues: 'oops', timerHints: {} })) }),
            { presetDefaultHandling: 'IfNothingSet' },
            false,
            level({ defaultKeys: { phasePresets: { talk: 'default-talk' } }, phasePresets: { talk: { 'default-talk': { label: 'Default' } } } }),
        );

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30, label: 'Default' });
    });

    it('an input phase loses every member that names something to look up', () => {
        const talk = phaseOf(reduce(
            input({ talk: untyped({ ...concrete(), phasePresetRef: 'long-talk', prTalkPreset: 'long-talk', prPhasesPreset: 'workshop' }) }),
            level({ phasePresets: { talk: { 'long-talk': { label: 'Never read' } } } }),
        ), 'talk');

        expect(talk).toStrictEqual({ source: 'concrete', minutes: 30 });
    });

    it('a phase key named __proto__ is dropped, and the phases keep a plain prototype', () => {
        const presentation = untyped<PresetReductionInput>(JSON.parse(
            '{"prId":"pr-1","prPhasesCalculated":{"phases":{"talk":{"source":"concrete","minutes":30},"__proto__":{"source":"no-time","label":"x"}}}}',
        ));

        const phases = untyped<Record<string, unknown>>(reducePresets(presentation, []).timing.phases);

        expect(Object.keys(phases)).toStrictEqual(['talk']);
        expect(Object.getPrototypeOf(phases)).toBe(Object.prototype);
    });

    it('a member named __proto__ inside a cue is copied as an own member', () => {
        const cues = untyped<PresentationPhaseCue[]>(JSON.parse('[{"label":"warn","at":5,"__proto__":{"polluted":true}}]'));

        const [cue] = phaseOf(reduce(input({ talk: concrete(30, { phaseCues: cues }) })), 'talk').phaseCues ?? [];

        expect(Object.getPrototypeOf(cue)).toBe(Object.prototype);
        expect(Object.getOwnPropertyDescriptor(cue, '__proto__')?.value).toStrictEqual({ polluted: true });
    });

    it('a cue nested however deep is copied without overflowing the stack', () => {
        const depth = 100_000;
        let deep: Record<string, unknown> = {};
        for (let i = 0; i < depth; i++) deep = { inner: deep };
        const cues = untyped<PresentationPhaseCue[]>([{ label: 'warn', at: 5, deep }]);

        const [cue] = phaseOf(reduce(input({ talk: concrete(30, { phaseCues: cues }) })), 'talk').phaseCues ?? [];

        let copied: unknown = untyped<Record<string, unknown>>(cue).deep;
        let original: unknown = deep;
        let levels = 0;
        let shared = false;
        while (isObject(original) && isObject(copied)) {
            shared ||= copied === original;
            original = original.inner;
            copied = copied.inner;
            if (original !== undefined) levels++;
        }
        expect(shared, 'a level shared with the input').toBe(false);
        expect(levels).toBe(depth);
        expect(copied).toBeUndefined();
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

    it('a phase key outside intro, talk and qa is dropped, and nothing in it is looked up', () => {
        const reduction = reduce(
            untyped<PresetReductionInput>({
                prId: 'pr-1',
                prPhasesCalculated: { phases: { talk: concrete(), warmup: { source: 'no-time', cuesRef: 'gone' } } },
                prPhasesPreset: 'workshop',
            }),
            level({ phasePresets: { all: { workshop: untyped({ warmup: { cuesRef: 'gone-too' } }) } } }),
        );

        expect(Object.keys(reduction.timing.phases)).toStrictEqual(['talk']);
        expectWarnings(reduction);
    });

    it('an input phase keeps only the members the spec names, in the order they came', () => {
        const talk = phaseOf(reduce(input({
            talk: untyped({ hostNote: 'dropped', end: 1_800_000, label: 'Talk', start: 0, source: 'concrete', minutes: 30, extra: { a: 1 } }),
        })), 'talk');

        expect(talk).toStrictEqual({ end: 1_800_000, label: 'Talk', start: 0, source: 'concrete', minutes: 30 });
        expect(Object.keys(talk)).toStrictEqual(['end', 'label', 'start', 'source', 'minutes']);
    });

    it('prPhasesCalculated keeps only phases, fit and resolverNotes, in the order they came', () => {
        const reduction = reduce(untyped<PresetReductionInput>({
            prId: 'pr-1',
            prPhasesCalculated: { hostRun: 7, resolverNotes: ['calculated'], phases: { talk: concrete() }, fit: { fit: 'exact' }, extra: [] },
        }));

        expect(reduction.timing).toStrictEqual({ resolverNotes: ['calculated'], phases: { talk: { source: 'concrete', minutes: 30 } }, fit: { fit: 'exact' } });
        expect(Object.keys(reduction.timing)).toStrictEqual(['resolverNotes', 'phases', 'fit']);
    });

    it('the same call gives the same result', () => {
        const presentation = talkInput({ prTalkPreset: 'short-talk', prPhasesPreset: 'gone' });
        const levels = [level(talkPresets({ 'short-talk': { label: 'Short talk', cuesRef: 'gone' } }))];

        expect(reducePresets(presentation, levels, undefined, true)).toStrictEqual(reducePresets(presentation, levels, undefined, true));
    });
});
