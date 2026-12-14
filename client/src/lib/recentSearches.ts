const KEY = 'hush:recent-searches';

export function getRecentSearches(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function addRecentSearch(q: string): void {
  const next = [q, ...getRecentSearches().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8);
  localStorage.setItem(KEY, JSON.stringify(next));
}

export function clearRecentSearches(): void {
  localStorage.removeItem(KEY);
}
