import type {
    AgendaPhase,
    AgendaTiming,
    AllPhasesPreset,
    PhaseLibrary,
    PhaseLoad,
    PresentationPhaseCue,
    PresentationPhaseTimerHint,
} from './meeting';
import { isBlankKey, isRecord, PresetKeys } from './preset-keys';

// Preset reduction (spec: packages/core/src/data/spec/presentation-timing/README.md §Preset reduction):
// a presentation's calculated phases and preset keys, against libraries the caller orders, reduced to
// an AgendaTiming with no named references. The rules are the spec's; the C# PresetReducer
// (mtng-dotnet-mono Core.PresentationTiming) is the other implementation, and both run the shared set
// `fixtures/preset-reduction/` in mtng-wire-schemas (mtng-dotnet-mono ADR-0012).

/** What preset reduction reads from a presentation: its calculated phases and its preset keys. */
export type PresetReductionInput = {
    prId: string,
    prPhasesCalculated: AgendaTiming,   // reduction reads it; it never calculates
    prPhasesPreset?: string,
    prIntroPreset?: string,
    prTalkPreset?: string,
    prQaPreset?: string,
}

// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// PhaseLevel, with the members name and library, over PresetLevel, with label and phaseLibrary — a level holds a PhaseLibrary, the C# reducer's record is PhaseLevel(Name, Library), and the shared set writes a level { name, library }, so a host reading both languages and the set meets one set of words
/**
 * One level: a stored PhaseLibrary at a position in the caller's order, plus the caller's optional
 * name for it. A name only labels the trace and the warnings' text: it never changes how anything
 * resolves, and two levels may share one.
 */
export type PhaseLevel = {
    name?: string,
    library: PhaseLibrary,
}

// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// DefaultHandling over a PresetDefaultHandling type that CueHintDefaultHandling reuses — the two options take one value set, and the C# enum both options share is DefaultHandling
/** The values of `presetDefaultHandling` and `cueHintDefaultHandling`, default first. */
export type DefaultHandling = 'Always' | 'IfPhaseExists' | 'IfNothingSet' | 'Never';

// The value sets below take the spec's option names (§Options).
export type PhaseAddHandling = 'SourceOnly' | 'SourceOrLoad';
export type PresetOverrideHandling = 'Replace';
export type KeyCaseHandling = 'Exact' | 'IgnoreCase';
export type KeySpaceHandling = 'Exact' | 'Trim';

// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// PresetReducerOptions over PresetReductionOptions — the C# record is PresetReducerOptions, and the options configure the reducer, not one reduction's result
// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// The options' members are the spec's option names in camelCase (presetDefaultHandling, cueHintDefaultHandling, phaseAddHandling, presetOverrideHandling, keyCaseHandling, keySpaceHandling), over the spec's PascalCase spellings, as #96's "the options under the README's names" reads literally — camelCase is a TypeScript object's idiom, and it is exactly how the shared set's `options` writes an option (#98), so a case's options pass straight in
// TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// Each option's values are a union of the spec's value names as strings, over an exported const object or enum per option — a string union is TypeScript's idiom for a closed value set and needs no runtime export, and the shared set's options already write those strings
/**
 * How the ladder applies its choices: the spec's options, each defaulting to its first value. A member
 * left out takes its default, and so does a value outside its set.
 */
export type PresetReducerOptions = {
    presetDefaultHandling?: DefaultHandling,   // gates step 4, the default presets
    cueHintDefaultHandling?: DefaultHandling,  // gates step 5, the default cue and hint keys
    phaseAddHandling?: PhaseAddHandling,
    presetOverrideHandling?: PresetOverrideHandling,
    keyCaseHandling?: KeyCaseHandling,
    keySpaceHandling?: KeySpaceHandling,
}

// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// PresetWarning and PresetWarningKind over PresetReductionWarning and PresetReductionWarningKind — shorter, and the C# reducer's record and enum carry the same names
/** What a warning reports; the spec's §Warnings names each kind. */
export type PresetWarningKind = 'KeyNotFound' | 'RefNotFound' | 'AmbiguousKeyMatch' | 'ChainIgnored';

/**
 * One thing a reduction degraded on. A key or ref warns only when the ladder needs its answer, once
 * per (kind, phase, key).
 */
export type PresetWarning = {
    kind: PresetWarningKind,
    phase?: keyof AgendaTiming['phases'],   // the phase the key is written for; absent for prPhasesPreset
                                             //   and the default all-phases key
    key: string,                            // the key as written
    text: string,                           // a sentence for a log line; it may quote keys, never a field's value
}

// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// PresetTraceKind, with the kinds FieldSource, DefaultKeySource, HiddenKey, BlankKeySkipped, DefaultCheck, PhaseOrigin, SourceIgnored and AddBlocked, over camelCase kinds such as fieldSource — the C# reducer's enum carries these names, and PascalCase kinds read like the warning kinds the spec sets
/** What a trace entry records. */
export type PresetTraceKind =
    | 'FieldSource'      // the step, level and key a phase's field came from, or step 6 when no step set it
    | 'DefaultKeySource' // the level a default key came from, and what it found
    | 'HiddenKey'        // a key on a lower level that a higher level's match hid
    | 'BlankKeySkipped'  // a blank key, skipped as not set
    | 'DefaultCheck'     // a default gate's evidence and result, or a same-kind skip
    | 'PhaseOrigin'      // whether an output phase came from the input or was added, and by what
    | 'SourceIgnored'    // a preset's `source` on a phase the input has, ignored
    | 'AddBlocked';      // something that would have added a phase, stopped

// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// PresetTraceEntry, with the members kind, phase, field, step, levelPosition, levelName, key and detail, over PresetReductionTraceEntry, with level for the position and label for the name — the C# reducer's record and members carry these names, and the spec names a level by its position plus its optional name, which levelPosition and levelName say apart
/** One line of a reduction's trace. Flat, so a caller logs it as one line; it never quotes a field's value. */
export type PresetTraceEntry = {
    kind: PresetTraceKind,
    phase?: keyof AgendaTiming['phases'],
    field?: string,          // the wire name of the field the entry is about, such as `label` or `cuesRef`
    step?: number,           // the ladder's step, 1 to 6
    levelPosition?: number,  // 1 for the highest level; absent for the presentation's own input
    levelName?: string,      // the level's name, or `presentation-data` for the presentation's own input
    key?: string,
    detail?: string,         // anything else, as text: what added a phase, a gate's evidence, a ref followed
}

// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// PresetReduction, with the members timing, warnings and trace, over PresetReductionResult, with agendaTiming for the timing — the C# record is PresetReduction(Timing, Warnings, Trace), `reducePresets` gives back a reduction, and the spec's out is an AgendaTiming, warnings and a trace
/** What one call hands back. */
export type PresetReduction = {
    timing: AgendaTiming,          // every key and ref resolved away, ready for prPhasesCalculated
    warnings: PresetWarning[],     // returned, never logged and never written into resolverNotes
    trace?: PresetTraceEntry[],    // only when the call asked for it
}

// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// reducePresets over reducePhasePresets or a PresetReducer object with a reduce method as C# has — a TypeScript module exports functions, not static classes, and the spec's verb is "reduce" and its object "presets"
// TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// The trace is asked for by a fourth boolean argument, over a call-options object such as `{ trace: true }` — it matches the C# Reduce(input, levels, options?, trace) argument for argument, and the spec's options are the reducer's choices, which the trace is not
/**
 * Reduces one presentation's presets: for each phase, each of `label`, `load`, cues and hints takes the
 * first step that sets it. Keys and refs resolve across the levels, highest first.
 *
 * Pure, sync and total: it never throws and logs nothing. What degrades comes back as a warning, and as
 * the trace when asked for.
 *
 * @param input the presentation's calculated phases and its preset keys
 * @param levels the libraries, highest first; empty is allowed
 * @param options the options; a member left out takes its default
 * @param trace whether to hand back a trace
 */
export function reducePresets(
    input: PresetReductionInput,
    levels: readonly PhaseLevel[],
    options?: PresetReducerOptions,
    trace = false,
): PresetReduction {
    return new ReductionRun(input, levels, options, trace).reduce();
}

// --- The ladder ---

type Phase = keyof AgendaTiming['phases'];

const LADDER: readonly string[] = ['intro', 'talk', 'qa'];

/** The name the trace gives the presentation's own input, which has no position. */
const PRESENTATION_DATA = 'presentation-data';

/** A body a rung answers with: an input phase, an all-phases preset's phase, a phase preset, or a default set's cues or hints alone. */
type Body = {
    label?: string,
    load?: PhaseLoad,
    phaseCues?: PresentationPhaseCue[],
    timerHints?: PresentationPhaseTimerHint[],
    cuesRef?: string,
    timerHintsRef?: string,
    source?: string,
    phasePresetRef?: string,
}

/** The fields the ladder fills, and a preset's `source`. */
type RungField = 'label' | 'load' | 'cues' | 'hints' | 'source';
const ALL_FIELDS: ReadonlySet<RungField> = new Set(['label', 'load', 'cues', 'hints', 'source']);
const CUES_ONLY: ReadonlySet<RungField> = new Set(['cues']);
const HINTS_ONLY: ReadonlySet<RungField> = new Set(['hints']);

/** The fields the ladder fills, with their wire names. */
const LADDER_FIELDS: readonly (readonly [RungField, string])[] = [
    ['label', 'label'], ['load', 'load'], ['cues', 'phaseCues'], ['hints', 'timerHints'],
];

/** A key's answer: the entry's value, the level index it was found at, and the key as that level spells it. */
type Found<T> = { value: T, level: number, key: string };

/**
 * Where a key is looked up from: the phase it's written for, the field that holds it, the step it
 * serves, where it was written (no level is the presentation's own input), and the warning a miss
 * writes.
 */
type LookupSite = {
    phase?: Phase,
    field: string,
    step: number,
    carrierLevel?: number,
    carrierKey?: string,
    missing: 'KeyNotFound' | 'RefNotFound',
}

/** A cue or hint array a rung answers with, and the set it came from when a ref led to it. */
type SetPick = { value: unknown[], refField?: string, setLevel?: number, setKey?: string };

/**
 * One kind of library entry: where a library keeps it, the shape an entry must have to count, and what a
 * warning calls one. An entry of another shape reads as absent, as a missing one does.
 */
type Shelf = { select: (library: PhaseLibrary) => unknown, accepts: (value: unknown) => boolean, noun: string };
const CUE_SETS: Shelf = { select: (library) => library?.cueSets, accepts: Array.isArray, noun: 'cue set' };
const HINT_SETS: Shelf = { select: (library) => library?.hintSets, accepts: Array.isArray, noun: 'hint set' };
const isPreset = (value: unknown): value is Record<string, unknown> => isRecord(value) && !Array.isArray(value);
const ALL_PHASES_PRESETS: Shelf = { select: (library) => library?.phasePresets?.all, accepts: isPreset, noun: 'all-phases preset' };

const isKey = (value: unknown): value is string => typeof value === 'string';

/**
 * One answer on a phase's ladder: a body at a step, with the level and key it was found at. A cue or
 * hint source is resolved once, on first ask, so a ref is looked up (and warns) only when a walk needs
 * this rung's answer for that field.
 */
class Rung {
    private cuesPick: SetPick | null | undefined;
    private hintsPick: SetPick | null | undefined;

    constructor(
        readonly step: number,
        readonly body: Body,
        readonly level: number | undefined,   // undefined for the presentation's own input
        readonly key: string | undefined,
        readonly namedBy: string | undefined, // the field that named the body when it wasn't the obvious one
    ) {}

    sets(field: RungField, ladder: Ladder): boolean {
        switch (field) {
            case 'label': return this.body.label != null;
            case 'load': return this.body.load != null;
            case 'cues': return this.cues(ladder) !== undefined;
            case 'hints': return this.hints(ladder) !== undefined;
            default: return false;
        }
    }

