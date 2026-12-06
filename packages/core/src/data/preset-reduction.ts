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

/**
 * One level: a stored PhaseLibrary at a position in the caller's order, plus the caller's optional
 * name for it. A name only labels the trace and the warnings' text: it never changes how anything
 * resolves, and two levels may share one.
 */
export type PhaseLevel = {
    name?: string,
    library: PhaseLibrary,
}

/** The values of `presetDefaultHandling` and `cueHintDefaultHandling`, default first. */
export type DefaultHandling = 'Always' | 'IfPhaseExists' | 'IfNothingSet' | 'Never';

// The value sets below take the spec's option names (§Options).
export type PhaseAddHandling = 'SourceOnly' | 'SourceOrLoad';
export type PresetOverrideHandling = 'Replace';
export type KeyCaseHandling = 'Exact' | 'IgnoreCase';
export type KeySpaceHandling = 'Exact' | 'Trim';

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

/** What one call hands back. */
export type PresetReduction = {
    timing: AgendaTiming,          // every key and ref resolved away, ready for prPhasesCalculated
    warnings: PresetWarning[],     // returned, never logged and never written into resolverNotes
    trace?: PresetTraceEntry[],    // only when the call asked for it
}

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

const LADDER: readonly Phase[] = ['intro', 'talk', 'qa'];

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

/** PhaseLoad's values, as a record so the type and this list can't drift apart. */
const PHASE_LOADS: Record<PhaseLoad, true> = { 'auto': true, 'auto-paused': true, 'clear': true, 'ignore': true, 'next': true };
const isPhaseLoad = (value: unknown): value is PhaseLoad => typeof value === 'string' && Object.hasOwn(PHASE_LOADS, value);

/**
 * A body's ladder fields as the spec types them: a label that isn't a string, a load outside PhaseLoad,
 * and phaseCues or timerHints that aren't arrays read as absent. The body's other members stand.
 */
const wellFormed = ({ label, load, phaseCues, timerHints, ...rest }: Body): Body => {
    const out: Body = rest;
    if (typeof label === 'string') out.label = label;
    if (isPhaseLoad(load)) out.load = load;
    if (Array.isArray(phaseCues)) out.phaseCues = phaseCues;
    if (Array.isArray(timerHints)) out.timerHints = timerHints;
    return out;
};

/**
 * One answer on a phase's ladder: a body at a step, with the level and key it was found at. A cue or
 * hint source is resolved once, on first ask, so a ref is looked up (and warns) only when a walk needs
 * this rung's answer for that field.
 */
class Rung {
    readonly body: Body;
    private cuesPick: SetPick | null | undefined;
    private hintsPick: SetPick | null | undefined;

    constructor(
        readonly step: number,
        body: Body,
        readonly level: number | undefined,   // undefined for the presentation's own input
        readonly key: string | undefined,
        readonly namedBy: string | undefined, // the field that named the body when it wasn't the obvious one
    ) {
        this.body = wellFormed(body);
    }

