/*
 * Start of the plugin: draws the open screen and connects the header and the keyboard.
 * The code is in the "js" folder; index.html loads it in the order it is needed.
 */

const app = new TrainerApp();
const DRAWN_VIEWS = { datasets: DatasetsView, settings: SettingsView, resource: ResourceView, board: BoardView, folders: FoldersView }; // Drawn from scratch each time
const PAGES = { keywords: KeywordsView, layouts: LayoutsView, export: ExportView }; // Filled into index.html
let drawnScreen = '';

/** Decides what to show: the form for a new dataset, the dashboard, the list of folders, or a tab of the open dataset. */
function getScreen() {
  if (app.draft) return 'setup';
  if (app.showsOverview()) return 'datasets';
  if (app.isLoading) return 'loading';
  return app.panel && app.panel.kind === 'folders' ? 'folders' : app.mode;
}

/** Draws the header and the open screen. */
function drawAll() {
  TagPopup.hide(); // Its image may be gone afterwards.
  const screen = getScreen();
  const main = byId('main');
  // Stays at the same place while working on one screen.
  const screenKey = `${screen}|${app.isGathering}|${app.checkViewId}|${JSON.stringify(app.panel)}`;
  const oldArea = byId('viewPage').querySelector('.gridscroll');
  const scroll = screenKey === drawnScreen ? { top: main.scrollTop, left: oldArea ? oldArea.scrollLeft : 0, areaTop: oldArea ? oldArea.scrollTop : 0 } : { top: 0, left: 0, areaTop: 0 };
  drawnScreen = screenKey;

  // The tabs belong to an open dataset, so the dashboard has none.
  document.querySelector('header').hidden = screen === 'datasets' || screen === 'setup';
  byId('datasetName').textContent = app.folder ? app.folder.name : '';
  for (const button of byId('modes').children) {
    button.classList.toggle('on', button.dataset.mode === app.mode);
    button.disabled = !app.plan && button.dataset.mode !== 'datasets';
  }
  byId('reloadDataset').disabled = !app.plan;
  app.updateUndo();

  for (const name of ['setup', 'keywords', 'layouts', 'export']) byId(`${name}Page`).hidden = name !== screen;
  byId('viewPage').hidden = !DRAWN_VIEWS[screen] && screen !== 'loading';
  if (DRAWN_VIEWS[screen]) byId('viewPage').replaceChildren(DRAWN_VIEWS[screen].render(app));
  else byId('viewPage').replaceChildren(...(screen === 'loading' ? [drawLoadingScreen()] : []));
  if (PAGES[screen]) PAGES[screen].draw();
  if (screen === 'setup') CreateView.open(app.draft);

  main.scrollTop = scroll.top;
  const newArea = byId('viewPage').querySelector('.gridscroll');
  if (newArea) Object.assign(newArea, { scrollLeft: scroll.left, scrollTop: scroll.areaTop });
  if (screen === 'resource') Gallery.restoreScroll();
  if (screen === 'board' && app.panel) KeywordView.restoreScroll();
}

/** Draws the text that shows while a dataset loads. */
function drawLoadingScreen() {
  return createNode('div', { className: 'emptystate' }, createNode('h2', { textContent: 'Loading images…' }));
}

/** Shows a changed selection. Only marks cards and refreshes the panel, because a full drawing is slow with many images. */
function showSelection() {
  if (getScreen() !== 'resource') return;
  Gallery.showSelection(app);
  if (!app.isGathering) ResourceView.updateSelection(app);
}

app.draw = drawAll;
app.selectionChanged = showSelection;
app.showMessage = (text) => { byId('message').textContent = text; };
app.updateUndo = () => { byId('undoButton').disabled = !app.history.length; };

/** Connects the header. */
function connectHeader() {
  byId('reloadDataset').onclick = () => app.runSafely(() => app.reload());
  byId('undoButton').onclick = () => app.runSafely(() => app.undo());
  for (const button of byId('modes').children) button.onclick = () => app.openMode(button.dataset.mode);
}

// ---- Keyboard ----

/** Ctrl+Z is the only key; everything else is a button. */
document.addEventListener('keydown', (event) => {
  if (app.isBusy || (event.target.closest && event.target.closest('input, select, textarea'))) return;
  if (byId('undoButton').disabled || document.querySelector('header').hidden) return;
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
  event.preventDefault();
  app.undo();
});

// ---- Start ----

eagle.onPluginCreate(async () => {
  StartupCheck.started = true;
  connectHeader();
  TagPopup.start(app);
  KeywordsView.start();
  CreateView.start();
  LayoutsView.start();
  ExportView.start();
  ExportView.refreshSelection();
  drawAll();
  TagHints.load();
  await app.runSafely(() => app.start());
});

eagle.onPluginShow(() => {
  ExportView.refreshSelection();
  TagHints.load();
  // Tags, folders or names may have changed in Eagle meanwhile.
  app.runSafely(async () => {
    await app.reload();
    if (app.showsOverview()) await app.refreshOverview();
  });
});

if (eagle.onLibraryChanged) {
  eagle.onLibraryChanged(() => app.runSafely(async () => {
    await app.start();
    await TagHints.load();
  }));
}