    cues(ladder: Ladder): SetPick | undefined {
        if (this.cuesPick === undefined) {
            this.cuesPick = ladder.pickSet(this, this.body.phaseCues, this.body.cuesRef, 'cuesRef', CUE_SETS) ?? null;
        }
        return this.cuesPick ?? undefined;
    }

    hints(ladder: Ladder): SetPick | undefined {
        if (this.hintsPick === undefined) {
            this.hintsPick = ladder.pickSet(this, this.body.timerHints, this.body.timerHintsRef, 'timerHintsRef', HINT_SETS) ?? null;
        }
        return this.hintsPick ?? undefined;
    }
}

/** A rung built on first need, offering only some fields. */
class LazyRung {
    private rung: Rung | undefined;
    built = false;

    constructor(readonly step: number, readonly offers: ReadonlySet<RungField>, private readonly build: () => Rung | undefined) {}

    get(): Rung | undefined {
        if (!this.built) {
            this.built = true;
            this.rung = this.build();
        }
        return this.rung;
    }
}

/**
 * One phase's ladder: its rungs in step order, whether the phase exists, and each field's winner. A rung
 * past step 1 is built on first need, so its keys are looked up, and warn, only when a walk reaches it:
 * deciding whether a missing phase is added, or finding a field nothing above has set.
 */
class Ladder {
    private readonly rungs: LazyRung[] = [];
    private readonly deferred: PresetWarning[] = [];
    addedBy: Rung | undefined;
    addedByField: 'source' | 'load' | undefined;

    constructor(private readonly run: ReductionRun, readonly phase: Phase, private readonly inputPhase: AgendaPhase | undefined) {}

    get exists(): boolean {
        return this.inputPhase !== undefined || this.addedBy !== undefined;
    }

    add(step: number, offers: ReadonlySet<RungField>, build: () => Rung | undefined): void {
        this.rungs.push(new LazyRung(step, offers, build));
    }

