import MarkdownIt from 'markdown-it';
import mermaid from 'mermaid';
import { markdownFilename, moveItem, nextDocumentName } from './files.ts';
import { clampRatio, layouts, resolveLayout, type Layout, type Pane } from './layout.ts';
import './style.css';

type Theme = 'light' | 'dark';

interface MarkdownDocument {
  id: string;
  name: string;
  source: string;
}

interface State {
  documents: MarkdownDocument[];
  activeId: string;
  layout: Layout;
  ratio: number;
  collapsed: Pane | null;
  explorerCollapsed: boolean;
  theme: Theme;
}

const STORAGE_KEY = 'markdowner-state-v1';
const defaultSource = `# Welcome to Markdowner

Create or import Markdown files from the explorer. Your workspace is saved in this browser.

## Mermaid diagrams

\`\`\`mermaid
flowchart LR
  Write[Write Markdown] --> Preview[Preview instantly]
  Preview --> Print[Print one or many files]
\`\`\`

| Feature | Included |
| --- | :---: |
| Multiple files | Yes |
| Mermaid preview | Yes |
| Dark mode | Yes |
`;

function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, '0')).join('');
}

function createDefaultDocument(): MarkdownDocument {
  return { id: newId(), name: 'Welcome.md', source: defaultSource };
}

function defaultState(): State {
  const document = createDefaultDocument();
  return {
    documents: [document],
    activeId: document.id,
    layout: 'auto',
    ratio: 0.5,
    collapsed: null,
    explorerCollapsed: matchMedia('(max-width: 48rem)').matches,
    theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  };
}

function loadState(): State {
  const fallback = defaultState();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<State>;
    const documents = Array.isArray(saved.documents)
      ? saved.documents.filter((document): document is MarkdownDocument =>
        typeof document?.id === 'string'
        && typeof document.name === 'string'
        && typeof document.source === 'string')
      : [];
    if (!documents.length) return fallback;

    return {
      documents,
      activeId: documents.some(({ id }) => id === saved.activeId) ? saved.activeId! : documents[0].id,
      layout: layouts.includes(saved.layout as Layout) ? saved.layout as Layout : fallback.layout,
      ratio: typeof saved.ratio === 'number' ? clampRatio(saved.ratio) : fallback.ratio,
      collapsed: saved.collapsed === 'source' || saved.collapsed === 'preview' ? saved.collapsed : null,
      explorerCollapsed: typeof saved.explorerCollapsed === 'boolean' ? saved.explorerCollapsed : fallback.explorerCollapsed,
      theme: saved.theme === 'light' || saved.theme === 'dark' ? saved.theme : fallback.theme,
    };
  } catch {
    return fallback;
  }
}

const state = loadState();

document.querySelector<HTMLElement>('#app')!.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">MD</span>
        <div>
          <h1>Markdowner</h1>
          <p>Shape documents in plain text.</p>
        </div>
      </div>
      <div class="controls" aria-label="Workspace controls">
        <span id="save-status" class="save-status" role="status" aria-live="polite">Saved locally</span>
        <button id="toggle-explorer" type="button">Hide files</button>
        <label>
          <span>Layout</span>
          <select id="layout">
            <option value="auto">Auto</option>
            <option value="source-left">Source left</option>
            <option value="preview-top">Preview top</option>
            <option value="preview-left">Preview left</option>
            <option value="source-top">Source top</option>
          </select>
        </label>
        <button id="collapse-source" type="button">Hide source</button>
        <button id="collapse-preview" type="button">Hide preview</button>
        <button id="theme" type="button"></button>
        <button id="open-print" class="primary-button" type="button">Print</button>
      </div>
    </header>

    <main class="workbench">
      <aside class="explorer" aria-label="Markdown files">
        <div class="explorer-heading">
          <h2>Files</h2>
          <div>
            <button id="new-document" type="button">New</button>
            <button id="import-documents" type="button">Import</button>
          </div>
        </div>
        <input id="file-input" type="file" accept=".md,.markdown,text/markdown" multiple hidden />
        <ul id="file-list" class="file-list"></ul>
        <p class="explorer-note">Autosaved in this browser</p>
      </aside>

      <div class="workspace" data-axis="horizontal">
        <section class="pane source-pane" aria-labelledby="source-heading">
          <div class="pane-heading">
            <h2 id="source-heading">Source</h2>
            <div class="document-tools">
              <label class="document-name">
                <span>Filename</span>
                <input id="document-name" type="text" maxlength="180" aria-label="Document filename" />
              </label>
              <button id="download-document" type="button">Download</button>
            </div>
          </div>
          <textarea id="source" aria-label="Markdown source" spellcheck="true"></textarea>
        </section>

        <div id="separator" class="separator" role="separator" tabindex="0" aria-label="Resize panes" aria-valuemin="15" aria-valuemax="85">
          <span aria-hidden="true"></span>
        </div>

        <section class="pane preview-pane" aria-labelledby="preview-heading">
          <div class="pane-heading">
            <h2 id="preview-heading">Preview</h2>
            <span id="render-status" role="status" aria-live="polite">Rendering</span>
          </div>
          <div id="preview" class="preview"></div>
        </section>
      </div>
    </main>
  </div>

  <dialog id="print-dialog" class="print-dialog" aria-labelledby="print-title">
    <div class="dialog-header">
      <div>
        <h2 id="print-title">Compose print</h2>
        <p>Choose documents and arrange their print order.</p>
      </div>
      <form method="dialog"><button type="submit">Close</button></form>
    </div>
    <div class="print-actions">
      <button id="select-current" type="button">Current only</button>
      <button id="select-all" type="button">Select all</button>
    </div>
    <ol id="print-list" class="print-list"></ol>
    <div class="dialog-footer">
      <span id="print-status" role="status" aria-live="polite"></span>
      <div>
        <form method="dialog"><button type="submit">Cancel</button></form>
        <button id="print-selected" class="primary-button" type="button">Print selected</button>
      </div>
    </div>
  </dialog>

  <div id="print-stage"></div>
