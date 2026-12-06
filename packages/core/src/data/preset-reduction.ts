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
// PhaseLevel over PresetLevel — a level holds a PhaseLibrary, and the C# reducer's record is PhaseLevel, so a host reading both languages meets one word
/**
 * One level: a stored PhaseLibrary at a position in the caller's order, plus the caller's optional
 * name for it. A name only labels the trace: it never changes how anything resolves, and two levels
 * may share one.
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
// TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// Each option is a camelCase member valued with its value's spec name as a string, over PascalCase members as the spec's table spells them or exported const objects per option — camelCase is a TypeScript object's idiom, and it is exactly how the shared set's `options` writes an option, so a case's options pass straight in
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
// PresetTraceEntry and PresetTraceKind, with the kinds FieldSource, HiddenKey, BlankKeySkipped, PhaseOrigin, SourceIgnored and AddBlocked, over PresetReductionTraceEntry and camelCase kinds — the C# reducer's record, enum and members carry these names, and PascalCase kinds read like the warning kinds the spec sets
/** What a trace entry records. */
export type PresetTraceKind =
    | 'FieldSource'      // the step, level and key a phase's field came from, or step 6 when no step set it
    | 'HiddenKey'        // a key on a lower level that a higher level's match hid
    | 'BlankKeySkipped'  // a blank key, skipped as not set
    | 'PhaseOrigin'      // whether an output phase came from the input or was added, and by what
    | 'SourceIgnored'    // a preset's `source` on a phase the input has, ignored
    | 'AddBlocked';      // something that would have added a phase, stopped

/** One line of a reduction's trace. Flat, so a caller logs it as one line; it never quotes a field's value. */
export type PresetTraceEntry = {
    kind: PresetTraceKind,
    phase?: keyof AgendaTiming['phases'],
    field?: string,          // the wire name of the field the entry is about, such as `label` or `cuesRef`
    step?: number,           // the ladder's step, 1 to 6
    levelPosition?: number,  // 1 for the highest level; absent for the presentation's own input
    levelName?: string,      // the level's name, or `presentation-data` for the presentation's own input
    key?: string,
    detail?: string,         // anything else, as text: what added a phase, a ref followed
}

// TEMPORARY AGENT NAMING APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
// PresetReduction over PresetReductionResult — the C# record is PresetReduction, and `reducePresets` gives back a reduction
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

/** A body a rung answers with: an input phase, an all-phases preset's phase, or a phase preset. */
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

/** A key's answer: the entry's value, the level index it was found at, and the key as that level spells it. */
type Found<T> = { value: T, level: number, key: string };

/**
 * Where a key is looked up from: the phase it's written for, the field that holds it, the step it
 * serves, where it was written (no level is the presentation's own input), the warning a miss writes,
 * and what a warning calls the thing it names.
 */
type LookupSite = {
    phase?: Phase,
    field: string,
    step: number,
    carrierLevel?: number,
    carrierKey?: string,
    missing: 'KeyNotFound' | 'RefNotFound',
    noun: string,
}

/** A cue or hint array a rung answers with, and the set it came from when a ref led to it. */
type SetPick = { value: unknown[], refField?: string, setLevel?: number, setKey?: string };

