/* Live alerts are labelled with their strategy's name, so a user's live
   strategies keep distinct names. The server compares them the same way:
   trimmed, ignoring case. */
export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** `name` if none of `taken` uses it, else the first free "name (2)", "name (3)" and so on, within 60 characters. */
export function freeName(name: string, taken: string[]): string {
  const base = name.trim();
  if (!taken.some((t) => sameName(t, base))) return base;
  for (let n = 2; ; n++) {
    const suffix = ' (' + n + ')';
    const candidate = base.slice(0, 60 - suffix.length).trimEnd() + suffix;
    if (!taken.some((t) => sameName(t, candidate))) return candidate;
  }
}