    rungAt(step: number): Rung | undefined {
        return this.rungs.find((rung) => rung.step === step)?.get();
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // Adding a phase stops at the first preset rung that adds it, so under SourceOrLoad, once step 2's load has added the phase, step 3's key is looked up only when a field still needs its answer, over looking up every preset rung of steps 2 and 3 for the add, as the 1409 draft reducer does — once the phase is added no later rung changes that, so the spec's "warns only when the ladder needs its answer" keeps a key no field needs quiet; the C# reducer reads it the same way, and the edge is open with the map's owner (mtng-dotnet-mono#1402)
    /**
     * Settles whether the preset rungs from `firstStep` to `lastStep` add a phase the input lacks: the
     * first that carries `source: 'no-time'`, or a load under `SourceOrLoad`.
     */
    tryAdd(firstStep: number, lastStep: number): void {
        for (const lazy of this.rungs) {
            if (this.exists) return;
            if (lazy.step < firstStep || lazy.step > lastStep || !lazy.offers.has('source')) continue;
            const rung = lazy.get();
            if (rung === undefined) continue;

            if (rung.body.source === 'no-time') {
                this.addedBy = rung;
                this.addedByField = 'source';
            } else if (rung.body.load != null && this.run.addsByLoad) {
                this.addedBy = rung;
                this.addedByField = 'load';
            } else if (rung.body.load != null) {
                // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
                // An AddBlocked is written at each preset step whose load SourceOnly stopped, over writing it only for a phase never added — a blocked load is what happened at that step even when a lower step adds the phase, and the C# trace makes the same call
                this.run.trace({
                    kind: 'AddBlocked', phase: this.phase, field: 'load', step: rung.step, level: rung.level,
                    input: rung.level === undefined, key: rung.key, detail: 'PhaseAddHandling is SourceOnly',
                });
            }
        }
    }

    /** The first rung up to `lastStep` that sets `field`, or undefined when none does. */
    winner(field: RungField, lastStep = Number.POSITIVE_INFINITY): Rung | undefined {
        for (const lazy of this.rungs) {
            if (lazy.step > lastStep) break;
            if (!lazy.offers.has(field)) continue;
            const rung = lazy.get();
            if (rung !== undefined && rung.sets(field, this)) return rung;
        }
        return undefined;
    }

    /**
     * The ladder fields the steps up to `lastStep` set, as the wire spells them. `minutes`, `source`,
     * `start` and `end` are never among them.
     */
    setFields(lastStep: number): string[] {
        return LADDER_FIELDS.filter(([field]) => this.winner(field, lastStep) !== undefined).map(([, name]) => name);
    }

    /**
     * A rung's cue or hint array: inline beats ref on one rung, with no note; a blank ref, or one that
     * finds nothing, leaves the rung without an answer.
     */
    pickSet(rung: Rung, inline: unknown, reference: unknown, refField: string, family: Shelf): SetPick | undefined {
        if (inline != null) return { value: inline as unknown[] };
        const found = this.run.lookupKey<unknown[]>(
            reference,
            {
                phase: this.phase, field: refField, step: rung.step, carrierLevel: rung.level,
                carrierKey: rung.key, missing: 'RefNotFound',
            },
            family,
            this,
        );
        return found === undefined ? undefined : { value: found.value, refField, setLevel: found.level, setKey: found.key };
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A ref's warnings (RefNotFound, a ref's AmbiguousKeyMatch, ChainIgnored) wait until the phase is output, while a pr* key's and a default key's warn as soon as the ladder looks it up, even for a phase it never adds, over writing every warning at lookup as the 1409 draft reducer does — the spec says a ref in a preset for a phase never output never warns, phasePresetRef included (a default all-phases preset's too), and a phase key or a default key is needed to decide whether its phase is added; the C# reducer reads it the same way, and the edges are open with the map's owner (mtng-dotnet-mono#1402)
    /** Holds a ref's warning until the phase is known to be output. */
    defer(warning: PresetWarning): void {
        this.deferred.push(warning);
    }

    /** The reduced phase: the ladder's fields, beside its timing passed through or as a bare no-time. */
    output(): AgendaPhase {
        const label = this.winner('label');
        const load = this.winner('load');
        const cues = this.winner('cues');
        const hints = this.winner('hints');

        if (this.run.tracing) this.traceOutput(label, load, cues, hints);
        for (const warning of this.deferred) this.run.report(warning);

        const out: Record<string, unknown> = this.inputPhase !== undefined ? { ...this.inputPhase } : { source: 'no-time' };
        for (const reference of NAMED_REFERENCES) delete out[reference];
        assign(out, 'label', label?.body.label);
        assign(out, 'load', load?.body.load);
        assign(out, 'phaseCues', cues?.cues(this)?.value);
        assign(out, 'timerHints', hints?.hints(this)?.value);
        return out as AgendaPhase;
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // The trace records only what the reduction looked up: a rung no field and no add needed is never built, so its source is never traced as ignored and its keys never as hidden, over building every rung when a trace is asked for — a trace that looked further would report what the result never depended on, and a traced call would look up, and could warn on, keys an untraced one never reads; the one exception is the quiet lookup for an add a gate blocked, marked where it is made; the C# trace makes the same call
    private traceOutput(label: Rung | undefined, load: Rung | undefined, cues: Rung | undefined, hints: Rung | undefined): void {
        const added = this.addedBy;
        if (added !== undefined) {
            this.run.trace({
                kind: 'PhaseOrigin', phase: this.phase, field: this.addedByField, step: added.step, level: added.level,
                key: added.key, detail: `added by ${this.addedByField}`,
            });
        } else {
            this.run.trace({ kind: 'PhaseOrigin', phase: this.phase, step: 1, input: true, detail: 'in the input' });
            for (const lazy of this.rungs) {
                const ignored = lazy.step > 1 && lazy.built ? lazy.get() : undefined;
                if (ignored?.body.source === 'no-time') {
                    this.run.trace({
                        kind: 'SourceIgnored', phase: this.phase, field: 'source', step: ignored.step, level: ignored.level,
                        key: ignored.key, detail: 'the input has the phase',
                    });
                }
            }
        }

        this.traceField('label', label, undefined);
        this.traceField('load', load, undefined);
        this.traceField('phaseCues', cues, cues?.cues(this));
        this.traceField('timerHints', hints, hints?.hints(this));
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A field no step set is traced as a FieldSource at step 6, over leaving unset fields out of the trace — the spec records each field's step, level and key, step 6 is a step, and the C# trace writes it the same way
    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A field a ref filled is traced with the set's level and key, the ref and the preset that carried it in detail, over naming the carrying preset as the field's source — the set is where the value came from, and the C# trace makes the same call
    private traceField(field: string, winner: Rung | undefined, pick: SetPick | undefined): void {
        if (winner === undefined) {
            this.run.trace({ kind: 'FieldSource', phase: this.phase, field, step: 6, detail: 'set by no step' });
        } else if (pick?.refField !== undefined) {
            this.run.trace({
                kind: 'FieldSource', phase: this.phase, field, step: winner.step, level: pick.setLevel, key: pick.setKey,
                detail: `via ${pick.refField} from ${this.run.describe(winner.level, winner.key)}`,
            });
        } else {
            this.run.trace({
                kind: 'FieldSource', phase: this.phase, field, step: winner.step, level: winner.level,
                input: winner.level === undefined, key: winner.key,
                detail: winner.namedBy !== undefined ? `named by ${winner.namedBy}` : undefined,
            });
        }
    }
}

const assign = (target: Record<string, unknown>, field: string, value: unknown) => {
    if (value === undefined) delete target[field];
    else target[field] = value;
};

type TraceArgs = {
    kind: PresetTraceKind,
    phase?: Phase,
    field?: string,
    step?: number,
    level?: number,     // a level index; undefined with `input` names the presentation's own input
    input?: boolean,
    key?: string,
    detail?: string,
}

/** One call: its levels and options, the lookups every phase shares, and the warnings and trace it hands back. */
class ReductionRun {
    private readonly levels: readonly unknown[];
    private readonly keys: PresetKeys;
    readonly addsByLoad: boolean;
    private readonly warnings: PresetWarning[] = [];
    private readonly warned = new Set<string>();
    private readonly traceEntries: PresetTraceEntry[] | undefined;
    private readonly presetDefaults: DefaultHandling;
    private readonly cueHintDefaults: DefaultHandling;
    private namedAllPhases: Found<AllPhasesPreset> | null | undefined;
    private defaultAllPhases: DefaultFound<AllPhasesPreset> | null | undefined;
    private quiet = 0;   // above 0, lookups write no warning and no trace

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A missing or malformed argument, level, library or input phase reads as absent, a library entry of the wrong shape (a preset that isn't a plain object, a set that isn't an array) reads as missing, and an option outside its values behaves as its default, over throwing a TypeError — the spec says it never throws, and the C# reducer's typed input reads its nulls and unknown enum values the same way
    constructor(
        private readonly input: PresetReductionInput | undefined,
        levels: readonly PhaseLevel[] | undefined,
        options: PresetReducerOptions | undefined,
        trace: boolean,
    ) {
        this.levels = Array.isArray(levels) ? levels : [];
        this.keys = new PresetKeys(options?.keySpaceHandling === 'Trim', options?.keyCaseHandling === 'IgnoreCase');
        this.addsByLoad = options?.phaseAddHandling === 'SourceOrLoad';
        this.presetDefaults = knownHandling(options?.presetDefaultHandling);
        this.cueHintDefaults = knownHandling(options?.cueHintDefaultHandling);
        this.traceEntries = trace === true ? [] : undefined;
    }

    get tracing(): boolean {
        return this.traceEntries !== undefined;
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A phase key outside intro, talk and qa passes through with step 1 alone, an input phase keeps every member it came with but those that name something to look up, and the members of prPhasesCalculated beside phases pass through, over dropping whatever the types don't name, as the C# reducer's typed records do — "every input phase is output", the spec passes minutes, source, start, end, fit and resolverNotes through as they came, and a host's own members are data the reduction has no reason to touch
    reduce(): PresetReduction {
        const calculated: unknown = this.input?.prPhasesCalculated;
        const inputPhases = isRecord(calculated) && isRecord(calculated.phases) ? calculated.phases : undefined;
        const stray = inputPhases === undefined ? [] : Object.keys(inputPhases).filter((key) => !LADDER.includes(key)).sort();

        const phases: Record<string, AgendaPhase> = {};
        for (const phase of [...LADDER, ...stray]) {
            const own = inputPhases !== undefined && Object.hasOwn(inputPhases, phase) ? inputPhases[phase] : undefined;
            const reduced = this.reducePhase(phase as Phase, isRecord(own) ? own as AgendaPhase : undefined);
            if (reduced !== undefined) define(phases, phase, reduced);
        }

        const timing = detach(isRecord(calculated) ? { ...calculated, phases } : { phases }) as AgendaTiming;
        const reduction: PresetReduction = { timing, warnings: this.warnings };
        if (this.traceEntries !== undefined) reduction.trace = this.traceEntries;
        return reduction;
    }

    /**
     * Looks `key` up across every level, highest first, among the shelf's entries of the shape it
     * accepts. A missing key is not set; a blank one is not set either, and is traced. A key that finds
     * nothing warns with the site's kind; a match several keys on one level share warns
     * AmbiguousKeyMatch. `deferTo` holds the warnings until its phase is output.
     */
    lookupKey<T>(key: unknown, site: LookupSite, shelf: Shelf, deferTo: Ladder | undefined): Found<T> | undefined {
        if (!isKey(key)) return undefined;
        // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
        // A blank key skipped is traced with the level and key of the preset that holds it, over a key member holding the blank — a blank names nothing, and where it was written is what lets a reader find it; the C# trace makes the same call
        if (isBlankKey(key)) {
            this.trace({
                kind: 'BlankKeySkipped', phase: site.phase, field: site.field, step: site.step, level: site.carrierLevel,
                input: site.carrierLevel === undefined, key: site.carrierKey,
            });
            return undefined;
        }

        for (let level = 0; level < this.levels.length; level++) {
            const match = this.keys.match<T>(this.entries(level, shelf.select), key, shelf.accepts);
            if (match === undefined) continue;

            if (match.count > 1) {
                this.warn(
                    'AmbiguousKeyMatch', site.phase, key,
                    `${site.field} '${key}'${forPhase(site.phase)} matches ${match.count} keys at ${this.describe(level, undefined)} under ${this.keys.describe()}; '${match.key}' wins, first in ordinal order.`,
                    deferTo,
                );
            }
            if (this.tracing) this.traceHidden(key, site, shelf, level);
            return { value: match.value, level, key: match.key };
        }

        this.warn(site.missing, site.phase, key, `${site.field} '${key}'${forPhase(site.phase)} finds no ${shelf.noun} at any level; it counts as not set.`, deferTo);
        return undefined;
    }

    /** Writes a warning now, once per (kind, phase, key). */
    report(warning: PresetWarning): void {
        const id = `${warning.kind}\u0000${warning.phase ?? ''}\u0000${warning.key}`;
        if (this.warned.has(id)) return;
        this.warned.add(id);
        this.warnings.push(warning);
    }

    /** Adds a trace entry when the call asked for one, with only the members it has. */
    trace(args: TraceArgs): void {
        if (this.traceEntries === undefined || this.quiet > 0) return;
        const entry: PresetTraceEntry = { kind: args.kind };
        if (args.phase !== undefined) entry.phase = args.phase;
        if (args.field !== undefined) entry.field = args.field;
        if (args.step !== undefined) entry.step = args.step;
        if (args.level !== undefined) {
            entry.levelPosition = args.level + 1;
            const name = this.levelName(args.level);
            if (name !== undefined) entry.levelName = name;
        } else if (args.input === true) {
            entry.levelName = PRESENTATION_DATA;
        }
        if (args.key !== undefined) entry.key = args.key;
        if (args.detail !== undefined) entry.detail = args.detail;
        this.traceEntries.push(entry);
    }

    /** Where a key was written, for a text: the presentation's own input, or a level and its key. */
    describe(level: number | undefined, key: string | undefined): string {
        if (level === undefined) return PRESENTATION_DATA;
        const name = this.levelName(level);
        const at = `level ${level + 1}${name !== undefined ? ` (${name})` : ''}`;
        return key === undefined ? at : `${at} '${key}'`;
    }

    private reducePhase(phase: Phase, inputPhase: AgendaPhase | undefined): AgendaPhase | undefined {
        const ladder = new Ladder(this, phase, inputPhase);
        if (inputPhase !== undefined) {
            const input = new Rung(1, inputPhase, undefined, undefined, undefined);
            ladder.add(1, ALL_FIELDS, () => input);
        }

        if (LADDER.includes(phase)) {
            ladder.add(2, ALL_FIELDS, () => this.namedAllPhasesRung(phase));
            ladder.add(3, ALL_FIELDS, () => this.namedPhasePresetRung(ladder));
            ladder.tryAdd(2, 3);
            this.applyDefaultPresets(ladder);
        }

        if (!ladder.exists) return undefined;
        if (LADDER.includes(phase)) this.applyDefaultSets(ladder);
        return ladder.output();
    }

    /** Step 4, behind presetDefaultHandling: the default presets' rungs, and whether they add the phase. */
    private applyDefaultPresets(ladder: Ladder): void {
        if (this.checkGate(ladder, 4, 'PresetDefaultHandling', this.presetDefaults)) {
            let rungs: Rung[] | undefined;
            const defaults = () => (rungs ??= this.defaultPresetRungs(ladder));
            ladder.add(4, ALL_FIELDS, () => defaults()[0]);
            ladder.add(4, ALL_FIELDS, () => defaults()[1]);
            ladder.tryAdd(4, 4);
        } else if (this.tracing && !ladder.exists) {
            this.traceBlockedAdd(ladder);
        }
    }

    /** Step 5, behind cueHintDefaultHandling: the phase's default cue set and hint set, each a rung offering only its own field. */
    private applyDefaultSets(ladder: Ladder): void {
        if (!this.checkGate(ladder, 5, 'CueHintDefaultHandling', this.cueHintDefaults)) return;
        const phase = ladder.phase;
        ladder.add(5, CUES_ONLY, () => this.defaultSetRung(phase, 'cueSets', CUE_SETS, (set) => ({ phaseCues: set as PresentationPhaseCue[] })));
        ladder.add(5, HINTS_ONLY, () => this.defaultSetRung(phase, 'hintSets', HINT_SETS, (set) => ({ timerHints: set as PresentationPhaseTimerHint[] })));
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A gate's check is traced as a DefaultCheck with no field, level or key, and the option, its evidence and its result in detail, over the option's name in field — field holds a wire field everywhere else in the trace, the spec puts a gate's evidence and result in the trace, and the C# trace makes the same call
    private checkGate(ladder: Ladder, step: number, option: string, handling: DefaultHandling): boolean {
        let applies = false;
        let evidence = 'defaults are off';
        if (handling === 'Always') {
            applies = true;
            evidence = ladder.exists ? 'the phase exists' : 'the phase does not exist yet, and a default may add it';
        } else if (handling === 'IfPhaseExists') {
            applies = ladder.exists;
            evidence = ladder.exists ? 'the phase exists' : 'the phase does not exist';
        } else if (handling === 'IfNothingSet' && !ladder.exists) {
            evidence = 'the phase does not exist';
        } else if (handling === 'IfNothingSet') {
            const above = step - 1;
            const set = ladder.setFields(above);
            applies = set.length === 0;
            evidence = applies
                ? `the phase exists, and steps 1 to ${above} set none of label, load, phaseCues and timerHints`
                : `steps 1 to ${above} set ${set.join(', ')}`;
        }
        this.trace({
            kind: 'DefaultCheck', phase: ladder.phase, step,
            detail: `${option} is ${handling}: ${evidence}; the defaults ${applies ? 'apply' : 'do not apply'}`,
        });
        return applies;
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // When tracing, a phase that doesn't exist and whose default presets a gate stopped has them looked up with warnings and trace held back, to write the AddBlocked of the add the gate stopped, over writing no AddBlocked for a gated default, or one for every gated phase without looking — the ticket asks for an add a gate blocks, the spec says a default its gate stopped never warns, a call without a trace never looks, and the C# reducer makes the same call
    private traceBlockedAdd(ladder: Ladder): void {
        this.quiet++;
        const rungs = this.defaultPresetRungs(ladder);
        this.quiet--;
        for (const rung of rungs) {
            const field = rung.body.source === 'no-time' ? 'source' : rung.body.load != null && this.addsByLoad ? 'load' : undefined;
            if (field !== undefined) {
                this.trace({
                    kind: 'AddBlocked', phase: ladder.phase, field, step: 4, level: rung.level, key: rung.key,
                    detail: `PresetDefaultHandling is ${this.presetDefaults}`,
                });
                return;
            }
        }
    }

    /**
     * Step 4's rungs: the default all-phases preset's body for the phase and one default phase preset,
     * ordered by the level that named them, higher first, and the all-phases body first on one level. A
     * named preset of the same kind skips each, the all-phases preset with its phasePresetRef.
     */
    private defaultPresetRungs(ladder: Ladder): Rung[] {
        const phase = ladder.phase;
        const rungs: { namedAt: number, rung: Rung }[] = [];
        let all: DefaultFound<AllPhasesPreset> | undefined;
        let allBody: Body | undefined;

        const namedAll = ladder.rungAt(2);
        if (namedAll !== undefined) {
            this.traceSkip((keys) => keys.phasePresets?.all, phase, ALL_PHASES_DEFAULT, namedAll, `skipped: the named all-phases preset has a body for ${phase}`);
        } else {
            all = this.defaultAllPhasesPreset();
            allBody = all === undefined ? undefined : bodyFor(all.found.value, phase);
            if (all !== undefined && allBody !== undefined) {
                rungs.push({ namedAt: all.namedAt, rung: new Rung(4, allBody, all.found.level, all.found.key, ALL_PHASES_DEFAULT) });
            }
        }

        const namedPhase = ladder.rungAt(3);
        if (namedPhase !== undefined) {
            this.traceSkip((keys) => keys.phasePresets?.[phase], phase, phaseDefault(phase), namedPhase, `skipped: a named ${presetNoun(phase)} applies`);
        } else {
            const chosen = this.defaultPhasePreset(ladder, all, allBody);
            if (chosen !== undefined) rungs.push(chosen);
        }

        return rungs.sort((a, b) => a.namedAt - b.namedAt).map((entry) => entry.rung);
    }

    /** The default all-phases preset: the first key a level sets that finds one, looked up once. */
    private defaultAllPhasesPreset(): DefaultFound<AllPhasesPreset> | undefined {
        if (this.defaultAllPhases !== undefined) return this.defaultAllPhases ?? undefined;
        const slot = this.defaultSlot<AllPhasesPreset>(undefined, ALL_PHASES_DEFAULT, 4, (keys) => keys.phasePresets?.all, ALL_PHASES_PRESETS);
        if (this.quiet === 0) this.defaultAllPhases = slot ?? null;
        return slot;
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // Step 4 picks its phase preset level by level — a level's defaultKeys.phasePresets.<phase>, then, on the level that named the default all-phases preset, its phasePresetRef — and stops at the first that finds a preset, over resolving defaultKeys.phasePresets.<phase> across every level before comparing levels, as the 1409 draft reducer does — the output is the same, a lower level's key the choice never reaches isn't needed, so the spec's "warns only when the ladder needs its answer" keeps it quiet; the C# reducer reads it the same way, and the edge is open with the map's owner (mtng-dotnet-mono#1402)
    private defaultPhasePreset(ladder: Ladder, all: DefaultFound<AllPhasesPreset> | undefined, allBody: Body | undefined): { namedAt: number, rung: Rung } | undefined {
        const phase = ladder.phase;
        const field = phaseDefault(phase);
        const keyOf: KeyOf = (keys) => keys.phasePresets?.[phase];
        const shelf = phasePresetShelf(phase);
        for (let level = 0; level < this.levels.length; level++) {
            let found = this.defaultKeyAt<Body>(level, phase, field, 4, keyOf, shelf);
            let namedBy = field;
            if (found === undefined && all !== undefined && level === all.namedAt && allBody?.phasePresetRef != null) {
                found = this.lookupKey<Body>(
                    allBody.phasePresetRef,
                    {
                        phase, field: 'phasePresetRef', step: 4, carrierLevel: all.found.level, carrierKey: all.found.key,
                        missing: 'RefNotFound',
                    },
                    shelf,
                    ladder,
                );
                namedBy = 'phasePresetRef';
            }
            if (found !== undefined) {
                this.traceHiddenDefaults(phase, field, 4, keyOf, level);
                return { namedAt: level, rung: this.phasePresetRung(ladder, 4, found, namedBy) };
            }
        }
        return undefined;
    }

    /** Step 5's rung for one set family: the phase's default set, from the first level whose key finds one. */
    private defaultSetRung(phase: Phase, family: 'cueSets' | 'hintSets', sets: Shelf, body: (set: unknown[]) => Body): Rung | undefined {
        const field = `defaultKeys.${family}.${phase}`;
        const slot = this.defaultSlot<unknown[]>(phase, field, 5, (keys) => keys[family]?.[phase], sets);
        return slot === undefined ? undefined : new Rung(5, body(slot.found.value), slot.found.level, slot.found.key, field);
    }

    /**
     * A default key: the first level that sets one that finds something, the key looked up across every
     * level. A blank key, or one that finds nothing, gives way to the next level's.
     */
    private defaultSlot<T>(phase: Phase | undefined, field: string, step: number, keyOf: KeyOf, shelf: Shelf): DefaultFound<T> | undefined {
        for (let level = 0; level < this.levels.length; level++) {
            const found = this.defaultKeyAt<T>(level, phase, field, step, keyOf, shelf);
            if (found !== undefined) {
                this.traceHiddenDefaults(phase, field, step, keyOf, level);
                return { found, namedAt: level };
            }
        }
        return undefined;
    }

    /** The default key one level sets, looked up across every level; undefined when it sets none, sets a blank one, or the key finds nothing. */
    private defaultKeyAt<T>(level: number, phase: Phase | undefined, field: string, step: number, keyOf: KeyOf, shelf: Shelf): Found<T> | undefined {
        const key = this.defaultKeyOf(level, keyOf);
        const found = this.lookupKey<T>(key, { phase, field, step, carrierLevel: level, missing: 'KeyNotFound' }, shelf, undefined);
        // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
        // DefaultKeySource is written for every default key the ladder looked up, one that gave way included, with where it resolved in detail, over writing it only for the key that won — the spec records each default key's level, and a key that gave way is why a lower level's default applies; the C# trace makes the same call
        if (isKey(key) && !isBlankKey(key)) {
            this.trace({
                kind: 'DefaultKeySource', phase, field, step, level, key,
                detail: found === undefined ? "finds nothing; the next level's default applies" : `finds ${this.describe(found.level, found.key)}`,
            });
        }
        return found;
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A same-kind skip is traced as a DefaultCheck on the skipped default key's field, naming the named preset that skips it, over leaving the skip untraced — a default whose silence the trace can't explain is what the trace exists to answer, and the C# trace makes the same call
    /** Traces a same-kind skip, when some level sets the default key it skips. */
    private traceSkip(keyOf: KeyOf, phase: Phase, field: string, named: Rung, detail: string): void {
        if (!this.tracing) return;
        for (let level = 0; level < this.levels.length; level++) {
            const key = this.defaultKeyOf(level, keyOf);
            if (isKey(key) && !isBlankKey(key)) {
                this.trace({ kind: 'DefaultCheck', phase, field, step: 4, level: named.level, key: named.key, detail });
                return;
            }
        }
    }

    private traceHiddenDefaults(phase: Phase | undefined, field: string, step: number, keyOf: KeyOf, winner: number): void {
        if (!this.tracing) return;
        for (let level = winner + 1; level < this.levels.length; level++) {
            const key = this.defaultKeyOf(level, keyOf);
            if (isKey(key) && !isBlankKey(key)) {
                this.trace({ kind: 'HiddenKey', phase, field, step, level, key, detail: `hidden by level ${winner + 1}` });
            }
        }
    }

    /** The default key `keyOf` reads from one level's `defaultKeys`. */
    private defaultKeyOf(level: number, keyOf: KeyOf): unknown {
        const at = this.levels[level];
        const library = isRecord(at) ? at.library : undefined;
        const keys = isRecord(library) ? library.defaultKeys : undefined;
        return isRecord(keys) ? keyOf(keys as DefaultKeys) : undefined;
    }

    /** Step 2: the named all-phases preset's own body for the phase. */
    private namedAllPhasesRung(phase: Phase): Rung | undefined {
        if (this.namedAllPhases === undefined) {
            this.namedAllPhases = this.lookupKey<AllPhasesPreset>(
                this.input?.prPhasesPreset,
                { field: 'prPhasesPreset', step: 2, missing: 'KeyNotFound' },
                ALL_PHASES_PRESETS,
                undefined,
            ) ?? null;
        }

        const found = this.namedAllPhases;
        const body = found === null ? undefined : bodyFor(found.value, phase);
        return found !== null && body !== undefined ? new Rung(2, body, found.level, found.key, undefined) : undefined;
    }

    /**
     * Step 3: one phase preset — the presentation's key for the phase, otherwise the one the all-phases
     * preset names. Phase presets never stack.
     */
    private namedPhasePresetRung(ladder: Ladder): Rung | undefined {
        const phase = ladder.phase;
        const field = PRESENTATION_KEYS[phase];
        const shelf = phasePresetShelf(phase);
        const named = this.lookupKey<Body>(
            this.input?.[field],
            { phase, field, step: 3, missing: 'KeyNotFound' },
            shelf,
            undefined,
        );
        if (named !== undefined) return this.phasePresetRung(ladder, 3, named, undefined);

        const allPhases = ladder.rungAt(2);
        if (allPhases?.body.phasePresetRef != null) {
            const referenced = this.lookupKey<Body>(
                allPhases.body.phasePresetRef,
                {
                    phase, field: 'phasePresetRef', step: 3, carrierLevel: allPhases.level, carrierKey: allPhases.key,
                    missing: 'RefNotFound',
                },
                shelf,
                ladder,
            );
            if (referenced !== undefined) return this.phasePresetRung(ladder, 3, referenced, 'phasePresetRef');
        }

        return undefined;
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // ChainIgnored names the ignored phasePresetRef as its key, over naming the carrying preset's key — the warning reports the name the ladder ignores, as KeyNotFound and RefNotFound report the name that found nothing, and the C# reducer reads it the same way
    private phasePresetRung(ladder: Ladder, step: number, found: Found<Body>, namedBy: string | undefined): Rung {
        const body: Body = isRecord(found.value) ? found.value : {};
        const chain = body.phasePresetRef;
        if (isKey(chain) && !isBlankKey(chain)) {
            this.warn(
                'ChainIgnored', ladder.phase, chain,
                `${presetNoun(ladder.phase)} '${found.key}' at ${this.describe(found.level, undefined)} names '${chain}' with phasePresetRef; only an all-phases preset may name a phase preset, so the name is ignored.`,
                ladder,
            );
        }
        return new Rung(step, body, found.level, found.key, namedBy);
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A warning's text leaves out prId, over leading with it — the spec's text may quote keys but never a field's value, prId is a field's value, the caller holds the id it reduced, and the C# reducer's text leaves it out too
    private warn(kind: PresetWarningKind, phase: Phase | undefined, key: string, text: string, deferTo: Ladder | undefined): void {
        if (this.quiet > 0) return;
        const warning: PresetWarning = phase === undefined ? { kind, key, text } : { kind, phase, key, text };
        if (deferTo !== undefined) deferTo.defer(warning);
        else this.report(warning);
    }

    private traceHidden(key: string, site: LookupSite, shelf: Shelf, winner: number): void {
        for (let level = winner + 1; level < this.levels.length; level++) {
            const hidden = this.keys.match<unknown>(this.entries(level, shelf.select), key, shelf.accepts);
            if (hidden !== undefined) {
                this.trace({
                    kind: 'HiddenKey', phase: site.phase, field: site.field, step: site.step, level,
                    key: hidden.key, detail: `hidden by level ${winner + 1}`,
                });
            }
        }
    }

    private entries(level: number, select: (library: PhaseLibrary) => unknown): unknown {
        const at = this.levels[level];
        const library = isRecord(at) ? at.library : undefined;
        return isRecord(library) ? select(library as PhaseLibrary) : undefined;
    }

    private levelName(level: number): string | undefined {
        const at = this.levels[level];
        return isRecord(at) && isKey(at.name) ? at.name : undefined;
    }
}

type DefaultKeys = NonNullable<PhaseLibrary['defaultKeys']>;

/** Reads one default key from a level's `defaultKeys`. */
type KeyOf = (keys: DefaultKeys) => unknown;

/** A default key's answer, and the level that named it. */
type DefaultFound<T> = { found: Found<T>, namedAt: number };

const ALL_PHASES_DEFAULT = 'defaultKeys.phasePresets.all';

const phaseDefault = (phase: Phase) => `defaultKeys.phasePresets.${phase}`;

const DEFAULT_HANDLINGS: readonly string[] = ['Always', 'IfPhaseExists', 'IfNothingSet', 'Never'];

const knownHandling = (value: unknown): DefaultHandling =>
    (typeof value === 'string' && DEFAULT_HANDLINGS.includes(value) ? value as DefaultHandling : 'Always');

/** An all-phases preset's body for one phase, when it has one. */
const bodyFor = (preset: unknown, phase: Phase): Body | undefined => {
    const body = isPreset(preset) ? preset[phase] : undefined;
    return isPreset(body) ? body as Body : undefined;
};

const phasePresetShelf = (phase: Phase): Shelf =>
    ({ select: (library) => library?.phasePresets?.[phase], accepts: isPreset, noun: presetNoun(phase) });

/** The members that name something to look up: none survives into the output. */
const NAMED_REFERENCES = ['cuesRef', 'timerHintsRef', 'phasePresetRef', 'prPhasesPreset', 'prIntroPreset', 'prTalkPreset', 'prQaPreset'] as const;

/** Sets `key` as an own member, `__proto__` included, where assigning it would reach the prototype. */
const define = (target: Record<string, unknown>, key: string, value: unknown): void => {
    Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
};

// TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// The result is a copy of plain data, sharing no array or object with the input or the libraries, over handing back the input's and the libraries' own arrays and objects — the spec lets the caller append the warnings to resolverNotes, which would otherwise write into its input, and a caller sorting a phase's cues would reorder a library's set for every later reduction; the C# reducer's records are read-only, which a TypeScript result can only match by copying
/**
 * A copy of plain data, arrays and plain objects all the way down, so the result shares nothing a caller
 * could change with the input or the libraries. Anything else is kept as it is; a cycle is copied as one.
 */
const detach = (value: unknown, copies = new Map<object, unknown>()): unknown => {
    if (typeof value !== 'object' || value === null) return value;
    const done = copies.get(value);
    if (done !== undefined) return done;
    if (Array.isArray(value)) {
        const copy: unknown[] = [];
        copies.set(value, copy);
        for (const item of value) copy.push(detach(item, copies));
        return copy;
    }
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return value;
    const copy: Record<string, unknown> = {};
    copies.set(value, copy);
    for (const key of Object.keys(value)) define(copy, key, detach((value as Record<string, unknown>)[key], copies));
    return copy;
};

const PRESENTATION_KEYS: Record<Phase, 'prIntroPreset' | 'prTalkPreset' | 'prQaPreset'> = {
    intro: 'prIntroPreset',
    talk: 'prTalkPreset',
    qa: 'prQaPreset',
};

const presetNoun = (phase: Phase) => `${phase} preset`;

const forPhase = (phase: Phase | undefined) => (phase === undefined ? '' : ` for ${phase}`);
