/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import {
    reducePresets,
    type AgendaTiming,
    type PhaseLevel,
    type PresetReducerOptions,
    type PresetReductionInput,
    type PresetWarning,
} from '../../../src/index';

// mtng-wire-schemas' shared preset-reduction set, the one the C# reducer runs too (presentation-timing
// §Preset reduction): every case in fixtures/preset-reduction/, read through the submodule at
// sub/mtng-wire-schemas, with no case list kept here. The cases are the contract: one believed wrong
// goes back to the map's owner, never edited to pass.

type WarningId = Pick<PresetWarning, 'kind' | 'phase' | 'key'>;

interface SharedCase {
    name: string,
    input: PresetReductionInput,
    levels: PhaseLevel[],
    options?: PresetReducerOptions,
    expected: { timing: AgendaTiming, warnings: WarningId[] } | { rejected: true },
}

// TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// The suite reads the set with Vite's import.meta.glob, over reading the directory with node:fs — node:fs types need @types/node, a dependency @mtngtools/core doesn't carry, and the glob keeps no case list just the same
const cases = Object.values(import.meta.glob<SharedCase>(
    '../../../../../sub/mtng-wire-schemas/fixtures/preset-reduction/*.json',
    { eager: true, import: 'default' },
)).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

// TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// Each case's options must be names and values the reducer knows, over passing them through unchecked — the reducer reads an unknown option or value as its default, so a misspelled or newer option would run a case under the defaults, and it could pass by coincidence
const KNOWN_OPTIONS = {
    presetDefaultHandling: ['Always', 'IfPhaseExists', 'IfNothingSet', 'Never'],
    cueHintDefaultHandling: ['Always', 'IfPhaseExists', 'IfNothingSet', 'Never'],
    phaseAddHandling: ['SourceOnly', 'SourceOrLoad'],
    presetOverrideHandling: ['Replace'],
    keyCaseHandling: ['Exact', 'IgnoreCase'],
    keySpaceHandling: ['Exact', 'Trim'],
} satisfies { [Option in keyof Required<PresetReducerOptions>]: readonly Required<PresetReducerOptions>[Option][] };

const unknownOptions = (options: PresetReducerOptions | undefined): string[] =>
    Object.entries(options ?? {})
        .filter(([option, value]) => !(KNOWN_OPTIONS as Record<string, readonly unknown[]>)[option]?.includes(value))
        .map(([option, value]) => `${option}: ${JSON.stringify(value)}`);

/** Warnings as a set of kind, phase and key: never the text. */
const warningSet = (warnings: WarningId[]): string[] =>
    [...new Set(warnings.map((warning) => JSON.stringify([warning.kind, warning.phase ?? null, warning.key])))].sort();

describe('preset reduction: the shared set', () => {
    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // The suite fails when it finds no case, over passing with none run — a clone whose submodule isn't initialized would otherwise pass the shared set without running a case of it
    it('the set is there: if not, run `git submodule update --init --recursive` from the repo root', () => {
        expect(cases.length).toBeGreaterThan(0);
    });

    for (const sharedCase of cases) {
        const { name, input, levels, options, expected } = sharedCase;

        if ('rejected' in expected) {
            it.skip(`${name}: the schema refuses it, which is the wire repo's check`, () => {});
            continue;
        }

        it(name, () => {
            expect(unknownOptions(options), 'options the reducer knows').toStrictEqual([]);

            const reduction = reducePresets(input, levels, options);

            // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
            // The timing is compared with toStrictEqual, over toEqual — a member present as undefined, which toEqual passes, is a member the case's output doesn't have
            expect(reduction.timing).toStrictEqual(expected.timing);
            expect(warningSet(reduction.warnings)).toStrictEqual(warningSet(expected.warnings));
        });
    }
});
