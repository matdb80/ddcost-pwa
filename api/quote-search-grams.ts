/** Use UTF-16 code units, exactly as String.includes does. ASCII hex keys
 * avoid SQL collation, LIKE wildcards, punctuation and Unicode tokenization. */
export const SEARCH_INDEX_VERSION = 1;
export const normalizeQuoteSearch = (value: unknown) =>
  String(value ?? "").trim().toLocaleLowerCase("it-IT").replace(/^ral\s*[-:]?\s*(\d{4})$/, "ral $1");
function gram(value: string, start: number, size: number): string {
  let key = "";
  for (let i = start; i < start + size; i++) key += value.charCodeAt(i).toString(16).padStart(4, "0");
  return key;
}
export function fieldGrams(fields: Iterable<string>, max = 30000): Set<string> {
  const keys = new Set<string>();
  for (const field of fields) {
    for (let i = 0; i + 3 <= field.length; i++) {
      keys.add(gram(field, i, 3));
      if (keys.size > max) throw new Error("Quote search projection exceeds gram budget");
    }
  }
  return keys;
}
/** Any subset of the needle's grams is a necessary, never sufficient,
 * condition. Bound SQL size for long notes. */
export function queryGrams(search: string): string[] {
  const needle = normalizeQuoteSearch(search);
  // Short searches are often unselective: deliberately use the legacy path.
  if (needle.length < 3) return [];
  const size = 3, keys = new Set<string>();
  const last = needle.length - size;
  for (let i = 0; i < Math.min(last + 1, 8); i++) {
    const pos = last <= 7 ? i : Math.floor(i * last / 7);
    keys.add(gram(needle, pos, size));
  }
  return [...keys];
}
