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