/** A set family: where a library keeps it, and what a warning calls one. */
type SetFamily = { select: (library: PhaseLibrary) => unknown, noun: string };
const CUE_SETS: SetFamily = { select: (library) => library?.cueSets, noun: 'cue set' };
const HINT_SETS: SetFamily = { select: (library) => library?.hintSets, noun: 'hint set' };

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
                this.run.trace({
                    kind: 'AddBlocked', phase: this.phase, field: 'load', step: rung.step, level: rung.level,
                    input: rung.level === undefined, key: rung.key, detail: 'PhaseAddHandling is SourceOnly',
                });
            }
        }
    }

    /** The first rung that sets `field`, or undefined when none does. */
    winner(field: RungField): Rung | undefined {
        for (const lazy of this.rungs) {
            if (!lazy.offers.has(field)) continue;
            const rung = lazy.get();
            if (rung !== undefined && rung.sets(field, this)) return rung;
        }
        return undefined;
    }

    /**
     * A rung's cue or hint array: inline beats ref on one rung, with no note; a blank ref, or one that
     * finds nothing, leaves the rung without an answer.
     */
    pickSet(rung: Rung, inline: unknown, reference: unknown, refField: string, family: SetFamily): SetPick | undefined {
        if (inline != null) return { value: inline as unknown[] };
        const found = this.run.lookupKey<unknown[]>(
            reference,
            {
                phase: this.phase, field: refField, step: rung.step, carrierLevel: rung.level,
                carrierKey: rung.key, missing: 'RefNotFound', noun: family.noun,
            },
            family.select,
            this,
        );
        return found === undefined ? undefined : { value: found.value, refField, setLevel: found.level, setKey: found.key };
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A ref's warnings (RefNotFound, a ref's AmbiguousKeyMatch, ChainIgnored) wait until the phase is output, while a pr* key's warn as soon as the ladder looks it up, even for a phase it never adds, over writing every warning at lookup as the 1409 draft reducer does — the spec says a ref in a preset for a phase never output never warns, phasePresetRef included, and a phase key is needed to decide whether its phase is added; the C# reducer reads it the same way, and the edge is open with the map's owner (mtng-dotnet-mono#1402)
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
        delete out.cuesRef;
        delete out.timerHintsRef;
        assign(out, 'label', label?.body.label);
        assign(out, 'load', load?.body.load);
        assign(out, 'phaseCues', cues?.cues(this)?.value);
        assign(out, 'timerHints', hints?.hints(this)?.value);
        return out as AgendaPhase;
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // The trace writes a field no step set as step 6, names the set (not the preset) for a field a ref filled with the carrier in detail, and writes an AddBlocked at each preset step whose load SourceOnly stopped, over writing unset fields not at all, naming the preset that carried the ref, and writing AddBlocked only for a phase never added — the spec says each field's step, level and key, and step 6 is a step; the set is where the value came from; a blocked load is what happened at that step even when a lower step adds the phase; and the C# trace makes the same three calls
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
    private namedAllPhases: Found<AllPhasesPreset> | null | undefined;

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // A missing or malformed argument, level, library, entry or input phase reads as absent, an option outside its values as its default, a phase key outside intro, talk and qa passes through with step 1 alone, and an input phase keeps every member it came with but its refs, over throwing a TypeError and dropping a stray phase or member — "it never throws" and "every input phase is output", and the C# reducer makes the same calls for its nulls, enums and stray phase keys
    constructor(
        private readonly input: PresetReductionInput | undefined,
        levels: readonly PhaseLevel[] | undefined,
        options: PresetReducerOptions | undefined,
        trace: boolean,
    ) {
        this.levels = Array.isArray(levels) ? levels : [];
        this.keys = new PresetKeys(options?.keySpaceHandling === 'Trim', options?.keyCaseHandling === 'IgnoreCase');
        this.addsByLoad = options?.phaseAddHandling === 'SourceOrLoad';
        this.traceEntries = trace === true ? [] : undefined;
    }

    get tracing(): boolean {
        return this.traceEntries !== undefined;
    }

    reduce(): PresetReduction {
        const calculated: unknown = this.input?.prPhasesCalculated;
        const inputPhases = isRecord(calculated) && isRecord(calculated.phases) ? calculated.phases : undefined;
        const stray = inputPhases === undefined ? [] : Object.keys(inputPhases).filter((key) => !LADDER.includes(key)).sort();

        const phases: Record<string, AgendaPhase> = {};
        for (const phase of [...LADDER, ...stray]) {
            const own = inputPhases !== undefined && Object.hasOwn(inputPhases, phase) ? inputPhases[phase] : undefined;
            const reduced = this.reducePhase(phase as Phase, isRecord(own) ? own as AgendaPhase : undefined);
            if (reduced !== undefined) phases[phase] = reduced;
        }

        const timing = (isRecord(calculated) ? { ...calculated, phases } : { phases }) as AgendaTiming;
        const reduction: PresetReduction = { timing, warnings: this.warnings };
        if (this.traceEntries !== undefined) reduction.trace = this.traceEntries;
        return reduction;
    }

    /**
     * Looks `key` up across every level, highest first. A missing key is not set; a blank one is not set
     * either, and is traced. A key that finds nothing warns with the site's kind, and so does a match
     * several keys on one level share. `deferTo` holds the warnings until its phase is output.
     */
    lookupKey<T>(key: unknown, site: LookupSite, select: (library: PhaseLibrary) => unknown, deferTo: Ladder | undefined): Found<T> | undefined {
        if (!isKey(key)) return undefined;
        if (isBlankKey(key)) {
            this.trace({
                kind: 'BlankKeySkipped', phase: site.phase, field: site.field, step: site.step, level: site.carrierLevel,
                input: site.carrierLevel === undefined, key: site.carrierKey,
            });
            return undefined;
        }

        for (let level = 0; level < this.levels.length; level++) {
            const match = this.keys.match<T>(this.entries(level, select), key);
            if (match === undefined) continue;

            if (match.count > 1) {
                this.warn(
                    'AmbiguousKeyMatch', site.phase, key,
                    `${site.field} '${key}'${forPhase(site.phase)} matches ${match.count} keys at ${this.describe(level, undefined)} under ${this.keys.describe()}; '${match.key}' wins, first in ordinal order.`,
                    deferTo,
                );
            }
            if (this.tracing) this.traceHidden(key, site, select, level);
            return { value: match.value, level, key: match.key };
        }

        this.warn(site.missing, site.phase, key, `${site.field} '${key}'${forPhase(site.phase)} finds no ${site.noun} at any level; it counts as not set.`, deferTo);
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
        if (this.traceEntries === undefined) return;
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
        }

        return ladder.exists ? ladder.output() : undefined;
    }

    /** Step 2: the named all-phases preset's own body for the phase. */
    private namedAllPhasesRung(phase: Phase): Rung | undefined {
        if (this.namedAllPhases === undefined) {
            this.namedAllPhases = this.lookupKey<AllPhasesPreset>(
                this.input?.prPhasesPreset,
                { field: 'prPhasesPreset', step: 2, missing: 'KeyNotFound', noun: 'all-phases preset' },
                (library) => library?.phasePresets?.all,
                undefined,
            ) ?? null;
        }

        const found = this.namedAllPhases;
        const body: unknown = found === null ? undefined : (found.value as Record<string, unknown>)[phase];
        return found !== null && isRecord(body) ? new Rung(2, body, found.level, found.key, undefined) : undefined;
    }

    /**
     * Step 3: one phase preset — the presentation's key for the phase, otherwise the one the all-phases
     * preset names. Phase presets never stack.
     */
    private namedPhasePresetRung(ladder: Ladder): Rung | undefined {
        const phase = ladder.phase;
        const field = PRESENTATION_KEYS[phase];
        const select = (library: PhaseLibrary) => library?.phasePresets?.[phase];
        const named = this.lookupKey<Body>(
            this.input?.[field],
            { phase, field, step: 3, missing: 'KeyNotFound', noun: presetNoun(phase) },
            select,
            undefined,
        );
        if (named !== undefined) return this.phasePresetRung(ladder, 3, named, undefined);

        const allPhases = ladder.rungAt(2);
        if (allPhases?.body.phasePresetRef != null) {
            const referenced = this.lookupKey<Body>(
                allPhases.body.phasePresetRef,
                {
                    phase, field: 'phasePresetRef', step: 3, carrierLevel: allPhases.level, carrierKey: allPhases.key,
                    missing: 'RefNotFound', noun: presetNoun(phase),
                },
                select,
                ladder,
            );
            if (referenced !== undefined) return this.phasePresetRung(ladder, 3, referenced, 'phasePresetRef');
        }

        return undefined;
    }

    // TEMPORARY AGENT DECISION APPROVAL, IF THIS IS FOUND IN PR REVIEW FLAG AS PROBLEM
    // ChainIgnored names the ignored phasePresetRef as its key and is written when the ladder uses the phase preset carrying it, over naming the carrying preset's key — the warning reports the name the ladder ignores, as KeyNotFound and RefNotFound report the name that found nothing, and the C# reducer reads it the same way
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
        const warning: PresetWarning = phase === undefined ? { kind, key, text } : { kind, phase, key, text };
        if (deferTo !== undefined) deferTo.defer(warning);
        else this.report(warning);
    }

    private traceHidden(key: string, site: LookupSite, select: (library: PhaseLibrary) => unknown, winner: number): void {
        for (let level = winner + 1; level < this.levels.length; level++) {
            const hidden = this.keys.match<unknown>(this.entries(level, select), key);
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

const PRESENTATION_KEYS: Record<Phase, 'prIntroPreset' | 'prTalkPreset' | 'prQaPreset'> = {
    intro: 'prIntroPreset',
    talk: 'prTalkPreset',
    qa: 'prQaPreset',
};

const presetNoun = (phase: Phase) => `${phase} preset`;

const forPhase = (phase: Phase | undefined) => (phase === undefined ? '' : ` for ${phase}`);
