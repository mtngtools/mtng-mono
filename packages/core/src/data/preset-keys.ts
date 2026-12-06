// Key matching for preset reduction (presentation-timing §Keys): an exact match first, then a match
// after trimming or by case, the first in UTF-16 code unit order winning. Case folding and whitespace
// are ASCII only, so TypeScript and C# agree: `toLowerCase()` and `trim()` reach beyond ASCII, so
// neither is used.

/** One level's answer to a key: the entry's own key, its value, and how many entries matched. */
export type KeyMatch<T> = { key: string, value: T, count: number };

const isAsciiSpace = (code: number) => (code >= 0x09 && code <= 0x0d) || code === 0x20;

/** A key that is empty or ASCII whitespace only, which counts as not set. */
export function isBlankKey(key: string): boolean {
    for (let i = 0; i < key.length; i++) {
        if (!isAsciiSpace(key.charCodeAt(i))) return false;
    }
    return true;
}

function trimAscii(key: string): string {
    let start = 0;
    let end = key.length;
    while (start < end && isAsciiSpace(key.charCodeAt(start))) start++;
    while (end > start && isAsciiSpace(key.charCodeAt(end - 1))) end--;
    return key.slice(start, end);
}

// Without the `i` flag, [A-Z] is the 26 ASCII capitals and nothing else.
const foldAscii = (key: string) => key.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x20));

/** A keyed object, never an array: an array where the input has an object reads as absent. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Matching under `KeyCaseHandling` and `KeySpaceHandling`. */
export class PresetKeys {
    constructor(readonly trim: boolean, readonly ignoreCase: boolean) {}

    /** The options' description for a warning's text, such as `IgnoreCase and Trim`. */
    describe(): string {
        if (this.ignoreCase && this.trim) return 'IgnoreCase and Trim';
        return this.ignoreCase ? 'IgnoreCase' : 'Trim';
    }

    /**
     * Matches `key` against one level's entries. An entry whose value is null, undefined or one `accepts`
     * refuses reads as absent, and only an entry's own keys count, never an inherited one such as
     * `constructor`.
     */
    match<T>(entries: unknown, key: string, accepts: (value: unknown) => boolean = () => true): KeyMatch<T> | undefined {
        if (!isRecord(entries)) return undefined;
        const counts = (value: unknown) => value != null && accepts(value);
        if (Object.hasOwn(entries, key) && counts(entries[key])) {
            return { key, value: entries[key] as T, count: 1 };
        }
        if (!this.trim && !this.ignoreCase) return undefined;

        const wanted = this.normalize(key);
        let best: string | undefined;
        let count = 0;
        for (const candidate of Object.keys(entries)) {
            if (!counts(entries[candidate]) || this.normalize(candidate) !== wanted) continue;
            count++;
            if (best === undefined || candidate < best) best = candidate;
        }
        return best === undefined ? undefined : { key: best, value: entries[best] as T, count };
    }

    private normalize(key: string): string {
        const trimmed = this.trim ? trimAscii(key) : key;
        return this.ignoreCase ? foldAscii(trimmed) : trimmed;
    }
}
