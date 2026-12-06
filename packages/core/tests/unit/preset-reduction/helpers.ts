import { expect } from 'vitest';
import {
    reducePresets,
    type AgendaPhase,
    type AgendaTiming,
    type AllPhasesPreset,
    type PhaseLevel,
    type PhaseLibrary,
    type PhasePreset,
    type PresentationPhaseCue,
    type PresentationPhaseTimerHint,
    type PresetReducerOptions,
    type PresetReduction,
    type PresetReductionInput,
    type PresetTraceEntry,
    type PresetTraceKind,
    type PresetWarningKind,
} from '../../../src/index';

// Builders shared by the preset reducer's suites, so each test reads as its case.

export type PhaseName = keyof AgendaTiming['phases'];

export const WARN: PresentationPhaseCue = { label: 'warn', at: 5 };
export const TIMES_UP: PresentationPhaseCue = { label: 'timesUp', at: 0 };
export const REMAINING: PresentationPhaseTimerHint = { kind: 'remaining' };
export const PROTECT_QA: PresentationPhaseTimerHint = { kind: 'protectQA' };

export const concrete = (minutes = 30, more: Partial<AgendaPhase> = {}): AgendaPhase => ({ source: 'concrete', minutes, ...more });
export const noTime = (more: Partial<AgendaPhase> = {}): AgendaPhase => ({ source: 'no-time', ...more });

export const input = (phases: AgendaTiming['phases'], keys: Partial<PresetReductionInput> = {}): PresetReductionInput =>
    ({ prId: 'pr-1', prPhasesCalculated: { phases }, ...keys });

export const talkInput = (keys: Partial<PresetReductionInput> = {}): PresetReductionInput => input({ talk: concrete() }, keys);

export const level = (library: PhaseLibrary, name: string | null = 'session-data'): PhaseLevel =>
    (name === null ? { library } : { name, library });

export const talkPresets = (presets: Record<string, PhasePreset>): PhaseLibrary => ({ phasePresets: { talk: presets } });
export const allPresets = (presets: Record<string, AllPhasesPreset>): PhaseLibrary => ({ phasePresets: { all: presets } });
export const cueSets = (sets: Record<string, PresentationPhaseCue[]>): PhaseLibrary => ({ cueSets: sets });

export const reduce = (reductionInput: PresetReductionInput, ...levels: PhaseLevel[]): PresetReduction =>
    reducePresets(reductionInput, levels);

export const reduceWith = (
    reductionInput: PresetReductionInput,
    options: PresetReducerOptions | undefined,
    trace: boolean,
    ...levels: PhaseLevel[]
): PresetReduction => reducePresets(reductionInput, levels, options, trace);

export const phaseOf = (reduction: PresetReduction, phase: PhaseName): AgendaPhase => {
    const found = reduction.timing.phases[phase];
    expect(found, `phase ${phase}`).toBeDefined();
    return found as AgendaPhase;
};

/** The trace's entries of one kind; the reduction must carry a trace, so a check for an absent kind can't pass on none. */
export const traceOf = (reduction: PresetReduction, kind: PresetTraceKind): PresetTraceEntry[] => {
    expect(reduction.trace?.length, 'a trace').toBeGreaterThan(0);
    return (reduction.trace ?? []).filter((entry) => entry.kind === kind);
};

type WarningTriple = [PresetWarningKind, PhaseName | undefined, string];

/** Asserts the warnings as a set of kind, phase and key, as the shared set compares them: never the text. */
export const expectWarnings = (reduction: PresetReduction, ...expected: WarningTriple[]): void => {
    const id = ([kind, phase, key]: WarningTriple) => JSON.stringify([kind, phase ?? null, key]);
    const actual = reduction.warnings.map((warning) => id([warning.kind, warning.phase, warning.key]));
    expect(new Set(actual).size, 'one warning per (kind, phase, key)').toBe(actual.length);
    expect([...actual].sort()).toEqual(expected.map(id).sort());
};
