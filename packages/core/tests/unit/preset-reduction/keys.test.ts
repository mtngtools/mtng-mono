import { describe, expect, it } from 'vitest';
import type { PresetReducerOptions } from '../../../src/index';
import { WARN, concrete, expectWarnings, input, level, phaseOf, reduce, reduceWith, talkInput, talkPresets } from './helpers';

// Key matching: exact by default, ASCII-only case folding and trimming, exact first on a level, level by
// level, the UTF-16 code unit tiebreak, and blank keys as not set.

const IGNORE_CASE: PresetReducerOptions = { keyCaseHandling: 'IgnoreCase' };
const TRIM: PresetReducerOptions = { keySpaceHandling: 'Trim' };

const labelFor = (key: string, options: PresetReducerOptions | undefined, presets: Record<string, { label: string }>) => {
    const reduction = reduceWith(talkInput({ prTalkPreset: key }), options, false, level(talkPresets(presets)));
    return { label: phaseOf(reduction, 'talk').label, reduction };
};

describe('preset reduction: keys', () => {
    it('case counts by default, and a key that finds nothing is not set', () => {
        const { label, reduction } = labelFor('Short-Talk', undefined, { 'short-talk': { label: 'Short talk' } });

        expect(label).toBeUndefined();
        expectWarnings(reduction, ['KeyNotFound', 'talk', 'Short-Talk']);
    });

    it('whitespace counts by default', () => {
        const { label, reduction } = labelFor(' short-talk', undefined, { 'short-talk': { label: 'Short talk' } });

        expect(label).toBeUndefined();
        expectWarnings(reduction, ['KeyNotFound', 'talk', ' short-talk']);
    });

    it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
        "only a level's own keys match, never one an object inherits: %s",
        (key) => {
            const { label, reduction } = labelFor(key, IGNORE_CASE, { other: { label: 'Other' } });

            expect(label).toBeUndefined();
            expectWarnings(reduction, ['KeyNotFound', 'talk', key]);
        },
    );

    it('an own key spelled like an inherited one matches', () => {
        const presets = JSON.parse('{"__proto__": {"label": "Proto"}, "constructor": {"label": "Constructor"}}');

        expect(labelFor('__proto__', undefined, presets).label).toBe('Proto');
        expect(labelFor('constructor', undefined, presets).label).toBe('Constructor');
    });

    it('IgnoreCase folds ASCII letters, in preset keys and set refs', () => {
        const reduction = reduceWith(
            input({ talk: concrete(30, { cuesRef: 'TALK-STANDARD' }) }, { prTalkPreset: 'SHORT-TALK' }),
            IGNORE_CASE,
            false,
            level({ cueSets: { 'talk-standard': [WARN] }, phasePresets: { talk: { 'short-talk': { label: 'Short talk' } } } }),
        );

        expect(phaseOf(reduction, 'talk').label).toBe('Short talk');
        expect(phaseOf(reduction, 'talk').phaseCues).toStrictEqual([WARN]);
        expectWarnings(reduction);
    });

    it.each([
        ['CAFÉ', 'café'],           // É and é: toLowerCase() folds them, ASCII folding doesn't
        ['Key', 'key'],        // the Kelvin sign lowercases to an ASCII k
        ['İd', 'id'],          // dotted capital I
        ['STRASSE', 'straße'],
    ])('IgnoreCase folds nothing beyond ASCII: %s does not match %s', (key, stored) => {
        const { label, reduction } = labelFor(key, IGNORE_CASE, { [stored]: { label: 'Stored' } });

        expect(label).toBeUndefined();
        expectWarnings(reduction, ['KeyNotFound', 'talk', key]);
    });

    it('an exact match on a level comes first, with no warning', () => {
        const { label, reduction } = labelFor('short-talk', IGNORE_CASE, {
            'Short-talk': { label: 'Capital' },
            'short-talk': { label: 'Exact' },
            'SHORT-TALK': { label: 'Shouting' },
        });

        expect(label).toBe('Exact');
        expectWarnings(reduction);
    });

    it("matching goes level by level, so a higher level's case match beats a lower level's exact one", () => {
        const reduction = reduceWith(
            talkInput({ prTalkPreset: 'short-talk' }),
            IGNORE_CASE,
            false,
            level(talkPresets({ 'Short-Talk': { label: 'Session' } })),
            level(talkPresets({ 'short-talk': { label: 'Meeting' } }), 'meeting-data'),
        );

        expect(phaseOf(reduction, 'talk').label).toBe('Session');
        expectWarnings(reduction);
    });

    it('several case matches on one level take the first in UTF-16 code unit order, not locale order, with a warning', () => {
        // localeCompare would put 'short-Talk' first; by code unit 'S' (U+0053) sorts before 's' (U+0073).
        const { label, reduction } = labelFor('SHORT-TALK', IGNORE_CASE, {
            'short-Talk': { label: 'Lowercase s' },
            'Short-talk': { label: 'Uppercase S' },
        });

        expect(label).toBe('Uppercase S');
        expectWarnings(reduction, ['AmbiguousKeyMatch', 'talk', 'SHORT-TALK']);
    });

    it("Trim trims the key looked up and a level's keys", () => {
        expect(labelFor('  short-talk\t', TRIM, { 'short-talk': { label: 'Stored plain' } }).label).toBe('Stored plain');
        expect(labelFor('short-talk', TRIM, { ' short-talk ': { label: 'Stored padded' } }).label).toBe('Stored padded');
    });

    it.each(['\t', '\n', '\v', '\f', '\r', ' '])('Trim trims each ASCII whitespace character: %j', (space) => {
        const { label, reduction } = labelFor(`${space}short-talk${space}`, TRIM, { 'short-talk': { label: 'Short talk' } });

        expect(label).toBe('Short talk');
        expectWarnings(reduction);
    });

    it.each([' ', '\u0085', '﻿', ' ', '　'])('Trim leaves whitespace beyond ASCII: %j', (space) => {
        const key = `${space}short-talk`;
        const { label, reduction } = labelFor(key, TRIM, { 'short-talk': { label: 'Short talk' } });

        expect(label).toBeUndefined();
        expectWarnings(reduction, ['KeyNotFound', 'talk', key]);
    });

    it('several trimmed matches on one level take the first in UTF-16 code unit order, with a warning', () => {
        const { label, reduction } = labelFor('short-talk', TRIM, {
            'short-talk ': { label: 'Trailing' },
            ' short-talk': { label: 'Leading' },
        });

        expect(label).toBe('Leading');
        expectWarnings(reduction, ['AmbiguousKeyMatch', 'talk', 'short-talk']);
    });

    it('case and trim apply together', () => {
        const { label, reduction } = labelFor(' SHORT-TALK ', { keyCaseHandling: 'IgnoreCase', keySpaceHandling: 'Trim' }, {
            '\tShort-Talk': { label: 'Short talk' },
        });

        expect(label).toBe('Short talk');
        expectWarnings(reduction);
    });

    it.each(['', ' ', '\t\r\n', '\v\f'])('a blank key is not set, and warns nothing: %j', (blank) => {
        const reduction = reduce(
            input({ talk: concrete(30, { cuesRef: blank }) }, { prPhasesPreset: blank, prIntroPreset: blank, prTalkPreset: blank }),
            level({ phasePresets: { talk: { [blank]: { label: 'Blank' } } }, cueSets: { [blank]: [WARN] } }),
        );

        expect(phaseOf(reduction, 'talk')).toStrictEqual({ source: 'concrete', minutes: 30 });
        expectWarnings(reduction);
    });

    it('a blank phasePresetRef is not set, and warns nothing', () => {
        const reduction = reduce(
            talkInput({ prPhasesPreset: 'workshop' }),
            level({ phasePresets: { all: { workshop: { talk: { phasePresetRef: ' ' } } }, talk: { ' ': { label: 'Blank' } } } }),
        );

        expect(phaseOf(reduction, 'talk')).not.toHaveProperty('label');
        expectWarnings(reduction);
    });

    it('whitespace beyond ASCII is not blank', () => {
        const reduction = reduce(talkInput({ prTalkPreset: ' ' }));

        expectWarnings(reduction, ['KeyNotFound', 'talk', ' ']);
    });
});