    sets(field: RungField, ladder: Ladder): boolean {
        switch (field) {
            case 'label': return this.body.label !== undefined;
            case 'load': return this.body.load !== undefined;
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
            } else if (rung.body.load !== undefined && this.run.addsByLoad) {
                this.addedBy = rung;
                this.addedByField = 'load';
            } else if (rung.body.load !== undefined) {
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
    pickSet(rung: Rung, inline: unknown[] | undefined, reference: unknown, refField: string, family: Shelf): SetPick | undefined {
        if (inline !== undefined) return { value: inline };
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

    /** Holds a ref's warning until the phase is known to be output. */
    defer(warning: PresetWarning): void {
        this.deferred.push(warning);
    }

    /**
     * The reduced phase: the ladder's fields, beside the input phase's timing as it came, or as a bare
     * no-time. A member the spec doesn't name is dropped.
     */
    output(): AgendaPhase {
        const label = this.winner('label');
        const load = this.winner('load');
        const cues = this.winner('cues');
        const hints = this.winner('hints');

        if (this.run.tracing) this.traceOutput(label, load, cues, hints);
        for (const warning of this.deferred) this.run.report(warning);

        const out: Record<string, unknown> = this.inputPhase !== undefined ? named(this.inputPhase, PHASE_MEMBERS) : { source: 'no-time' };
        assign(out, 'label', label?.body.label);
        assign(out, 'load', load?.body.load);
        assign(out, 'phaseCues', cues?.cues(this)?.value);
        assign(out, 'timerHints', hints?.hints(this)?.value);
        return out as AgendaPhase;
    }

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
    private readonly presetDefaults: DefaultHandling;
    private readonly cueHintDefaults: DefaultHandling;
    private namedAllPhases: Found<AllPhasesPreset> | null | undefined;
    private defaultAllPhases: DefaultFound<AllPhasesPreset> | null | undefined;
    private quiet = 0;   // above 0, lookups write no warning and no trace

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

    /**
     * The reduction: intro, talk and qa each reduced, beside `fit` and `resolverNotes` as they came. A phase
     * key or a member the spec doesn't name is dropped.
     */
    reduce(): PresetReduction {
        const calculated: unknown = this.input?.prPhasesCalculated;
        const inputPhases = isRecord(calculated) && isRecord(calculated.phases) ? calculated.phases : undefined;

        const phases: AgendaTiming['phases'] = {};
        for (const phase of LADDER) {
            const own = inputPhases !== undefined && Object.hasOwn(inputPhases, phase) ? inputPhases[phase] : undefined;
            const reduced = this.reducePhase(phase, isRecord(own) ? own as AgendaPhase : undefined);
            if (reduced !== undefined) phases[phase] = reduced;
        }

        const timing = isRecord(calculated) ? named(calculated, TIMING_MEMBERS) : {};
        timing.phases = phases;
        const reduction: PresetReduction = { timing: detach(timing) as AgendaTiming, warnings: this.warnings };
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

        ladder.add(2, ALL_FIELDS, () => this.namedAllPhasesRung(phase));
        ladder.add(3, ALL_FIELDS, () => this.namedPhasePresetRung(ladder));
        ladder.tryAdd(2, 3);
        this.applyDefaultPresets(ladder);

        if (!ladder.exists) return undefined;
        this.applyDefaultSets(ladder);
        return ladder.output();
    }

    /** Step 4, behind presetDefaultHandling: the default presets' rungs, and whether they add the phase. */
    private applyDefaultPresets(ladder: Ladder): void {
        if (this.checkGate(ladder, 4, 'PresetDefaultHandling', this.presetDefaults)) {
            const defaults = this.defaultPresets(ladder);
            ladder.add(4, ALL_FIELDS, defaults.first);
            ladder.add(4, ALL_FIELDS, defaults.second);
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

    /**
     * When tracing, the AddBlocked of an add a gate stopped: the default presets are looked up with warnings
     * and trace held back, since a default its gate stopped never warns.
     */
    private traceBlockedAdd(ladder: Ladder): void {
        this.quiet++;
        const defaults = this.defaultPresets(ladder);
        const rungs = [defaults.first(), defaults.second()];
        this.quiet--;
        for (const rung of rungs) {
            if (rung === undefined) continue;
            const field = rung.body.source === 'no-time' ? 'source' : rung.body.load !== undefined && this.addsByLoad ? 'load' : undefined;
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
     * Step 4's two rungs, each built on first need: the default all-phases preset's body for the phase and
     * one default phase preset, ordered by the level that named them, higher first, and the all-phases body
     * first on one level. A named preset of the same kind skips each, the all-phases preset with its
     * phasePresetRef. The default phase preset is looked for level by level only as far as a walk needs it:
     * above the all-phases body's level to order the first rung, and from that level on for the second.
     */
    private defaultPresets(ladder: Ladder): { first: () => Rung | undefined, second: () => Rung | undefined } {
        const phase = ladder.phase;
        type Head = { all: DefaultFound<AllPhasesPreset> | undefined, allBody: Body | undefined, allRung: Rung | undefined, skipPhase: boolean };
        let head: Head | undefined;
        let searched = 0;   // the levels the default phase preset has been looked for on
        let phasePreset: { namedAt: number, rung: Rung } | undefined;

        // The same-kind skips and the default all-phases preset, settled on the first rung's need.
        const open = (): Head => {
            if (head !== undefined) return head;
            let all: DefaultFound<AllPhasesPreset> | undefined;
            let allBody: Body | undefined;
            const namedAll = ladder.rungAt(2);
            if (namedAll !== undefined) {
                this.traceSkip((keys) => keys.phasePresets?.all, phase, ALL_PHASES_DEFAULT, namedAll, `skipped: the named all-phases preset has a body for ${phase}`);
            } else {
                all = this.defaultAllPhasesPreset();
                allBody = all === undefined ? undefined : bodyFor(all.found.value, phase);
            }
            const namedPhase = ladder.rungAt(3);
            if (namedPhase !== undefined) {
                this.traceSkip((keys) => keys.phasePresets?.[phase], phase, phaseDefault(phase), namedPhase, `skipped: a named ${presetNoun(phase)} applies`);
            }
            const allRung = all !== undefined && allBody !== undefined
                ? new Rung(4, allBody, all.found.level, all.found.key, ALL_PHASES_DEFAULT)
                : undefined;
            return (head = { all, allBody, allRung, skipPhase: namedPhase !== undefined });
        };

        // The default phase preset, looked for on the levels above `below` not yet searched.
        const search = (below: number) => {
            const { all, allBody, skipPhase } = open();
            if (skipPhase) return undefined;
            for (; phasePreset === undefined && searched < Math.min(below, this.levels.length); searched++) {
                phasePreset = this.defaultPhasePresetAt(ladder, searched, all, allBody);
            }
            return phasePreset;
        };

        const first = (): Rung | undefined => {
            const { all, allRung } = open();
            if (all === undefined || allRung === undefined) return search(Number.POSITIVE_INFINITY)?.rung;
            return search(all.namedAt)?.rung ?? allRung;
        };

        const second = (): Rung | undefined => {
            const { all, allRung } = open();
            if (all === undefined || allRung === undefined) return undefined;
            return search(all.namedAt) !== undefined ? allRung : search(Number.POSITIVE_INFINITY)?.rung;
        };

        return { first, second };
    }

    /** The default all-phases preset: the first key a level sets that finds one, looked up once. */
    private defaultAllPhasesPreset(): DefaultFound<AllPhasesPreset> | undefined {
        if (this.defaultAllPhases !== undefined) return this.defaultAllPhases ?? undefined;
        const slot = this.defaultSlot<AllPhasesPreset>(undefined, ALL_PHASES_DEFAULT, 4, (keys) => keys.phasePresets?.all, ALL_PHASES_PRESETS);
        if (this.quiet === 0) this.defaultAllPhases = slot ?? null;
        return slot;
    }

    /**
     * One level's default phase preset: its defaultKeys.phasePresets.<phase>, then, on the level that named
     * the default all-phases preset, that preset's phasePresetRef.
     */
    private defaultPhasePresetAt(
        ladder: Ladder,
        level: number,
        all: DefaultFound<AllPhasesPreset> | undefined,
        allBody: Body | undefined,
    ): { namedAt: number, rung: Rung } | undefined {
        const phase = ladder.phase;
        const field = phaseDefault(phase);
        const keyOf: KeyOf = (keys) => keys.phasePresets?.[phase];
        const shelf = phasePresetShelf(phase);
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
        if (found === undefined) return undefined;
        this.traceHiddenDefaults(phase, field, 4, keyOf, level);
        return { namedAt: level, rung: this.phasePresetRung(ladder, 4, found, namedBy) };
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
        if (isKey(key) && !isBlankKey(key)) {
            this.trace({
                kind: 'DefaultKeySource', phase, field, step, level, key,
                detail: found === undefined ? "finds nothing; the next level's default applies" : `finds ${this.describe(found.level, found.key)}`,
            });
        }
        return found;
    }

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

/** An input phase's members the spec names: its timing and the ladder's fields. */
const PHASE_MEMBERS: readonly string[] = ['source', 'minutes', 'start', 'end', 'label', 'load', 'phaseCues', 'timerHints'];

/** The calculated timing's members the spec names. */
const TIMING_MEMBERS: readonly string[] = ['phases', 'fit', 'resolverNotes'];

/** `source`'s members among `names`, in the order `source` has them; one the spec doesn't name is dropped. */
const named = (source: Record<string, unknown>, names: readonly string[]): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
        if (names.includes(key) && source[key] !== undefined) out[key] = source[key];
    }
    return out;
};

/** Sets `key` as an own member, `__proto__` included, where assigning it would reach the prototype. */
const define = (target: Record<string, unknown>, key: string, value: unknown): void => {
    Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
};

/**
 * A copy of plain data, arrays and plain objects all the way down, so the result shares nothing a caller
 * could change with the input or the libraries. Anything else is kept as it is; a cycle is copied as one.
 * It walks with its own stack, so no depth of nesting overflows the call stack.
 */
const detach = (root: unknown): unknown => {
    const copies = new Map<object, unknown>();
    const unfilled: [source: object, copy: unknown[] | Record<string, unknown>][] = [];

    const copyOf = (value: unknown): unknown => {
        if (typeof value !== 'object' || value === null) return value;
        const done = copies.get(value);
        if (done !== undefined) return done;
        let copy: unknown[] | Record<string, unknown>;
        if (Array.isArray(value)) {
            copy = [];
        } else {
            const prototype: unknown = Object.getPrototypeOf(value);
            if (prototype !== Object.prototype && prototype !== null) return value;
            copy = {};
        }
        copies.set(value, copy);
        unfilled.push([value, copy]);
        return copy;
    };

    const result = copyOf(root);
    for (let next = unfilled.pop(); next !== undefined; next = unfilled.pop()) {
        const [source, copy] = next;
        if (Array.isArray(copy)) {
            for (const item of source as unknown[]) copy.push(copyOf(item));
        } else {
            for (const key of Object.keys(source)) define(copy, key, copyOf((source as Record<string, unknown>)[key]));
        }
    }
    return result;
};

const PRESENTATION_KEYS: Record<Phase, 'prIntroPreset' | 'prTalkPreset' | 'prQaPreset'> = {
    intro: 'prIntroPreset',
    talk: 'prTalkPreset',
    qa: 'prQaPreset',
};

const presetNoun = (phase: Phase) => `${phase} preset`;

const forPhase = (phase: Phase | undefined) => (phase === undefined ? '' : ` for ${phase}`);
