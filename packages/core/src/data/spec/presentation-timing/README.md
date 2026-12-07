# Presentation Timing

Per-phase timing **configuration data** for a presentation — durations, an agenda-display contract, an in-phase cue schedule, timer hints, a per-phase `load` directive, and a phase library of reusable cue sets, hint sets and presets — sufficient to drive a per-part countdown timer later. Types live in [`core/src/data/meeting.ts`](../../meeting.ts). Field-naming/type-hierarchy conventions (prefixes, Base/Resolved/Calculated patterns) are covered generically in [the parent spec README](../README.md); this doc only covers what's specific to presentation timing.

**Scope line:** this spec defines **data** — durations, value semantics, cue/hint shapes. Timer **runtime behavior/UX** (rendering, chimes, countdown display, live overrides, the actual squeeze/merge algorithms) is out of scope. So is agenda UI implementation, per-phase performer attribution, and speaker-timer implementation.

See [cue-hint-scenarios.md](cue-hint-scenarios.md) for the concrete scenarios that drove this design and why specific alternatives were rejected — useful context before extending this model.

## Presentation phases

A presentation block (`PresentationBase.prStart`/`prEnd`) subdivides into up to three ordered, optional **phases** (see `GLOSSARY.md#meeting-model`):

| Phase | Key | Meaning |
| :--- | :--- | :--- |
| Introduction | `intro` | Opening remarks, typically by a moderator |
| Talk | `talk` | The formal presentation itself (named to avoid colliding with **Presentation**, the whole block) |
| Questions | `qa` | Audience Q&A (reuses the existing `qaLink` convention on `SessionBase`) |

Order is fixed (`intro → talk → qa`) and structural — the container is a keyed object, not an array, because the domain is a fixed 3-phase set. Any phase may be absent. A downstream system may extend for variable/complex ordering; not modeled here.

**A phase is a part of the session's agenda**, and marks where the session is, whether or not a timer runs. `load` and `timerHints` are guidance for a timer ([mtng-dotnet-mono#1403](https://github.com/mtngtools/mtng-dotnet-mono/issues/1403#issuecomment-7439236555)).

## Raw vs. calculated: the two-field split

`PresentationBase` carries **two** separate optional fields — raw stays raw, calculated is a separate cache, never a union of one field that could be either shape:

```ts
prPhases?: PresentationPhases;               // raw/authored
prPhasesCalculated?: AgendaTiming;           // cached complex-resolver output, maybe reduced; absent until computed
```

