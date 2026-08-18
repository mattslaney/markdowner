import assert from 'node:assert/strict';
import test from 'node:test';
import { markdownFilename, moveItem, nextDocumentName } from './files.ts';

test('document names become safe Markdown filenames', () => {
  assert.equal(markdownFilename('Project notes'), 'Project notes.md');
  assert.equal(markdownFilename('API: client/server?.markdown'), 'API clientserver.markdown');
  assert.equal(markdownFilename('...'), 'untitled.md');
});

test('new documents avoid existing names', () => {
  assert.equal(nextDocumentName([]), 'Untitled.md');
  assert.equal(nextDocumentName(['untitled.md', 'Untitled 2.md']), 'Untitled 3.md');
});

test('print items move without mutating the document list', () => {
  const files = ['one', 'two', 'three'];
  assert.deepEqual(moveItem(files, 2, 1), ['one', 'three', 'two']);
  assert.deepEqual(files, ['one', 'two', 'three']);
  assert.equal(moveItem(files, 0, -1), files);
});
