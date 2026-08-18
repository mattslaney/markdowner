export function markdownFilename(name: string): string {
  const safeName = name
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/[. ]+$/, '') || 'untitled';

  return /\.(?:md|markdown)$/i.test(safeName) ? safeName : `${safeName}.md`;
}

export function nextDocumentName(names: string[]): string {
  const existing = new Set(names.map((name) => name.toLowerCase()));
  let number = 1;
  let candidate = 'Untitled.md';
  while (existing.has(candidate.toLowerCase())) candidate = `Untitled ${++number}.md`;
  return candidate;
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return items;
  const reordered = items.slice();
  const [item] = reordered.splice(from, 1);
  reordered.splice(to, 0, item);
  return reordered;
}