`prPhasesCalculated` is an [`AgendaTiming`](#agenda-timing--agendaphase-and-agendatiming): every `PresentationCalculatedTiming` is one, and so is the output of [preset reduction](#preset-reduction).

This follows the **Calculated Types Pattern** ([parent spec README](../README.md) §7) — distinct from the simpler **Resolved Types Pattern** (§3) used for `ResolvedPresentation` elsewhere in `meeting.ts` (slug-falls-back-to-id style default-filling). The phase-timing resolver is a multi-step algorithm, not a default-fill, so it gets its own field and its own `*Calculated*` naming rather than overloading `Resolved*`. The field holds an `AgendaTiming`, the wider type §7 allows: the calculator's `PresentationCalculatedTiming` fits it, and so does a reduced result.

`prPhasesCalculated` is a **derived cache of `prPhases`**: whoever writes `prPhases` is responsible for regenerating it, and a consumer that needs a guarantee of freshness should recompute from `prPhases` rather than trust a possibly-stale cache. A reduced one also depends on the libraries it was reduced against; whoever changes them regenerates it too. When/where that regeneration happens (author-time, ingest, on read) is a pipeline concern, out of this spec's scope.

### `PresentationPhaseBase`, the ref mixin, and `PresentationPhase` (raw)

The three phase tiers (raw / calculated / resolved) share a **concrete-only base** — the four "not-a-duration, not-a-ref" props — plus two small mixins, so a value defined once carries the same meaning through every tier:

```ts
export type PhaseLoad = 'auto' | 'auto-paused' | 'clear' | 'ignore' | 'next';   // see “The load directive” below
export type PresentationPhaseBase = {   // ref-free; a preset body extends it (§The phase library)
  label?: string;                        // overrides the default agenda label (Introduction / Talk / Questions)
  load?: PhaseLoad;                      // timer load directive; absent ⇒ effective 'ignore' (data-only)
  phaseCues?: PresentationPhaseCue[];
  timerHints?: PresentationPhaseTimerHint[];
}
export type HasTimerCueHintRefs = { cuesRef?: string; timerHintsRef?: string };   // the named-ref pair — NOT in the base
export type PhaseCalculatedTiming = { minutes: number; start: UnixTimestampMs; end: UnixTimestampMs; source: /* see below */ string };

export type PresentationPhase = PresentationPhaseBase & HasTimerCueHintRefs & { minutes?: number };   // + the raw dual-encoding
export type PresentationPhases = { intro?: PresentationPhase; talk?: PresentationPhase; qa?: PresentationPhase };
```

**Why the base is ref-free.** `cuesRef`/`timerHintsRef` live in a *separate* `HasTimerCueHintRefs` mixin, never in the base, so the refs stay apart from the values they resolve to: `PresentationCalculatedPhase` forwards both *unresolved*, and [preset reduction](#preset-reduction) resolves the refs away, leaving only the base's props. A preset body takes both, so it may carry refs. A phase's cue source and hint source are each an inline array **or** a `*Ref`; if both are set on one step, the inline array wins, with no note. How the two are selected is [preset reduction](#preset-reduction)'s ladder.

### `minutes` value semantics

A single raw number, dual-encoded (DB-friendly wire format ⇄ a TS discriminated union restored by the resolver). The union is **`PhaseMinutes`**, with `decodePhaseMinutes`/`encodePhaseMinutes` in [`meeting.ts`](../../meeting.ts); the sentinels live only for the width of a decode call and never reach logic in either language (ADR-0005; C# mirror per mtng-dotnet-mono ADR-0012):

| Raw value | Meaning |
| :--- | :--- |
| `0` / omit / absent key | Phase doesn't exist (not shown) |
| `> 0` | Concrete minutes (fractions allowed, e.g. `0.5`) |
| `−1` | `fill` — elastic, absorbs remaining block time |
| `−2` | `no-time` — shown, but off the committed clock (contributes 0, no countdown) |

**Unrecognized negatives decode to *absent*.** Any negative other than `−1`/`−2` (a future sentinel, a bad export) degrades to `absent` rather than throwing — the decode is total, matching the resolver. Both language implementations must agree here; the round-trip is corpus-covered.

**At most one `fill` per presentation.** `≥ 2 fill` is invalid but non-fatal: the resolver normalizes by phase priority `talk > qa > intro` (the winner keeps `fill`, others become `no-time`) and records a `resolverNotes` diagnostic. The resolver is **total** — malformed input degrades gracefully, it never throws. See [calculation-scenarios.md](calculation-scenarios.md) for the full 64-scenario catalog (every `{absent, concrete, fill, no-time}` combination across the three phases) this reconciliation model was validated against.

**Recommended authoring modes** (documentation guidance, not enforced by the type system):
- **Auto-scheduled** — block length derived from phase durations. Recommend no `fill`, ≥1 concrete phase (typically `talk`).
- **Fixed-block** — pre-set slot. Recommend exactly one `fill` (typically `talk` or `qa`), any concretes.
- A concrete `intro` is atypical (`intro` is usually `no-time`) — only worth setting when displaying an explicit intro time matters.

### Reconciliation & the resolver

**The block is authoritative** — `prStart`/`prEnd` is the slot; phase `minutes` are a planned breakdown within it, never the other way around.

```ts
export type PhaseCalculatedTiming = {   // the computed duration fields, factored out so Calculated & Resolved share them
  minutes: number;     // resolved concrete duration; 0 for no-time or a starved fill
  start: UnixTimestampMs;
  end: UnixTimestampMs; // start === end for a zero-length phase
  source: 'concrete' | 'fill' | 'no-time' | 'normalized-fill' | 'normalized-no-time'; // `normalized-*` = result of the ≥2-fill priority fallback above
}
// = base + refs + computed timing. Durations are resolved here, but cue/hint SOURCES ride along UNRESOLVED —
// the phase's own inline arrays (via the base) and its `*Ref`s (via the mixin) are carried forward verbatim for
// the Resolved tier to select + deref. Presets never change a duration (they carry no `minutes`).
export type PresentationCalculatedPhase = PresentationPhaseBase & HasTimerCueHintRefs & PhaseCalculatedTiming;
export type PresentationCalculatedPhases = { intro?: PresentationCalculatedPhase; talk?: PresentationCalculatedPhase; qa?: PresentationCalculatedPhase };
export type PhaseFit = { fit: 'exact' } | { fit: 'slack'; slackMin: number } | { fit: 'overflow'; overMin: number };
export type PresentationCalculatedTiming = {
  phases: PresentationCalculatedPhases;
  fit: PhaseFit;
  resolverNotes: string[]; // resolver data-quality diagnostics (e.g. "≥2 fill normalized") — NOT the cue schedule
}
```

Resolver pipeline, `resolve(block, rawPhases) → PresentationCalculatedTiming`:
1. Decode each raw number → typed phase.
2. Normalize `≥2 fill` (priority fallback above).
3. `B = prEnd − prStart`; if `B ≤ 0`, treat as `0` and warn.
4. Durations: concrete → itself · `no-time` → 0 · `fill = max(0, B − Σconcrete)`.
5. Place cumulative from `prStart` in `intro → talk → qa` order; per-phase `start`/`end`; `no-time`/zero-length → `start === end`.
6. Fit: `exact` / `slack` (`B − total`, trailing idle) / `overflow` (`total − B`). Slack and overflow are computed and warned at input — never clamped or thrown. What a timer does with them is out of scope here.

### Agenda timing — `AgendaPhase` and `AgendaTiming`

The calculator's output stays strict: consumers of calculation depend on `fit` and `resolverNotes`. **`AgendaTiming`** is the slimmer shape room data needs, and the one [preset reduction](#preset-reduction) takes and gives back ([mtng-dotnet-mono#1405](https://github.com/mtngtools/mtng-dotnet-mono/issues/1405#issuecomment-7438842704)):

```ts
export type AgendaPhase = PresentationPhaseBase & HasTimerCueHintRefs & {
  source: PhaseCalculatedTiming['source'];   // required: it is what says a phase exists with no time
  minutes?: number;      // required, except on 'no-time' and 'normalized-no-time', where absent reads as 0
  start?: UnixTimestampMs;
  end?: UnixTimestampMs; // end carries start
}
export type AgendaTiming = {
  phases: { intro?: AgendaPhase; talk?: AgendaPhase; qa?: AgendaPhase };
  fit?: PhaseFit;
  resolverNotes?: string[];
}
```

Every `PresentationCalculatedTiming` is an `AgendaTiming`.

## The `load` directive

`load?: PhaseLoad` (on every phase, via the base) is authored intent for **what a timer should do when this phase becomes current**. It is **data only** here — the five values are named below, but their runtime *precedence* and per-value *behavior* are owned downstream by the Timer manager (mtng-dotnet-mono `Compose/MtngTools.Compose.TimerManager`), exactly as cue-firing and floor/cap resolution are.

| `load` | intent |
| :-- | :-- |
| `auto` | set-and-run this phase |
| `auto-paused` | set-and-**hold** this phase (loaded, but `running:false`) — so a driver that reports *which* phase we're on, but not whether to start the clock, can load what to show; a separate command starts it. A `remaining`-basis phase **runs anyway** (it can't be staged). |
| `clear` | clear the timer |
| `ignore` *(effective default when absent)* | do nothing |
| `next` | set-and-hold the *next* phase as a preview |

Absent ⇒ effective `ignore`. The full runtime precedence — `explicit > preset > host phaseLoading > ignore`, plus the `timerAutomation` master kill-switch — lives downstream and is deliberately **out of this data-only spec**; only the value set and the `ignore` default are fixed here. (`load` still takes part in [preset reduction](#preset-reduction)'s ladder, at its explicit and preset steps.)

## Agenda-display requirements

The data model exposes **both** concrete duration (`prPhases`) and resolved time-range (`prPhasesCalculated`) — which one(s) an agenda renders (duration-only, range-only, or both) is a **UI configuration concern**, not decided here.

- **Absent-phase rendering** (omit the row vs. show "none") is likewise UI-only — the data already answers "does this phase exist?": in `prPhases`, by the `minutes` encoding above; in `prPhasesCalculated`, by its `phases` keys, where a reduction may have added a no-time phase. No separate signal is needed.
- **No synthesized child entity needed.** Every phase-list-rendering need — label, duration/range, existence, order — comes from the parent presentation's own fields (`prPhases`, `prPhasesCalculated`) plus the [phase library](#the-phase-library) levels, which can supply a phase's existence, label, cues and hints until `prPhasesCalculated` is reduced. An agenda never needs to fabricate a `PresentationBase`-shaped child per phase.

## Minutes or percent — the shared `TimingQuantity` encoding

Both cue thresholds and timer-hint values may be authored in **absolute minutes** or as a **percentage**, so a cue or hint set (below) can travel across presentations of different lengths. The unit is an explicit `'minutes' | 'percent'` discriminator — never inferred from sign or magnitude — and is **optional, defaulting to `'minutes'`** when absent (matching the sibling `whenUnits`/`atUnits`, so `'minutes'` never has to be written). It stays portable to C#/.NET (ADR-0005), with no new magic-number sentinels.

```ts
export type TimingUnit = 'minutes' | 'percent';
export type TimingQuantity = { unit?: TimingUnit; value: number }; // unit absent ⇒ 'minutes'; value may be negative where signed
```

**The percentage denominator is fixed by the field's role — never author-selected**, so there is no "percent of what" selector. Each field below states its own denominator; note in particular that a cue's basis (the phase *starting timer value*) deliberately differs from a floor/cap's (the phase *initial calculated minutes*).

**Unresolvable percentage → ignored.** Wherever a percentage's denominator resolves to 0 (a zero-calculated phase; a non-positive block), that percentage is dropped and a `resolverNotes` diagnostic recorded — an absolute value in the same position still applies. This one rule covers every percentage field; the per-field sections restate its local effect.

## Cue schedule

A **cue** is a signal fired at a threshold within a phase (e.g. a talk warns at 3 min remaining, then 0.5 min).

```ts
export type PresentationPhaseCue = {
  label: string;             // 'warn' | 'warn2' | 'over' | 'over2' or any custom string — consumer-facing
                              //   only; plays no role in the timing calculation itself
  anchor?: 'start' | 'end';  // defaults 'end'
  at: number;                // signed threshold MAGNITUDE. anchor 'end': positive = before end, negative = after end.
                              //   anchor 'start': positive = after start, negative = before start.
  atUnits?: 'minutes' | 'percent'; // absent ⇒ 'minutes'; 'percent' reinterprets |at| (see below)
}
// on PresentationPhase:
phaseCues?: PresentationPhaseCue[];
```

An array, not fixed named fields or a map — the domain is variable-count per phase (qa might have one warn and no second; talk might have several), and a "custom" cue is just another array entry with an arbitrary `label`, not a structurally separate escape hatch. `label` never affects the calculation, only how a consumer reacts to it (sound, color, etc.) — sign of `at` combined with `anchor` alone determines the firing point. Every tier spells the array `phaseCues` and the cue's name `label`, as the wire does ([mtng-dotnet-mono#1405](https://github.com/mtngtools/mtng-dotnet-mono/issues/1405#issuecomment-7398614634)).

This does **not** reuse `minutes`' negative-as-auto-mode-sentinel convention — sign here means direction relative to `anchor`, not concrete-vs-auto-computed. No auto-mode need was found for cue thresholds.

**Percentage thresholds (`atUnits: 'percent'`).** `percent` reinterprets **only the magnitude** of `at` as a percentage of the phase's **starting timer value** — the minutes placed on the phase's timer *when the phase starts*, after any `remaining` basis-switch and any up-front `floor`/`cap` shaping. That value is **fixed at timer start** (a manual operator restart re-anchors it); live overage flex during the phase does not move it. `anchor` and sign stay load-bearing: `end` + `20%` (fires at 80% elapsed) ≠ `start` + `20%` (fires at 20% elapsed); a negative percent points to overtime (`end`) or pre-start (`start`). There is **no `[0,100]` clamp** — a percent may resolve outside the phase, exactly as a large absolute `at` can. *Example:* a `10%` end-anchored cue fires 2 min before end on a 20-min timer, 1.5 min before end on a 15-min timer.

This basis — the **phase starting timer value** — is deliberately **not** the `floor`/`cap` basis (*initial calculated minutes*, §[Timer hints](#timer-hints)). A cue is a signal *inside the real timeline*, so it measures against what the timer actually starts from; `floor`/`cap` *produce* the duration and so keep the stable, pre-hint basis.

**Zero starting value.** A percentage cue is **dropped** (never fires) + `resolverNotes`, **only** when the phase's starting timer value is 0 (a `no-time`/starved-`fill` phase with no `remaining` giving it a positive basis). Absolute cues are always retained. With a `remaining` hint the starting value is positive, so percentage cues resolve normally against it.

**Cues fire on a live predicate, not a precomputed instant.** A cue fires when the timer's live elapsed/remaining crosses the point its `at`/`atUnits`/`anchor` define against the *fixed* starting value — a condition evaluated continuously over timer state, **not** an absolute time computed once at start. So pausing the timer pauses cue evaluation automatically; an implementation MUST evaluate from live state and MUST NOT precompute fire instants. (The *denominator* is frozen at start; the *firing* is live — the two are different.) Pause/resume display is runtime UX — out of scope.

## Timer hints

Configuration for how a phase's *actual* duration should behave under overrun — a completely different, dynamically-computed quantity than the phase's planned `minutes`. **This decoupling is deliberate**: a `fill`-resolved 10-minute plan can run for any actual duration once timer hints apply; nothing connects the two except the runtime evaluating these hints.

**Timer hints are one-shot.** They are evaluated **once, at phase load**, to set the phase's *starting* timer value; they are **not** re-evaluated thereafter — a fixed clock runs from there. This is the counterpart to the cue rule and its deliberate mirror image: a **cue *fires* on a live predicate** (continuously), whereas a **hint *resolves* once** (at load). The runtime mechanics of that one-shot evaluation are the timer's, downstream.

```ts
export type PhaseTimerHintBase = {
  // Gating — an entry qualifies only when ALL present conditions hold (logical AND).
  whenUnits?: 'minutes' | 'percent'; // ONE unit for all when* below; absent ⇒ 'minutes'. 'percent' = of the BLOCK.
  whenOverBy?: number;      // cumulative pr overage (vs. scheduled prEnd) required to activate
  whenPrEarlyBy?: number;   // pr block started at least this much early
  whenPrLateBy?: number;    // pr block started at least this much late
}

export type PresentationPhaseTimerHint =
  | (PhaseTimerHintBase & { kind: 'remaining' })                 // switch basis: ignore this phase's planned
                                                                  //   `minutes`, use block-remaining instead
  | (PhaseTimerHintBase & { kind: 'floor' } & TimingQuantity)    // minimum duration — { unit, value }
  | (PhaseTimerHintBase & { kind: 'cap' } & TimingQuantity)      // maximum duration — { unit, value }
  | (PhaseTimerHintBase & { kind: 'protectQA' })                 // TALK-ONLY (ignored on intro/qa): a valueless flag
                                                                  //   cap-producer — caps talk at its own calculated
                                                                  //   minutes so it can't borrow qa's time
  | (PhaseTimerHintBase & { kind: string; [key: string]: unknown }); // custom/extensible
// on PresentationPhase:
timerHints?: PresentationPhaseTimerHint[];
```

**Percentage values & thresholds.** `floor`/`cap` carry a minutes-or-percent amount via `TimingQuantity` (`{ unit, value }`); a `percent` floor/cap is of the phase's **initial calculated minutes** (`PresentationCalculatedPhase.minutes`) — the stable, pre-hint duration, **not** the live `remaining` basis and **not** a cue's *starting timer value*. The three `when*` thresholds share one per-entry `whenUnits`; a `percent` there is of the **presentation block** (`prEnd − prStart`). (Units can't be mixed across the three `when*` — never a real need, since all three are block-relative.)

**Zero-calculated phase.** When a phase's initial calculated minutes is 0 (a `no-time` phase, or a `fill` starved to 0), a percentage has no denominator: a **percentage** `floor`/`cap` is ignored (floor → 0, cap → ∞) + `resolverNotes`, while an **absolute** `floor`/`cap` still applies and a `remaining` entry still switches the basis. Invariant: **no timer hint lifts a 0-calculated phase off 0 via floor/cap** — only `remaining` can give it a live basis. (The same "unresolvable % → ignored" rule covers the pre-existing `block ≤ 0` case for `when*` gating.)

**Terms.** *block-remaining* = the time left before `prEnd` at the moment the timer evaluates the phase. *basis* = the phase's target duration. Both *block-remaining* and the gating inputs (cumulative overage vs. `prEnd`; actual vs. scheduled `prStart`) are **live signals a timer computes at runtime** — not fields this model stores anywhere. This spec fixes how the array is *read* into a single number; *when* that read happens each tick, and how the timer then spends the result (rendering, overrun display), is the timer's concern.

**Composition — reading the array into one effective allocation.** For a phase, the array resolves to a single **effective allocation** (its time budget):

```
basis        = own calculated minutes,  OR block-remaining (if any qualifying 'remaining' entry is present)
activeFloor  = the last qualifying `floor` entry in array order, else 0
activeCap    = the last qualifying cap-producer in array order, else ∞
                 (a cap-producer is a `cap` entry → its resolved minutes,
                  or a `protectQA` entry [talk only] → talk's own calculated minutes)

effective allocation = clamp(basis, activeFloor, activeCap)
  // a `floor`/`cap` value is first resolved to minutes: absolute as-is, or a percentage of the
  // phase's initial calculated minutes (a 0-calc phase drops the percentage — see below). This
  // resolution is the timer's, at runtime; the resolved tiers keep the values symbolic.
```

Rules that make this deterministic:
- **Qualifying = all `when*` conditions on the entry are currently met** (AND). An entry with no `when*` is always qualifying (the base case).
- **Last qualifying entry in array order wins, per bound.** The author controls precedence by ordering — put the intended winner last. (For a pure threshold chain this reads as ascending threshold; for mixed axes, e.g. an overage floor vs. a "not their fault" late-start floor, ordering is how you say which takes precedence.)
- **`floor` and `cap` are independent bounds** — a `floor` entry and a `cap`/`protectQA` entry never compete with each other, only with same-bound entries.
- **floor wins on conflict:** if `activeFloor > activeCap`, the floor applies (a minimum is a promise; the phase overflows rather than violate it).
- **`protectQA` on intro/qa is ignored** (its meaning — "don't borrow qa's time" — is only defined for talk).

**Authoring convention (not a resolver rule):** `qa` almost always runs on leftover time, so an authoring tool should seed its `timerHints` with `{ kind: 'remaining' }` as the first entry — the organizer needn't set it. This is a *recommended default the authoring layer pre-fills*, deliberately **not** a resolver special-case: the resolver treats every phase identically (basis = calculated minutes unless a `remaining` entry is present), so the basis stays visible in the data rather than becoming "qa is special" tribal knowledge. That's why the example below leads with `remaining`.

**Inline example — a `qa` phase:**
```ts
timerHints: [
  { kind: 'remaining' },                                             // basis = block-remaining, not the planned minutes
  { kind: 'floor', unit: 'minutes', value: 3 },                      // base floor
  { kind: 'floor', unit: 'minutes', value: 1, whenOverBy: 10 },      // squeeze to 1 once 10+ min over…
  { kind: 'floor', unit: 'minutes', value: 3, whenOverBy: 10, whenPrLateBy: 10 }, // …unless also 10+ late — keep 3
]
```
At 12 min over and on time: qualifying floors are the base (3) and `whenOverBy:10` (1); last wins → floor 1. At 12 over **and** 10 late: the third entry also qualifies (both conditions met) and is last → floor 3. `qa`'s allocation is then `clamp(block-remaining, floor, ∞)`.

See [cue-hint-scenarios.md](cue-hint-scenarios.md) for the `talk` example (`protectQA`) and the reasoning behind rejected alternatives (a `'protected'` kind; the earlier `protectNextFloor`, which only reserved qa's *floor*; a manually-set `cap` on talk).

## The phase library

Authoring a full inline cue or hint array on every phase of every presentation is too heavy for existing presentation-management software. A **phase library** defines reusable cue sets, hint sets and presets once, and a presentation picks one by a single string key: a text field or a dropdown at data entry. Combined with percentages, one set covers presentations of any length.

Decided on mtng-dotnet-mono map [#1402](https://github.com/mtngtools/mtng-dotnet-mono/issues/1402): [#1403](https://github.com/mtngtools/mtng-dotnet-mono/issues/1403#issuecomment-7439236555), [#1404](https://github.com/mtngtools/mtng-dotnet-mono/issues/1404#issuecomment-7421817383), [#1405](https://github.com/mtngtools/mtng-dotnet-mono/issues/1405#issuecomment-7438842704), [#1409](https://github.com/mtngtools/mtng-dotnet-mono/issues/1409#issuecomment-7440963104).

```ts
export type PhasePreset = PresentationPhaseBase & HasTimerCueHintRefs & { source?: 'no-time' };
export type AllPhasesPresetPhase = PhasePreset & { phasePresetRef?: string };  // names a phase preset of this phase
export type AllPhasesPreset = { intro?: AllPhasesPresetPhase; talk?: AllPhasesPresetPhase; qa?: AllPhasesPresetPhase };

export type PhaseLibrary = {
  phasePresets?: {
    all?: Record<string, AllPhasesPreset>;
    intro?: Record<string, PhasePreset>;  talk?: Record<string, PhasePreset>;  qa?: Record<string, PhasePreset>;
  };
  cueSets?: Record<string, PresentationPhaseCue[]>;
  hintSets?: Record<string, PresentationPhaseTimerHint[]>;
  defaultKeys?: {
    phasePresets?: { all?: string; intro?: string; talk?: string; qa?: string };
    cueSets?: { intro?: string; talk?: string; qa?: string };
    hintSets?: { intro?: string; talk?: string; qa?: string };
  };
}

// one library each on MeetingBase, SessionBase and RoomBase:
mtPhaseLibrary?: PhaseLibrary;   ssPhaseLibrary?: PhaseLibrary;   rmPhaseLibrary?: PhaseLibrary;

// on PresentationBase — each names a preset:
prPhasesPreset?: string;   prIntroPreset?: string;   prTalkPreset?: string;   prQaPreset?: string;

// on a phase or a preset body — each names a set:
cuesRef?: string;   timerHintsRef?: string;
```

- **Four preset kinds.** An all-phases preset bundles the three phases, for systems that can set one field. A phase preset covers one phase. Keys are scoped per kind: `prTalkPreset`, and the talk preset an all-phases preset names, are looked up only in `phasePresets.talk`. Cue sets are one flat namespace, and hint sets another.
- **A preset body carries no `minutes`.** A preset never changes how long a phase is: durations stay schedule-driven. It may carry refs into cue and hint sets, and `source: 'no-time'`, which [adds a phase](#adding-a-phase).
- **No chains.** The one link from a preset to another is an all-phases preset naming a phase preset for a phase, with `phasePresetRef`. If a shape lets someone write a chain, the extra name is ignored, with a warning.
- **Default keys.** Any library may name a default preset of each kind, and a default cue set and hint set per phase. A default applies where nothing more specific is set ([gates](#defaults)). Use them sparingly.
- **To say "not set", leave a key out.** A blank key (empty, or ASCII whitespace only) counts as not set, with no warning. To turn a lower level's default off, point the default key at an empty preset (`{}`) or set (`[]`).

A library has the same shape wherever it lives. `ssPhaseLibrary` does the job session-wide defaults did. A host may keep libraries anywhere else as well, in this shape.

## Preset reduction

**Preset reduction resolves a presentation's preset keys and refs against libraries,** giving phases with no named references: no preset keys, no `cuesRef`, no `timerHintsRef`. It runs wherever it makes sense, and it is one way to resolve presets, not the only one: presets and refs stay valid wherever they are stored or sent, and a consumer that resolves them later still can.

- **In:** a `PresetReductionInput` — `prId` (optional: reduction never reads it, and nothing it returns carries it), `prPhasesCalculated` (an `AgendaTiming`, optional: left out, reduction starts from no phases), `prPhasesPreset`, `prIntroPreset`, `prTalkPreset`, `prQaPreset`. Then 0 to N libraries, highest first, each with an optional name, and the [options](#options).
- **Out:** an `AgendaTiming` with every key and ref resolved away, ready for `prPhasesCalculated`; warnings; and, when asked for, a trace.
- **It reads only calculated minutes.** Calculation happens before reduction; reduction never calculates.
- **Every input phase is output.** `minutes`, `source`, `start`, `end`, `fit` and `resolverNotes` pass through as they came.
- **It never writes into `resolverNotes`.** Its warnings go back to the caller, which may append them.
- **It is total.** A key that finds nothing degrades with a warning; nothing throws.

Two implementations, one in each language, are held to the shared test set `fixtures/preset-reduction/` in mtng-wire-schemas (mtng-dotnet-mono ADR-0012). The TypeScript function's name is the TypeScript build's.

### The ladder

For each phase, each of `label`, `load`, cues and hints takes the first step that sets it:

| # | Step |
|---|---|
| 1 | The input phase's own fields (`prPhasesCalculated.phases.<phase>`) |
| 2 | The named all-phases preset's (`prPhasesPreset`) own fields for this phase |
| 3 | One phase preset: the presentation's key for this phase (`prIntroPreset`, `prTalkPreset`, `prQaPreset`), otherwise the one the all-phases preset names. Phase presets never stack |
| 4 | Default presets, level first: the default all-phases preset's fields, then one default phase preset (`defaultKeys.phasePresets.<phase>`, otherwise the one the default all-phases preset names). Gated by `PresetDefaultHandling` |
| 5 | The phase's default cue and hint keys (`defaultKeys.cueSets.<phase>`, `defaultKeys.hintSets.<phase>`), filling only cues and hints still unset. Gated by `CueHintDefaultHandling` |
| 6 | Nothing: no cues or hints, the built-in phase name, and `load` left unset |

- **Fields merge across steps.** Within a field, the winning value is used whole: arrays never concatenate, and `[]` counts as set.
- **Inline beats ref** on the same step, with no note.
- **A key or ref that finds nothing counts as not set.** The next step answers.
- **The same-kind skip.** A default preset is skipped wherever a named preset of the same kind applies: the default phase preset where a named phase preset applies, and the default all-phases preset, whole and with its `phasePresetRef`, for any phase where the named all-phases preset has a body (`{}` counts). Presets of different kinds still combine, and default cue and hint keys are unaffected.
- **A load no step sets stays unset**, so a downstream rung (a room's `phaseLoading`) still applies. A preset's load, named or default, beats that rung.

### Adding a phase

- `source` comes only from the preset steps, 2 to 4. Step 1's `source` is the calculation's.
- `source: 'no-time'` adds a phase the input lacks. On a phase the input has, it is ignored without a warning.
- Under `PhaseAddHandling` `SourceOnly` (the default), only `source` adds a phase. Under `SourceOrLoad`, any load from a preset step adds one too, `ignore` and `clear` included.
- An added phase is `{ source: 'no-time' }` plus the fields the ladder gives it, with no `minutes`, `start` or `end`.
- Nothing removes a phase.

### Defaults

**A phase exists** when it is in the input or a step above added it. Step 4 looks at steps 1 to 3, and step 5 at steps 1 to 4. `PresetDefaultHandling` and `CueHintDefaultHandling` take one of:

| Value | On a phase that exists | Can a default add a phase? |
|---|---|---|
| **`Always`** (the default for both) | Fills every unset field | Yes: a default preset's `source`, or its load under `SourceOrLoad` |
| `IfPhaseExists` | Fills every unset field | No |
| `IfNothingSet` | Fills only when the steps above set none of `label`, `load`, cues and hints | No |
| `Never` | Fills nothing | No |

Each value is stricter than the one above it, and the check is per phase. "Set" never counts `minutes`, `source`, `start` or `end`. Cue and hint defaults never add a phase, so on `CueHintDefaultHandling`, `Always` and `IfPhaseExists` give the same output.

### Levels

- **The caller orders the libraries,** highest first. Session above meeting is one order among many.
- **A key or ref resolves across every level,** highest first.
- **A higher level's preset replaces a lower level's preset with the same key, whole** (`PresetOverrideHandling` `Replace`). Cue and hint sets always replace.
- **Each default key comes from the highest level that sets it,** and the key it names resolves across every level. A default key that finds nothing gives way to the next level's default for that key.
- **Step 4 goes level first:** the default all-phases preset's fields and the default phase preset are ordered by the level that named them, higher first, and the higher level's choice of phase preset wins. A higher level whose choice finds nothing has made none, so the lower level's choice applies.
- **Steps never change order.** A higher level's default cue or hint key doesn't beat the cues or hints of a lower level's default preset.

### Keys

- `KeyCaseHandling` (`Exact` or `IgnoreCase`) and `KeySpaceHandling` (`Exact` or `Trim`), both `Exact` by default, apply to preset keys, set refs and default keys alike.
- Both are ASCII only: `IgnoreCase` folds A–Z, and whitespace is U+0009–U+000D and U+0020. `Trim` applies to a level's keys as well as to the key looked up.
- The lookup goes level by level, highest first. At each level an exact match comes first, then a match by case or after trimming. Several such matches on one level: the first in ordinal (UTF-16 code unit) order wins, with a warning.

### Warnings

A warning has a kind, the phase the key is written for (absent for `prPhasesPreset` and `defaultKeys.phasePresets.all`), the key, and a text that may quote keys but never a field's value.

| Kind | When |
|---|---|
| `KeyNotFound` | One of the four `pr*` keys, or a default key, finds nothing |
| `RefNotFound` | A `…Ref` in a body finds nothing, `phasePresetRef` included |
| `AmbiguousKeyMatch` | Several matches on one level under `IgnoreCase` or `Trim` |
| `ChainIgnored` | A preset names another outside the one allowed link |

A key or ref warns only when the ladder needs its answer, once per (kind, phase, key). These never warn: a ref beside an inline array, a ref below the step that won, a default stopped by its gate or by the same-kind skip, a ref in a preset for a phase never output.

### The trace

Written only when a call asks for it, and handed back as data. It records, for each phase and field, the step, level and key it came from; each default key's level; keys a higher level hid; blank keys skipped; each gate's evidence and result; whether each phase came from the input or was added, and by what; a `source` ignored; and an add blocked. A level is named by position (1 = highest) plus its optional name, and the presentation's own input is named `presentation-data`. **It never quotes a field's value.**

### Options

| Option | Values, default first |
|---|---|
| `PresetDefaultHandling` | `Always`, `IfPhaseExists`, `IfNothingSet`, `Never` |
| `CueHintDefaultHandling` | The same |
| `PhaseAddHandling` | `SourceOnly`, `SourceOrLoad` |
| `PresetOverrideHandling` | `Replace` |
| `KeyCaseHandling` | `Exact`, `IgnoreCase` |
| `KeySpaceHandling` | `Exact`, `Trim` |

### Worked cases, under the defaults

The session level sets `defaultKeys.phasePresets.intro = "intro-next"` (`{ source: 'no-time', load: 'next' }`) and `defaultKeys.cueSets.talk = "talk-standard"`.

| Presentation | Input | Output |
|---|---|---|
| A | Talk only, 30 minutes | Intro added by step 4 (`no-time`, `next`). Talk keeps 30 minutes and gets `talk-standard`'s cues from step 5 |
| B | Intro `{ source: 'no-time', label: 'Welcome' }`, talk, and `prQaPreset: "qa-remaining"` (`{ source: 'no-time', load: 'auto', timerHintsRef: 'remaining' }`) | Intro: "Welcome" from step 1, `load: next` from step 4. Talk as in A. QA added by step 3, with `load: auto` and the `remaining` set's array inline |

## The Resolved tier

The **simple-fallback tier** — distinct from the complex duration resolver above: [preset reduction](#preset-reduction)'s output. It is an `AgendaTiming` with every key and ref resolved away, each phase's `label`/`load`/`phaseCues`/`timerHints` holding the ladder's effective values beside the calculated timing that passed through. **There is no separate shape for it.** A phase a reduction added has no `minutes`, `start` or `end`, and `fit` may be absent, so a stricter type couldn't hold the result; the shared test set proves no refs remain.

This tier **selects and derefs** sources; it does not evaluate percentages or compute the effective allocation. The chosen `phaseCues`/`timerHints` are carried verbatim, with any `TimingQuantity`/`atUnits` still symbolic for the timer to resolve at runtime. `fit` and `resolverNotes` pass straight through; the ladder's warnings go back to the caller, never into `resolverNotes`.

### Calculated vs Resolved — why two tiers

The split is deliberate. **Duration calc** depends only on the presentation's own data (`prPhases` + the block), so it is upstream-computable and cached in `prPhasesCalculated`. **Cue/hint ref *and* preset deref**, by contrast, needs the **phase libraries**, which may live anywhere, session-room configuration included, so it runs wherever they are at hand ([preset reduction](#preset-reduction)). Collapsing the two tiers would force every library to travel with presentation data and defeat the single-string affordance (`cuesRef`/`timerHintsRef`/the preset keys) the model is built around. Hence `Calculated` = durations (plus the phase's own cue/hint sources carried forward, unresolved); `Resolved` = ladder + deref. **Presets and refs never touch durations.**

## What this spec doesn't cover

- **Timer runtime behavior/UX** — how cues render (chimes, colors, sounds), the countdown display, live overrun-handling, runtime per-phase overrides, and the actual squeeze/merge algorithms that interpret `timerHints` and the Resolved tier during a live session.
- **`load` runtime resolution** — the full precedence (`explicit > preset > host `phaseLoading` > ignore`), the `timerAutomation` kill-switch, the per-value behavior (including `auto-paused`'s hold and its `remaining`-basis exception), and the room-level `phaseLoading` config all live **downstream** (mtng-dotnet-mono `Compose/MtngTools.Compose.TimerManager`). This spec fixes only the value set and the `ignore` default.
- **Per-phase performer attribution** — phases carry timing/label/cue/hint data only; `ssModerators`/`prModerators` already exist at the session/presentation level.
- **Agenda UI implementation** and **speaker-timer implementation**.