`;

const workbench = document.querySelector<HTMLElement>('.workbench')!;
const workspace = document.querySelector<HTMLElement>('.workspace')!;
const sourcePane = document.querySelector<HTMLElement>('.source-pane')!;
const previewPane = document.querySelector<HTMLElement>('.preview-pane')!;
const separator = document.querySelector<HTMLElement>('#separator')!;
const fileList = document.querySelector<HTMLUListElement>('#file-list')!;
const fileInput = document.querySelector<HTMLInputElement>('#file-input')!;
const nameInput = document.querySelector<HTMLInputElement>('#document-name')!;
const editor = document.querySelector<HTMLTextAreaElement>('#source')!;
const preview = document.querySelector<HTMLElement>('#preview')!;
const saveStatus = document.querySelector<HTMLElement>('#save-status')!;
const renderStatus = document.querySelector<HTMLElement>('#render-status')!;
const layoutSelect = document.querySelector<HTMLSelectElement>('#layout')!;
const sourceButton = document.querySelector<HTMLButtonElement>('#collapse-source')!;
const previewButton = document.querySelector<HTMLButtonElement>('#collapse-preview')!;
const explorerButton = document.querySelector<HTMLButtonElement>('#toggle-explorer')!;
const themeButton = document.querySelector<HTMLButtonElement>('#theme')!;
const printDialog = document.querySelector<HTMLDialogElement>('#print-dialog')!;
const printList = document.querySelector<HTMLOListElement>('#print-list')!;
const printStatus = document.querySelector<HTMLElement>('#print-status')!;
const printSelectedButton = document.querySelector<HTMLButtonElement>('#print-selected')!;
const printStage = document.querySelector<HTMLElement>('#print-stage')!;

layoutSelect.value = state.layout;

function activeDocument(): MarkdownDocument {
  return state.documents.find(({ id }) => id === state.activeId) ?? state.documents[0];
}

let statusTimer = 0;

function showSaveStatus(message: string, temporary = false) {
  window.clearTimeout(statusTimer);
  saveStatus.textContent = message;
  if (temporary) statusTimer = window.setTimeout(() => { saveStatus.textContent = 'Saved locally'; }, 2500);
}

function persist(): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    showSaveStatus('Saved locally');
    return true;
  } catch {
    showSaveStatus('Storage full - download your files');
    return false;
  }
}

const markdown = new MarkdownIt({ html: false, linkify: true, typographer: true });
const defaultFence = markdown.renderer.rules.fence!;
markdown.renderer.rules.fence = (tokens, index, options, environment, renderer) => {
  const token = tokens[index];
  if (token.info.trim().split(/\s+/)[0].toLowerCase() === 'mermaid') {
    return `<div class="mermaid-block"><pre>${markdown.utils.escapeHtml(token.content)}</pre></div>`;
  }
  return defaultFence(tokens, index, options, environment, renderer);
};

let mermaidQueue: Promise<void> = Promise.resolve();
let diagramId = 0;

function renderMarkdown(source: string, theme: Theme): Promise<{ content: HTMLElement; errors: number }> {
  const content = document.createElement('article');
  content.className = 'markdown-body';
  content.innerHTML = markdown.render(source);

  const task = mermaidQueue.then(async () => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      theme: theme === 'dark' ? 'dark' : 'default',
    });

    let errors = 0;
    for (const block of content.querySelectorAll<HTMLElement>('.mermaid-block')) {
      const source = block.textContent ?? '';
      try {
        block.innerHTML = (await mermaid.render(`diagram-${++diagramId}`, source)).svg;
      } catch (error) {
        errors++;
        block.classList.add('mermaid-error');
        block.textContent = error instanceof Error ? error.message : String(error);
      }
    }
    return { content, errors };
  });

  mermaidQueue = task.then(() => undefined, () => undefined);
  return task;
}

let renderVersion = 0;
let renderTimer = 0;

function requestRender(delay = 0) {
  const version = ++renderVersion;
  window.clearTimeout(renderTimer);
  renderStatus.textContent = 'Rendering';
  const source = activeDocument().source;
  renderTimer = window.setTimeout(() => {
    void renderMarkdown(source, state.theme).then(({ content, errors }) => {
      if (version !== renderVersion) return;
      preview.replaceChildren(content);
      renderStatus.textContent = errors ? `${errors} Mermaid error${errors === 1 ? '' : 's'}` : 'Ready';
    });
  }, delay);
}

function renderFileList() {
  fileList.replaceChildren(...state.documents.map((file, index) => {
    const item = document.createElement('li');
    const selectButton = document.createElement('button');
    const upButton = document.createElement('button');
    const downButton = document.createElement('button');
    const deleteButton = document.createElement('button');
    const displayName = file.name.trim() || 'Untitled.md';

    selectButton.type = 'button';
    selectButton.className = 'file-entry';
    selectButton.textContent = displayName;
    selectButton.title = selectButton.textContent;
    selectButton.setAttribute('aria-current', String(file.id === state.activeId));
    selectButton.addEventListener('click', () => selectDocument(file.id));

    upButton.type = 'button';
    upButton.className = 'reorder-document';
    upButton.textContent = '^';
    upButton.disabled = index === 0;
    upButton.setAttribute('aria-label', `Move ${displayName} up`);
    upButton.addEventListener('click', () => moveDocument(index, index - 1));

    downButton.type = 'button';
    downButton.className = 'reorder-document';
    downButton.textContent = 'v';
    downButton.disabled = index === state.documents.length - 1;
    downButton.setAttribute('aria-label', `Move ${displayName} down`);
    downButton.addEventListener('click', () => moveDocument(index, index + 1));

    deleteButton.type = 'button';
    deleteButton.className = 'delete-document';
    deleteButton.textContent = 'x';
    deleteButton.setAttribute('aria-label', `Delete ${displayName}`);
    deleteButton.addEventListener('click', () => deleteDocument(file.id));

    item.append(selectButton, upButton, downButton, deleteButton);
    return item;
  }));
}

function moveDocument(from: number, to: number) {
  state.documents = moveItem(state.documents, from, to);
  persist();
  renderFileList();
}

function selectDocument(id: string) {
  if (id === state.activeId || !state.documents.some((document) => document.id === id)) return;
  state.activeId = id;
  persist();
  showActiveDocument();
}

function showActiveDocument() {
  const document = activeDocument();
  nameInput.value = document.name;
  editor.value = document.source;
  renderFileList();
  requestRender();
}

function createDocument() {
  const document: MarkdownDocument = {
    id: newId(),
    name: nextDocumentName(state.documents.map(({ name }) => name)),
    source: '',
  };
  state.documents.push(document);
  state.activeId = document.id;
  persist();
  showActiveDocument();
  editor.focus();
}

function deleteDocument(id: string) {
  const document = state.documents.find((candidate) => candidate.id === id);
  if (!document || !confirm(`Delete ${document.name.trim() || 'Untitled.md'} from this browser?`)) return;

  const index = state.documents.indexOf(document);
  state.documents.splice(index, 1);
  if (!state.documents.length) {
    const replacement = { id: newId(), name: 'Untitled.md', source: '' };
    state.documents.push(replacement);
  }
  if (state.activeId === id) state.activeId = state.documents[Math.min(index, state.documents.length - 1)].id;
  persist();
  showActiveDocument();
}

async function importDocuments(files: FileList) {
  const markdownFiles = Array.from(files).filter((file) => /\.(?:md|markdown)$/i.test(file.name));
  if (!markdownFiles.length) {
    showSaveStatus('Choose .md or .markdown files', true);
    return;
  }

  try {
    const imported = await Promise.all(markdownFiles.map(async (file): Promise<MarkdownDocument> => ({
      id: newId(),
      name: file.name,
      source: await file.text(),
    })));
    state.documents.push(...imported);
    state.activeId = imported[0].id;
    persist();
    showActiveDocument();
    showSaveStatus(`Imported ${imported.length} file${imported.length === 1 ? '' : 's'}`, true);
  } catch {
    showSaveStatus('Could not read the selected files');
  }
}

function downloadDocument() {
  const file = activeDocument();
  const url = URL.createObjectURL(new Blob([file.source], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = markdownFilename(file.name);
  link.click();
  URL.revokeObjectURL(url);
  showSaveStatus('Downloaded Markdown', true);
}

let printOrder: string[] = [];
let printSelected = new Set<string>();

function renderPrintList() {
  printList.replaceChildren(...printOrder.map((id, index) => {
    const file = state.documents.find((document) => document.id === id)!;
    const item = document.createElement('li');
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    const name = document.createElement('span');
    const actions = document.createElement('div');
    const upButton = document.createElement('button');
    const downButton = document.createElement('button');
    const displayName = file.name.trim() || 'Untitled.md';

    checkbox.type = 'checkbox';
    checkbox.checked = printSelected.has(id);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) printSelected.add(id);
      else printSelected.delete(id);
      updatePrintStatus();
    });
    name.textContent = displayName;
    label.append(checkbox, name);

    upButton.type = 'button';
    upButton.textContent = 'Up';
    upButton.disabled = index === 0;
    upButton.setAttribute('aria-label', `Move ${displayName} up`);
    upButton.addEventListener('click', () => {
      printOrder = moveItem(printOrder, index, index - 1);
      renderPrintList();
    });

    downButton.type = 'button';
    downButton.textContent = 'Down';
    downButton.disabled = index === printOrder.length - 1;
    downButton.setAttribute('aria-label', `Move ${displayName} down`);
    downButton.addEventListener('click', () => {
      printOrder = moveItem(printOrder, index, index + 1);
      renderPrintList();
    });

    actions.append(upButton, downButton);
    item.append(label, actions);
    return item;
  }));
  updatePrintStatus();
}

function updatePrintStatus() {
  const count = printSelected.size;
  printStatus.textContent = `${count} document${count === 1 ? '' : 's'} selected`;
  printSelectedButton.disabled = count === 0;
}

function openPrintDialog() {
  printOrder = state.documents.map(({ id }) => id);
  printSelected = new Set([state.activeId]);
  renderPrintList();
  printDialog.showModal();
}

async function printDocuments() {
  const files = printOrder
    .filter((id) => printSelected.has(id))
    .map((id) => state.documents.find((document) => document.id === id)!);
  if (!files.length) return;

  printSelectedButton.disabled = true;
  printStatus.textContent = 'Preparing documents...';
  printStage.replaceChildren();
  let errors = 0;

  for (const file of files) {
    const section = document.createElement('section');
    const title = document.createElement('h1');
    const rendered = await renderMarkdown(file.source, 'light');
    errors += rendered.errors;
    section.className = 'print-document';
    title.className = 'print-document-title';
    title.textContent = file.name.trim() || 'Untitled.md';
    section.append(title, rendered.content);
    printStage.append(section);
  }

  if (errors) {
    printStatus.textContent = `Fix ${errors} Mermaid error${errors === 1 ? '' : 's'} before printing`;
    printSelectedButton.disabled = false;
    return;
  }

  printDialog.close();
  requestAnimationFrame(() => window.print());
}

function updateCollapseControls() {
  sourceButton.textContent = state.collapsed === 'source' ? 'Show source' : 'Hide source';
  previewButton.textContent = state.collapsed === 'preview' ? 'Show preview' : 'Hide preview';
  sourceButton.setAttribute('aria-pressed', String(state.collapsed === 'source'));
  previewButton.setAttribute('aria-pressed', String(state.collapsed === 'preview'));
}

function applyLayout() {
  const { axis, first } = resolveLayout(state.layout, window.innerWidth, window.innerHeight);
  const sourceFirst = first === 'source';

  workspace.dataset.axis = axis;
  workspace.dataset.collapsed = state.collapsed ?? '';
  workspace.style.setProperty('--first', `${state.ratio}fr`);
  workspace.style.setProperty('--second', `${1 - state.ratio}fr`);
  sourcePane.style.order = sourceFirst ? '0' : '2';
  separator.style.order = '1';
  previewPane.style.order = sourceFirst ? '2' : '0';
  sourcePane.hidden = state.collapsed === 'source';
  previewPane.hidden = state.collapsed === 'preview';
  separator.hidden = state.collapsed !== null;
  separator.setAttribute('aria-orientation', axis === 'horizontal' ? 'vertical' : 'horizontal');
  separator.setAttribute('aria-valuenow', String(Math.round(state.ratio * 100)));
  updateCollapseControls();
}

function applyExplorer() {
  workbench.dataset.explorerCollapsed = String(state.explorerCollapsed);
  explorerButton.textContent = state.explorerCollapsed ? 'Show files' : 'Hide files';
  explorerButton.setAttribute('aria-pressed', String(!state.explorerCollapsed));
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  themeButton.textContent = `Theme: ${state.theme === 'light' ? 'Light' : 'Dark'}`;
}

editor.addEventListener('input', () => {
  activeDocument().source = editor.value;
  persist();
  requestRender(180);
});

nameInput.addEventListener('input', () => {
  activeDocument().name = nameInput.value;
  persist();
  renderFileList();
});

document.querySelector('#new-document')!.addEventListener('click', createDocument);
document.querySelector('#import-documents')!.addEventListener('click', () => fileInput.click());
document.querySelector('#download-document')!.addEventListener('click', downloadDocument);
document.querySelector('#open-print')!.addEventListener('click', openPrintDialog);
document.querySelector('#select-current')!.addEventListener('click', () => {
  printSelected = new Set([state.activeId]);
  renderPrintList();
});
document.querySelector('#select-all')!.addEventListener('click', () => {
  printSelected = new Set(printOrder);
  renderPrintList();
});
printSelectedButton.addEventListener('click', () => { void printDocuments(); });
fileInput.addEventListener('change', () => {
  if (fileInput.files) void importDocuments(fileInput.files);
  fileInput.value = '';
});

explorerButton.addEventListener('click', () => {
  state.explorerCollapsed = !state.explorerCollapsed;
  persist();
  applyExplorer();
});

layoutSelect.addEventListener('change', () => {
  state.layout = layoutSelect.value as Layout;
  state.collapsed = null;
  persist();
  applyLayout();
});

sourceButton.addEventListener('click', () => {
  state.collapsed = state.collapsed === 'source' ? null : 'source';
  persist();
  applyLayout();
});

previewButton.addEventListener('click', () => {
  state.collapsed = state.collapsed === 'preview' ? null : 'preview';
  persist();
  applyLayout();
});

themeButton.addEventListener('click', () => {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  persist();
  applyTheme();
  requestRender();
});

separator.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  separator.setPointerCapture(event.pointerId);
  document.body.classList.add('is-resizing');
});

separator.addEventListener('pointermove', (event) => {
  if (!separator.hasPointerCapture(event.pointerId)) return;
  const rect = workspace.getBoundingClientRect();
  const ratio = workspace.dataset.axis === 'horizontal'
    ? (event.clientX - rect.left) / rect.width
    : (event.clientY - rect.top) / rect.height;
  state.ratio = clampRatio(ratio);
  applyLayout();
});

separator.addEventListener('pointerup', (event) => {
  if (!separator.hasPointerCapture(event.pointerId)) return;
  separator.releasePointerCapture(event.pointerId);
  document.body.classList.remove('is-resizing');
  persist();
});

separator.addEventListener('keydown', (event) => {
  const vertical = workspace.dataset.axis === 'vertical';
  const decrement = vertical ? event.key === 'ArrowUp' : event.key === 'ArrowLeft';
  const increment = vertical ? event.key === 'ArrowDown' : event.key === 'ArrowRight';
  if (!decrement && !increment && event.key !== 'Home' && event.key !== 'End') return;

  event.preventDefault();
  state.ratio = event.key === 'Home' ? 0.15 : event.key === 'End' ? 0.85 : clampRatio(state.ratio + (increment ? 0.025 : -0.025));
  persist();
  applyLayout();
});

window.addEventListener('resize', () => {
  if (state.layout === 'auto') applyLayout();
});

window.addEventListener('afterprint', () => printStage.replaceChildren());

applyTheme();
applyExplorer();
applyLayout();
showActiveDocument();
