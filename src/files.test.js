import assert from 'node:assert/strict';
import test from 'node:test';
import { markdownFilename, nextDocumentName } from './files.ts';

test('document names become safe Markdown filenames', () => {
  assert.equal(markdownFilename('Project notes'), 'Project notes.md');
  assert.equal(markdownFilename('API: client/server?.markdown'), 'API clientserver.markdown');
  assert.equal(markdownFilename('...'), 'untitled.md');
});

test('new documents avoid existing names', () => {
  assert.equal(nextDocumentName([]), 'Untitled.md');
  assert.equal(nextDocumentName(['untitled.md', 'Untitled 2.md']), 'Untitled 3.md');
});
