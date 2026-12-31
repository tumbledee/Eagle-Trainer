/*
 * Trainer app: holds the open dataset, its plan, the selection and the undo history, and offers
 * every action the screens can trigger. The view-*.js files only draw this state.
 */

const HISTORY_LENGTH = 40;

/** The tags the search looks for. "All of these" tags are on every image, so one of them is enough. */
function getSearchTags(keyword) {
  return keyword.anyOf.length ? keyword.anyOf : keyword.allOf.slice(0, 1);
}

/** The right side of the keyword view first shows everything in Source data and Dataset. */
function createOtherFilter() {
  return { source: true, set: true, isOpen: false, unsorted: false, keywordIds: new Set() };
}

class TrainerApp {
  constructor() {
    this.folders = [];               // [{ folder, depth }]
    this.plans = [];                 // Saved plans of all datasets, for the overview and to copy keywords from
    this.overviewItems = null;       // Dataset images of all plans by id, null until loaded
    this.folder = null;              // Eagle folder of the open dataset, or a stand-in if it has none
    this.plan = null;
    this.draft = null;               // Dataset being created: { folder, name, subfolders }
    this.never = {};                 // Images blocked in every plan
    this.items = new Map();          // Every loaded Eagle item by id
    this.folderItemIds = [];         // Images inside the dataset folder and the linked folders
    this.folderIdSet = new Set();    // The same ids, for fast lookups
    this.classification = new Map(); // item id -> Set of keyword ids
    this.counts = null;              // Lists and matrices, made when needed
    this.mode = 'datasets';             // datasets, settings, keywords, layouts, resource, board, export
    this.isGathering = false;        // Resource shows the search instead of the categories
    this.category = 'source';        // Open category of Resource: source, set or skip
    this.panel = null;               // Open list: { kind: 'cell', rowId, columnId } or { kind: 'folders' }
    this.returnPlace = null;         // Where a "Back" button leads, see describePlace()
    this.otherFilter = createOtherFilter(); // Which images the right side of the keyword view shows
    this.selection = new Set();      // Selected images of the open gallery
    this.focusedId = '';             // The one of them that is shown large
    this.checkViewId = '';           // Open check view of the Board: 'tags', 'technical' or '' for the keyword grids
    this.chosenHeadings = {};        // List id -> heading whose keywords the Board shows, '' or missing for all
    this.tagReportCache = null;      // { key, report } of the last tag check
    this.variationListId = '';       // Variation list that is open while sorting
    this.lastKeywordIds = null;
    this.history = [];
    this.savedPlanText = '';         // The plan as it was saved last, for Undo
    this.candidates = null;          // Item ids of the last search, null before the first
    this.findFilter = null;          // { rowId, columnId, label } while looking for one cell
    this.searchNumber = 0;           // Every search starts a new gallery
    this.loadNumber = 0;             // Detects that another dataset was opened while loading
    this.isLoading = false;
    this.isBusy = false;
    this.draw = () => {};            // Set by main.js
    this.selectionChanged = () => {}; // Set by main.js
    this.showMessage = () => {};     // Set by main.js
    this.updateUndo = () => {};      // Set by main.js
  }

  // ---- Start and loading ----

  /** Shows the dashboard. Also runs when another Eagle library is opened. */
  async start() {
    this.closeDataset();
    this.draft = null;
    this.mode = 'datasets';
    this.overviewItems = null;
    this.draw();
    this.never = await PlanStorage.loadNever();
    await this.refreshOverview();
  }

  async refreshFolders() {
    this.folders = await listFolders();
    this.plans = await PlanStorage.loadAll();
  }

  // ---- Overview of all datasets ----

  /** The dashboard also appears when no dataset is open. */
  showsOverview() {
    return !this.draft && (this.mode === 'datasets' || (!this.folder && !this.isLoading));
  }

  /** Reads folders and plans again, for example after a folder was renamed in Eagle. */
  async refreshOverview() {
    await this.refreshFolders();
    await this.loadOverviewItems();
  }

  /** Loads the dataset images of all plans, for the picture and the exact number. */
  async loadOverviewItems() {
    const itemIds = this.plans.flatMap((plan) => this.confirmedIds(plan));
    const items = await loadItemsById([...new Set(itemIds)]);
    this.overviewItems = new Map(items.map((item) => [item.id, item]));
    if (this.showsOverview()) this.draw();
  }

  /** Images that were added to the dataset of a plan and are not in the trash bin. */
  confirmedIds(plan) {
    return Object.keys(plan.images).filter((itemId) => plan.images[itemId].status === 'set' && !this.never[itemId]);
  }

  /** Lists all datasets by name, with what the dashboard shows about each. */
  listDatasets() {
    // The open plan may be newer than its copy in the list.
    const plans = this.plan ? [...this.plans.filter((plan) => plan.folderId !== this.plan.folderId), this.plan] : this.plans;
    return plans.map((plan) => {
      const entry = this.folders.find(({ folder }) => folder.id === plan.folderId);
      const itemIds = this.confirmedIds(plan);
      const items = itemIds.map((itemId) => this.items.get(itemId) || (this.overviewItems && this.overviewItems.get(itemId)))
        .filter((item) => item && !item.isDeleted && isImage(item));
      const isOtherLibrary = plan.noFolder ? plan.library !== eagle.library.name : !entry;
      const isCounted = !isOtherLibrary && (this.overviewItems || plan === this.plan);
      return {
        plan,
        name: entry ? entry.folder.name : plan.folderName,
        canOpen: Boolean(entry || plan.noFolder),
        note: !isOtherLibrary ? '' : plan.noFolder ? `Made in the Eagle library "${plan.library}"` : 'Folder is not in this Eagle library',
        // Images of another library cannot be looked up, so the number from the plan has to do.
        imageCount: isCounted ? items.length : itemIds.length,
        cover: items[0],
      };
    }).sort((first, second) => first.name.localeCompare(second.name));
  }

  /** Opens a dataset on the board. One that is open already keeps its undo steps. */
  async openFromOverview(folderId) {
    if (this.plan && this.plan.folderId === folderId) {
      this.openMode('board');
      return;
    }
    this.mode = 'board';
    await this.openDataset(folderId);
  }

  /**
   * Asks, then removes a dataset from the list. Only the plan file is touched, nothing in Eagle.
   * The file is kept as a backup, because a plan can hold hours of sorting.
   */
  async deleteDataset(folderId) {
    const dataset = this.listDatasets().find(({ plan }) => plan.folderId === folderId);
    if (!dataset) return;
    const { name, imageCount } = dataset;
    const answer = await eagle.dialog.showMessageBox({
      type: 'warning',
      title: 'Delete dataset?',
      message: `Delete the dataset "${name}"?`,
      detail: [
        `It has ${countText(imageCount, 'image')}. Its keywords, its grids and the sorting of its images are removed from Eagle Trainer.`,
        'Your images, tags and folders in Eagle stay as they are. Images in the trash bin stay blocked.',
        'A backup of the dataset file stays in "Documents/Eagle Trainer/Plans".',
      ].join('\n'),
      buttons: ['Cancel', 'Delete'],
      defaultId: 0,
      cancelId: 0,
    });
    if (answer.response !== 1) return;
    const backupPath = await PlanStorage.archive(folderId);
    // A dataset that is still open would be saved again with the next change.
    if (this.plan && this.plan.folderId === folderId) this.closeDataset();
    this.plans = this.plans.filter((plan) => plan.folderId !== folderId);
    this.draw();
    this.say(`"${name}" deleted. Backup: ${pathTools.basename(backupPath)}`);
  }

  // ---- Creating a dataset ----

  /** Shows the form for a new dataset. Without a folder, images come from a search or from Eagle's selection. */
  startDraft(folder = null, name = '') {
    this.draft = { folder, name, subfolders: folder ? folder.children || [] : [] };
    this.say('');
    this.draw();
    byId('main').scrollTop = 0;
  }

  cancelDraft() {
    this.draft = null;
    this.openMode('datasets');
  }

  /** Starts a dataset from the first folder that is selected in Eagle. One that exists already just opens. */
  async createFromSelectedFolder() {
    const [selected] = await eagle.folder.getSelected();
    if (!selected) {
      this.say('Select a folder in Eagle first, then click this again.');
      return;
    }
    await this.refreshFolders(); // Subfolders may be new.
    const entry = this.folders.find(({ folder }) => folder.id === selected.id);
    // A damaged plan file stops here with an error, so it is never overwritten.
    if (await PlanStorage.load(selected.id)) {
      await this.openFromOverview(selected.id);
      this.say('This folder already has a dataset, so it was opened.');
      return;
    }
    this.startDraft(entry ? entry.folder : selected);
  }

  /** Saves a new plan and opens it. */
  async createDataset(plan) {
    await PlanStorage.save(plan);
    this.draft = null;
    this.plans = [...this.plans.filter((entry) => entry.folderId !== plan.folderId), plan];
    this.mode = 'resource';
    await this.openDataset(plan.folderId);
    if (!this.plan) return;
    this.say(this.sourceItems().length ? 'Dataset created. Select images, choose their keywords and add them to the dataset.'
      : 'Dataset created. "Gather images" finds images for it.');
  }

  /** Puts the plan aside as a backup file and shows the form for a new one. */
  async startOver() {
    const { folder } = this;
    await PlanStorage.archive(folder.id);
    this.closeDataset();
    await this.refreshFolders();
    const entry = this.folders.find((other) => other.folder.id === folder.id);
    this.startDraft(entry ? entry.folder : null, folder.name);
  }

  // ---- The open dataset ----

  /** Finds the Eagle folder of a dataset. A dataset without one gets a stand-in with its name. */
  findDatasetFolder(folderId) {
    const entry = this.folders.find(({ folder }) => folder.id === folderId);
    if (entry) return entry.folder;
    const plan = this.plans.find((other) => other.folderId === folderId && other.noFolder);
    return plan ? { id: folderId, name: plan.folderName, children: [], isStandIn: true } : null;
  }

  /** Forgets everything about the open dataset. Loading that still runs is ignored. */
  closeDataset() {
    this.loadNumber++;
    this.folder = null;
    this.isLoading = false;
    this.plan = null;
    this.items = new Map();
    this.folderItemIds = [];
    this.folderIdSet = new Set();
    this.history = [];
    this.clearSelection();
    this.category = 'source';
    this.panel = null;
    this.returnPlace = null;
    this.otherFilter = createOtherFilter();
    this.lastKeywordIds = null;
    this.checkViewId = '';
    this.chosenHeadings = {};
    this.tagReportCache = null;
    this.isGathering = false;
    this.candidates = null;
    this.findFilter = null;
    this.counts = null;
  }

  /** Opens a saved dataset. */
  async openDataset(folderId) {
    this.closeDataset();
    const { loadNumber } = this;
    this.folder = this.findDatasetFolder(folderId);
    this.isLoading = Boolean(this.folder);
    this.say('');
    this.draw();
    if (!this.folder) return;
    try {
      const plan = await PlanStorage.load(folderId);
      if (loadNumber !== this.loadNumber) return;
      if (!plan) throw new Error('its file is gone');
      await this.loadItems(plan, loadNumber);
      if (loadNumber !== this.loadNumber) return;
      this.plan = plan;
      this.savedPlanText = JSON.stringify(plan);
      this.classifyAll();
      if (plan && !this.setItems().length && this.sourceItems().length) {
        this.say('Your images wait in Source data, in the Resource tab. Only images you add to the dataset count on the board.');
      }
    } catch (error) {
      if (loadNumber !== this.loadNumber) return;
      this.folder = null;
      this.say(`Could not open the dataset: ${error.message}`);
    }
    this.isLoading = false;
    this.draw();
  }

  /** Loads the images of the dataset folder and of the linked folders, plus images that were added from elsewhere or blocked. */
  async loadItems(plan, loadNumber) {
    this.linkSubfolders(plan);
    const sourceFolders = getSourceFolders(plan).map(({ id }) => this.folders.find(({ folder }) => folder.id === id)).filter(Boolean);
    const folders = [...(this.folder.isStandIn ? [] : [this.folder]), ...sourceFolders.map(({ folder }) => folder)];
    const { items } = await loadFolderItems(folders, (finished, total) => {
      if (loadNumber === this.loadNumber && total > 1) this.say(`Loading folder ${finished} of ${total}…`);
    });
    const loaded = new Map(items.map((item) => [item.id, item]));
    const otherIds = [...Object.keys(plan.images), ...this.neverIds()].filter((itemId) => !loaded.has(itemId));
    for (const item of await loadItemsById([...new Set(otherIds)])) loaded.set(item.id, item);
    if (loadNumber !== this.loadNumber) return;
    this.items = loaded;
    this.folderItemIds = items.filter(isImage).map((item) => item.id);
    this.folderIdSet = new Set(this.folderItemIds);
    this.say('');
  }

  /** Looks up which folders are inside the linked subfolders now. */
  linkSubfolders(plan) {
    for (const keyword of plan.groups.flatMap((group) => group.keywords)) {
      const entry = keyword.folderId && this.folders.find(({ folder }) => folder.id === keyword.folderId);
      if (entry) keyword.folderIds = [...collectFolderIds(entry.folder)];
    }
  }

  /** Reads the images again, for example after tags changed in Eagle. */
  async reload() {
    if (!this.plan || this.isLoading) return;
    const { loadNumber } = this;
    this.folders = await listFolders(); // Folders may be new or renamed.
    if (loadNumber !== this.loadNumber) return;
    this.folder = this.findDatasetFolder(this.folder.id) || this.folder;
    const candidateItems = (this.candidates || []).map((itemId) => this.items.get(itemId)).filter(Boolean);
    await this.loadItems(this.plan, loadNumber);
    if (loadNumber !== this.loadNumber) return;
    for (const item of candidateItems) if (!this.items.has(item.id)) this.items.set(item.id, item);
    this.classifyAll();
    this.draw();
  }

  // ---- Questions the views ask ----

  /** An image can be used if it exists and is not in the trash. */
  isUsable(itemId) {
    const item = this.items.get(itemId);
    return Boolean(item) && !item.isDeleted && isImage(item);
  }

  /** Where an image is: 'never', 'set', 'skip', 'source', or '' if it is not part of the plan. */
  statusOf(itemId) {
    if (this.never[itemId]) return 'never';
    const record = this.plan.images[itemId];
    if (record) return record.status;
    return this.folderIdSet.has(itemId) ? 'source' : '';
  }

  /** Sorts all images by status once and keeps the result until something changes. */
  getCounts() {
    if (!this.counts) {
      const lists = { source: [], set: [], skip: [], never: [] };
      for (const itemId of new Set([...this.folderItemIds, ...Object.keys(this.plan.images)])) {
        const item = this.items.get(itemId);
        if (this.isUsable(itemId)) lists[this.statusOf(itemId)].push(item);
      }
      this.counts = { lists, matrices: new Map(), gaps: null };
    }
    return this.counts;
  }

  sourceItems() { return this.getCounts().lists.source; }

  setItems() { return this.getCounts().lists.set; }

  /** Number of images in a category. Discard includes the trash bin, without files that are gone already. */
  categoryCount(categoryId) {
    return this.getCounts().lists[categoryId].length + (categoryId === 'skip' ? this.waitingForTrashIds().length : 0);
  }

  neverIds() {
    return Object.keys(this.never).filter((itemId) => this.never[itemId].library === eagle.library.name);
  }

  waitingForTrashIds() {
    return this.neverIds().filter((itemId) => this.never[itemId].state === 'waiting');
  }

  /** The grids that are shown as tabs, without those of a list that is switched off. At least one, so there is always a board. */
  shownViews() {
    const hasColumns = (groupId) => {
      const group = findGroup(this.plan, groupId);
      return group.tier !== 'variation' || activeKeywords(group).length > 0;
    };
    const usable = this.plan.views.filter((view) => hasColumns(view.rows) && hasColumns(view.columns));
    const shown = usable.filter((view) => view.shown);
    return shown.length ? shown : [usable[0] || this.plan.views[0]];
  }

  currentView() {
    const views = this.shownViews();
    return views.find((view) => view.id === this.plan.openViewId) || views[0];
  }

  /** Counts the confirmed images for one grid. */
  matrixOf(view) {
    const { matrices } = this.getCounts();
    if (!matrices.has(view.id)) matrices.set(view.id, buildMatrix(this.plan, view, this.setItems(), this.classification));
    return matrices.get(view.id);
  }

  // ---- Checks of tags and sizes ----

  /** Checks the tags of the dataset. Kept until its images, the ignored findings or the tag list change. */
  tagReport() {
    const ignoredIds = this.plan.ignoredTagIssues || [];
    const key = JSON.stringify([this.setItems().map((item) => item.id), ignoredIds, TagHints.tags.size]);
    if (!this.tagReportCache || this.tagReportCache.key !== key) {
      this.tagReportCache = { key, report: checkTags(this.setItems(), ignoredIds, (tag) => TagHints.countOf(tag)) };
    }
    return this.tagReportCache.report;
  }

  /** Finds the bucket of an image and whether it is large enough. */
  sizeOf(item) {
    const { resolution } = getTechnicalSettings(this.plan);
    if (!this.buckets || this.buckets.resolution !== resolution) this.buckets = { resolution, list: listBuckets(resolution) };
    return checkSize(item, this.buckets.list);
  }

  /**
   * Lists the problems of an image as { label, text }, for the marks on its card.
   * The size can always be checked. Tags are compared within the dataset, so only its images have those findings.
   */
  issuesOf(item) {
    const issues = this.sizeIssuesOf(item);
    const status = this.statusOf(item.id);
    if (status === 'set') {
      const found = this.tagReport().issuesByItem.get(item.id) || [];
      if (found.length) issues.push({ label: found[0].kind === 'untagged' ? 'no tags' : 'tags', text: `Tags: ${found.map((issue) => issue.title).join('; ')}` });
    } else if (status === 'source' && !(item.tags || []).length) issues.push({ label: 'no tags', text: 'Tags: No tags at all' });
    return issues;
  }

  /** Only the size problem of an image, because the tag check takes long after every change of the dataset. */
  sizeIssuesOf(item) {
    const { level, bucket, scale } = this.sizeOf(item);
    return level === 'tooSmall' ? [{ label: 'small', text: `Too small: ${item.width} × ${item.height} would be enlarged ${scale.toFixed(1)} times for ${bucket.width} × ${bucket.height}` }] : [];
  }

  ignoreTagIssue(issueId) {
    this.plan.ignoredTagIssues = [...(this.plan.ignoredTagIssues || []), issueId];
    this.planChanged(false);
    this.say('Ignored in this dataset.');
    this.draw();
  }

  showIgnoredTagIssues() {
    this.plan.ignoredTagIssues = [];
    this.planChanged(false);
    this.draw();
  }

  /** Opens images of the dataset in Resource and selects them. */
  showInResource(itemIds) {
    this.openFromHere('resource');
    this.category = 'set';
    this.select(itemIds);
    this.say(`${countText(itemIds.length, 'image')} selected.`);
    this.draw();
  }

  /** All gaps of all shown grids, most urgent first. */
  gaps() {
    const counts = this.getCounts();
    if (!counts.gaps) {
      counts.gaps = this.shownViews().flatMap((view) => {
        const matrix = this.matrixOf(view);
        const toIds = (axis) => axis.map((entry) => entry.id).filter((id) => id !== UNCLASSIFIED);
        const [rowIds, columnIds] = [toIds(matrix.rows), toIds(matrix.columns)];
        return listGaps(matrix).map((gap) => ({ ...gap, view, rowIds, columnIds, label: this.getCellName(gap.cell.row, gap.cell.column) }));
      }).sort((first, second) => second.priority - first.priority || second.needed - first.needed);
    }
    return counts.gaps;
  }

  /** Images each primary and secondary keyword has and needs. Empty for plans with fixed goals. */
  keywordProgress() {
    const counts = this.getCounts();
    if (!counts.progress) counts.progress = this.plan.imagesPerKeyword ? listKeywordProgress(this.plan, this.setItems(), this.classification) : [];
    return counts.progress;
  }

  getCellName(row, column) {
    return row.id === column.id && row.id !== UNCLASSIFIED ? `${row.name}, alone` : `${row.name} × ${column.name}`;
  }

  keywordsOf(itemId) {
    return this.classification.get(itemId) || new Set();
  }

  // ---- Changes, saving, undo ----

  say(text) {
    this.showMessage(text);
  }

  classifyAll() {
    this.classification = this.plan ? classifyItems(this.plan, [...this.items.values()]) : new Map();
    this.tagReportCache = null;
    this.counts = null;
  }

  /** Finds the keywords of some images again, after a choice by hand. */
  classifySome(itemIds) {
    const items = itemIds.map((itemId) => this.items.get(itemId)).filter(Boolean);
    for (const [itemId, keywordIds] of classifyItems(this.plan, items)) this.classification.set(itemId, keywordIds);
    // Images of the dataset count in the grids, so those have to be counted again.
    if (itemIds.some((itemId) => this.statusOf(itemId) === 'set')) this.counts = null;
  }

  /** Remembers the last saved state for Undo. Call it once for each change. */
  remember() {
    this.history.push({ plan: this.savedPlanText, never: JSON.stringify(this.never) });
    if (this.history.length > HISTORY_LENGTH) this.history.shift();
  }

  /** Saves after every change, so nothing is lost when the window closes. */
  save(alsoNever = false) {
    const report = (error) => {
      console.error(error);
      this.say(`NOT SAVED: ${error.message}`);
    };
    this.savedPlanText = JSON.stringify(this.plan);
    PlanStorage.save(this.plan).catch(report);
    if (alsoNever) PlanStorage.saveNever(this.never).catch(report);
  }

  /** Call after keywords or grids were edited. Does not redraw, so the Tab key keeps working in forms. */
  planChanged(keywordsChanged = true) {
    this.remember();
    this.classifyAll();
    if (keywordsChanged) {
      this.candidates = null;
      this.findFilter = null;
    }
    this.save();
    this.updateUndo();
  }

  undo() {
    const before = this.history.pop();
    if (!before) return;
    const oldFolders = JSON.stringify(getSourceFolders(this.plan));
    const listIds = () => this.getCounts().lists[this.category].map((item) => item.id);
    const idsBefore = new Set(listIds());
    this.plan = JSON.parse(before.plan);
    this.never = JSON.parse(before.never);
    this.classifyAll();
    // Selects the images that came back, so the undone step is visible.
    const returned = this.isInResource() ? listIds().filter((itemId) => !idsBefore.has(itemId)) : [];
    if (returned.length) this.select(returned);
    this.save(true);
    this.say('Undone.');
    this.draw();
    // Other linked folders mean other images.
    if (JSON.stringify(getSourceFolders(this.plan)) !== oldFolders) this.whileBusy(() => this.reload());
  }

  /** Opens a screen and closes any open list. Resource starts with its categories. */
  openMode(mode) {
    this.mode = mode;
    this.returnPlace = null;
    this.isGathering = false;
    this.panel = null;
    this.clearSelection();
    this.say('');
    this.draw();
    byId('main').scrollTop = 0;
    if (mode === 'datasets') this.runSafely(() => this.refreshOverview());
  }

  /** Notes which screen is open, so that a "Back" button can return to it. */
  describePlace() {
    const { mode, category, isGathering, checkViewId, panel } = this;
    let name = 'Resource';
    if (mode === 'board') {
      const checkView = CHECK_VIEWS.find((view) => view.id === checkViewId);
      name = panel ? this.getPanelName() : checkView ? checkView.name : 'Board';
    }
    return { name, mode, category, isGathering, checkViewId, panel, selectedIds: [...this.selection], before: this.returnPlace, opened: null };
  }

  /** Opens another screen that has a "Back" button to this one. */
  openFromHere(mode) {
    const place = this.describePlace();
    this.openMode(mode);
    this.returnPlace = place;
  }

  /** Returns to where the user came from. */
  goBack() {
    const place = this.returnPlace;
    this.openMode(place ? place.mode : 'resource');
    if (!place) return;
    const { category, isGathering, checkViewId, panel, selectedIds, before } = place;
    Object.assign(this, { category, isGathering, checkViewId, panel, returnPlace: before });
    this.select(selectedIds);
    this.draw();
  }

  /** Runs an action and shows its error. While a long job runs, clicks are ignored. */
  async runSafely(action) {
    if (this.isBusy) return;
    try {
      await action();
    } catch (error) {
      console.error(error);
      this.say(`Something went wrong: ${error.message}`);
    }
  }

  // ---- Resource: categories and selection ----

  /** Tells whether the categories are shown, and not the search. */
  isInResource() {
    return this.mode === 'resource' && !this.isGathering;
  }

  openCategory(categoryId) {
    this.category = categoryId;
    this.clearSelection();
    this.say('');
    this.draw();
  }

  clearSelection() {
    this.select([]);
  }

  /** Selects exactly these images. The first one is shown large and scrolled into view. */
  select(itemIds) {
    this.selection = new Set(itemIds);
    this.focusedId = itemIds[0] || '';
    Gallery.anchorId = this.focusedId;
    Gallery.revealId = this.focusedId;
  }

  /**
   * Call before images leave the open gallery. In Resource, a single image is followed by the
   * next one, so that sorting one by one needs no extra click. Otherwise they are just deselected.
   */
  leaveGallery(itemIds) {
    if (this.isInResource() && itemIds.length === 1 && this.selection.size === 1 && this.selection.has(itemIds[0])) {
      const { shownIds } = Gallery;
      const index = shownIds.indexOf(itemIds[0]);
      const next = shownIds[index + 1] || shownIds[index - 1];
      this.select(next ? [next] : []);
      return;
    }
    const leaving = new Set(itemIds);
    this.select([...this.selection].filter((itemId) => !leaving.has(itemId)));
    Gallery.revealId = ''; // The gallery stays where it is.
  }

  /** Switches a keyword on or off for all selected images. */
  toggleKeyword(keywordId) {
    if (!this.selection.size) return;
    this.remember();
    const selected = [...this.selection];
    const isOnEverywhere = selected.every((itemId) => this.keywordsOf(itemId).has(keywordId));
    assignKeyword(this.plan, selected, keywordId, !isOnEverywhere);
    this.classifySome(selected);
    this.say('');
    if (isOnEverywhere) this.returnOpenedImage(selected, keywordId);
    this.save();
    this.draw();
  }

  /**
   * An image that was opened from a keyword on the Board goes back to Source data once that keyword was
   * taken away. If it was opened from a pair of keywords, both must be gone.
   */
  returnOpenedImage(itemIds, removedKeywordId) {
    const opened = this.returnPlace && this.returnPlace.opened;
    if (!opened || itemIds.length !== 1 || itemIds[0] !== opened.itemId || this.statusOf(opened.itemId) !== 'set') return;
    if (!opened.keywordIds.includes(removedKeywordId) || opened.keywordIds.some((id) => this.keywordsOf(opened.itemId).has(id))) return;
    this.setStatus(itemIds, 'source');
    this.category = 'source'; // Follows the image, so more of its keywords can be changed.
    this.select(itemIds);
    this.say(`Moved back to Source data, because it no longer belongs to ${this.returnPlace.name}.`);
  }

  // ---- Keyword view of the Board ----

  /** The name of the open cell, row or column. */
  getPanelName() {
    const matrix = this.matrixOf(this.currentView());
    const row = matrix.rows.find((entry) => entry.id === this.panel.rowId);
    const column = matrix.columns.find((entry) => entry.id === this.panel.columnId);
    return row && column ? this.getCellName(row, column) : (row || column || { name: 'Changed grid' }).name;
  }

  /** Opens an image where it is, in Source data or Dataset. "keywordIds" are the ones it was opened from, if it has them. */
  openImage(itemId, keywordIds) {
    this.openFromHere('resource');
    this.returnPlace.opened = { itemId, keywordIds };
    this.category = this.statusOf(itemId) === 'set' ? 'set' : 'source';
    this.select([itemId]);
    this.draw();
  }

  /** Gives images the keywords of the open cell, row or column. Those from Source data are also added to the dataset. */
  moveIntoKeywords(itemIds, keywordIds, unwantedIds) {
    this.remember();
    this.changeKeywords(itemIds, keywordIds, unwantedIds);
    const addedIds = itemIds.filter((itemId) => this.statusOf(itemId) !== 'set');
    this.setStatus(addedIds, 'set');
    this.save();
    this.say(`${countText(itemIds.length, 'image')} moved to ${this.getPanelName()}.${addedIds.length ? ` ${addedIds.length} of them added to the dataset.` : ''}`);
    this.draw();
    this.checkForRejectedCopies(addedIds);
  }

  /** Takes the keywords of the open cell, row or column away. Images without any keyword left go back to Source data. */
  takeOutOfKeywords(itemIds, keywordIds) {
    this.remember();
    this.changeKeywords(itemIds, [], keywordIds);
    const returnedIds = itemIds.filter((itemId) => !this.keywordsOf(itemId).size);
    this.setStatus(returnedIds, 'source');
    this.save();
    const stayingCount = itemIds.length - returnedIds.length;
    const results = [
      stayingCount ? `${stayingCount} still in the dataset with other keywords` : '',
      returnedIds.length ? `${returnedIds.length} back in Source data without any keyword` : '',
    ].filter(Boolean);
    this.say(`${countText(itemIds.length, 'image')} taken out of ${this.getPanelName()}: ${results.join(', ')}.`);
    this.draw();
  }

  /** Adds and removes keywords by hand. What an image already has or lacks stays as it is, so tags keep counting. */
  changeKeywords(itemIds, wantedIds, unwantedIds) {
    for (const itemId of itemIds) {
      const existing = this.keywordsOf(itemId);
      for (const keywordId of wantedIds) if (!existing.has(keywordId)) assignKeyword(this.plan, [itemId], keywordId, true);
      for (const keywordId of unwantedIds) if (existing.has(keywordId)) assignKeyword(this.plan, [itemId], keywordId, false);
    }
    this.classifySome(itemIds);
  }

  /** Gives the selected images the keywords of the last confirmed one, on top of their own. */
  repeatLastKeywords() {
    if (!this.selection.size) return;
    if (!this.lastKeywordIds) {
      this.say('Add one image first. Then this repeats its keywords.');
      return;
    }
    this.remember();
    for (const itemId of this.selection) {
      for (const keywordId of this.lastKeywordIds) {
        if (!this.keywordsOf(itemId).has(keywordId)) assignKeyword(this.plan, [itemId], keywordId, true);
      }
    }
    this.classifySome([...this.selection]);
    this.save();
    this.say('Added the keywords of the last image.');
    this.draw();
  }

  setStatus(itemIds, status) {
    for (const itemId of itemIds) this.plan.images[itemId] = { ...this.plan.images[itemId], status };
    this.counts = null;
  }

  /** Confirms images for the dataset. Without a primary keyword they count as unclassified, so this says so. */
  confirm(itemIds) {
    if (!itemIds.length) return;
    this.remember();
    this.leaveGallery(itemIds);
    this.setStatus(itemIds, 'set');
    this.lastKeywordIds = [...this.keywordsOf(itemIds[itemIds.length - 1])];
    this.save();
    const primaryIds = findGroup(this.plan, 'primary').keywords.map((keyword) => keyword.id);
    const without = primaryIds.length ? itemIds.filter((itemId) => !primaryIds.some((id) => this.keywordsOf(itemId).has(id))).length : 0;
    this.say(`${countText(itemIds.length, 'image')} added to the dataset.${without ? ` ${without} without a primary keyword, shown as unclassified.` : ''}`);
    this.draw();
    this.checkForRejectedCopies(itemIds);
  }

  /** Takes images of a Board cell back to Source data and opens the first one there. */
  returnToSource(itemIds) {
    this.remember();
    this.setStatus(itemIds, 'source');
    this.save();
    this.openFromHere('resource');
    this.category = 'source';
    this.select(itemIds.slice(0, 1));
    this.say('Change the keywords, then click "Add to dataset" again.');
    this.draw();
  }

  /** Adds images from anywhere in Eagle to Source data, and says what was left out. */
  addToSource(items) {
    const leftOut = { 'not an image or in the trash': 0, 'in the trash bin': 0, 'already in this dataset': 0 };
    const fresh = items.filter((item) => {
      let reason = '';
      if (item.isDeleted || !isImage(item)) reason = 'not an image or in the trash';
      else if (this.never[item.id]) reason = 'in the trash bin';
      else if (this.statusOf(item.id)) reason = 'already in this dataset';
      if (reason) leftOut[reason]++;
      return !reason;
    });
    if (fresh.length) {
      this.remember();
      fresh.forEach((item) => this.items.set(item.id, item));
      this.setStatus(fresh.map((item) => item.id), 'source');
      this.classifySome(fresh.map((item) => item.id));
      this.save();
    }
    const reasons = Object.entries(leftOut).filter(([, count]) => count).map(([reason, count]) => `${count} ${reason}`);
    this.say(`${countText(fresh.length, 'image')} added to Source data.${this.describeAutomatic(fresh.map((item) => item.id))}${reasons.length ? ` Left out: ${reasons.join(', ')}.` : ''}`);
    this.draw();
    this.checkForRejectedCopies(fresh.map((item) => item.id));
  }

  /** Says how many images got a primary keyword from their tags or subfolder, so nobody has to do that by hand. */
  describeAutomatic(itemIds) {
    const primaryIds = findGroup(this.plan, 'primary').keywords.map((keyword) => keyword.id);
    const count = itemIds.filter((itemId) => primaryIds.some((keywordId) => this.keywordsOf(itemId).has(keywordId))).length;
    return itemIds.length && primaryIds.length ? ` ${count} of them got a primary keyword automatically.` : '';
  }

  /** Links the folders whose images wait in Source data, besides the dataset folder. */
  async setSourceFolders(folderIds) {
    const oldFolders = getSourceFolders(this.plan);
    const sourceFolders = folderIds.map((folderId) => {
      const entry = this.folders.find(({ folder }) => folder.id === folderId);
      return entry ? { id: folderId, name: entry.folder.name } : oldFolders.find((folder) => folder.id === folderId);
    }).filter(Boolean);
    this.panel = null;
    await this.whileBusy(async () => {
      this.remember();
      this.plan.sourceFolders = sourceFolders;
      this.save();
      await this.reload();
      const sourceIds = this.sourceItems().map((item) => item.id);
      this.say(`${countText(sourceIds.length, 'image')} in Source data now.${this.describeAutomatic(sourceIds)}`);
    });
  }

  /** Takes a variation keyword out of this dataset. It can be switched on again in the Keywords tab. */
  switchOffKeyword(keywordId) {
    const keyword = findKeyword(this.plan, keywordId);
    keyword.off = true;
    this.panel = null;
    this.planChanged();
    this.say(`"${keyword.name}" is off for this dataset. The Keywords tab switches it on again.`);
    this.draw();
  }

  /** Takes a row or column out of one grid. The keyword still counts everywhere else. */
  hideInGrid(view, keywordId, field) {
    view[field].push(keywordId);
    this.panel = null;
    this.planChanged(false);
    this.say('Hidden in this grid. "Edit this grid" shows it again.');
    this.draw();
  }

  addFoundToSource(itemIds) {
    this.leaveGallery(itemIds);
    this.addToSource(itemIds.map((itemId) => this.items.get(itemId)));
  }

  async addSelectedInEagle() {
    const items = await eagle.item.getSelected();
    if (items.length) this.addToSource(items);
    else this.say('Select images in Eagle first, then click this again.');
  }

  /** Adds the images of the folders selected in Eagle once, subfolders included. */
  async addSelectedFolders() {
    const selected = await eagle.folder.getSelected();
    if (!selected.length) {
      this.say('Select a folder in Eagle first, then click this again.');
      return;
    }
    await this.whileBusy(async () => {
      this.folders = await listFolders(); // Folders may be new, and this list surely has the subfolders.
      const folders = selected.map(({ id }) => (this.folders.find(({ folder }) => folder.id === id) || {}).folder).filter(Boolean);
      const { items } = await loadFolderItems(folders, (finished, total) => this.say(`Loading folder ${finished} of ${total}…`));
      this.addToSource(items);
    });
  }

  /** Changes a dataset with fixed goals to calculated ones. */
  calculateGoals() {
    useAutomaticGoals(this.plan);
    this.planChanged(false);
    this.say('Goals are calculated now. The Settings tab has the numbers. Undo brings the old goals back.');
    this.draw();
  }

  // ---- Gathering: the search through the library ----

  /** Opens the search in Resource. */
  openGather() {
    this.openFromHere('resource');
    this.isGathering = true;
    this.draw();
  }

  /** Saves the tags to include or exclude. Returns false if nothing changed. */
  setSearchTags(fieldName, tags) {
    const settings = getSearchSettings(this.plan);
    if (tags.join() === settings[fieldName].join()) return false;
    this.remember();
    this.plan.search = { ...settings, [fieldName]: tags };
    // Without primary keywords, the search itself used the old tags.
    if (fieldName === 'includedTags' && !findGroup(this.plan, 'primary').keywords.length) this.candidates = null;
    this.save();
    this.updateUndo();
    return true;
  }

  /** Searches the whole library for the tags of the primary keywords, or without any for the first included tag. */
  async findCandidates() {
    const { keywords } = findGroup(this.plan, 'primary');
    const tags = keywords.length ? keywords.flatMap(getSearchTags) : getSearchSettings(this.plan).includedTags.slice(0, 1);
    if (!tags.length) {
      this.say('Add primary keywords or fill in "Include tags" first. The search needs a tag to look for.');
      return;
    }
    await this.whileBusy(async () => {
      await TagHints.load(); // For the warnings about missing tags.
      const found = await findItemsByTags(tags, (done, total) => this.say(`Searching tag ${done} of ${total}…`));
      for (const item of found) if (!this.items.has(item.id)) this.items.set(item.id, item);
      this.candidates = found.map((item) => item.id);
      this.classifySome(this.candidates);
      this.searchNumber++;
      this.clearSelection();
      this.say('');
    });
  }

  fitsFilter(itemId) {
    const { rowId, columnId } = this.findFilter || {};
    return [rowId, columnId].every((keywordId) => !keywordId || this.keywordsOf(itemId).has(keywordId));
  }

  /** Found images that are not in the dataset yet and fit the included and excluded tags, in Eagle's order. */
  foundIds() {
    const primaryIds = findGroup(this.plan, 'primary').keywords.map((keyword) => keyword.id);
    const settings = getSearchSettings(this.plan);
    const [included, excluded] = [settings.includedTags, settings.excludedTags].map((tags) => tags.map(normalizeTag));
    return (this.candidates || []).filter((itemId) => {
      if (this.statusOf(itemId) || !this.isUsable(itemId) || !this.fitsFilter(itemId)) return false;
      if (primaryIds.length && !primaryIds.some((keywordId) => this.keywordsOf(itemId).has(keywordId))) return false;
      const tags = new Set((this.items.get(itemId).tags || []).map(normalizeTag));
      return included.every((tag) => tags.has(tag)) && !excluded.some((tag) => tags.has(tag));
    });
  }

  /** Looks for images for one cell. */
  async findForCell(row, column) {
    this.findFilter = { rowId: row.id, columnId: column.id, label: this.getCellName(row, column) };
    this.openGather();
    if (!this.candidates) await this.findCandidates();
  }

  // ---- Discarded and trash bin ----

  /** Discarded: stays in Eagle, keeps its keywords and is only left out of this dataset. */
  discard(itemIds) {
    if (!itemIds.length) return;
    this.remember();
    this.leaveGallery(itemIds);
    this.setStatus(itemIds, 'skip');
    this.save();
    this.say(`${countText(itemIds.length, 'image')} discarded. Still in Eagle.`);
    this.draw();
  }

  /**
   * Trash bin: blocked in every dataset at once. The files go to Eagle's trash only after one
   * confirmation for the whole batch, because a plugin cannot restore from the trash.
   */
  blockForever(chosenIds) {
    const itemIds = chosenIds.filter((itemId) => !this.never[itemId]);
    if (!itemIds.length) {
      this.say('Already in the trash bin.');
      return;
    }
    this.remember();
    this.leaveGallery(itemIds);
    for (const itemId of itemIds) {
      this.never[itemId] = { library: eagle.library.name, name: this.items.get(itemId).name, state: 'waiting' };
    }
    this.counts = null;
    this.save(true);
    this.say(`${countText(itemIds.length, 'image')} in the trash bin and blocked in every dataset. Resource, Discard moves the files to Eagle's trash.`);
    this.draw();
  }

  /** Asks once, then moves all waiting images to Eagle's trash. */
  async trashWaitingImages() {
    const itemIds = this.waitingForTrashIds();
    if (!itemIds.length) return;
    const usedIn = (await PlanStorage.loadAll())
      .map((plan) => ({ name: plan.folderName, count: itemIds.filter((itemId) => plan.images[itemId] && plan.images[itemId].status === 'set').length }))
      .filter((use) => use.count);
    const answer = await eagle.dialog.showMessageBox({
      type: 'warning',
      title: "Move to Eagle's trash?",
      message: `Move ${countText(itemIds.length, 'image')} to Eagle's trash?`,
      detail: [
        ...usedIn.map((use) => `${use.count} of them are in the dataset "${use.name}".`),
        'Undo in this plugin cannot bring them back. You can restore them in Eagle until you empty its trash.',
      ].join('\n'),
      buttons: ['Cancel', 'Move to trash'],
      defaultId: 0,
      cancelId: 0,
    });
    if (answer.response !== 1) return;
    await this.whileBusy(async () => {
      const failed = [];
      for (const [index, itemId] of itemIds.entries()) {
        const entry = this.never[itemId];
        this.say(`Moving ${index + 1} of ${itemIds.length} to the trash…`);
        try {
          // The fingerprint recognizes copies after the file is gone.
          const [item] = await eagle.item.getByIds([itemId]);
          if (item && !entry.sha256) Object.assign(entry, await Fingerprint.ofFile(item.filePath));
          if (!(await moveItemToTrash(itemId))) throw new Error('Eagle refused');
          entry.state = 'trashed';
        } catch (error) {
          console.error(itemId, error);
          failed.push(entry.name);
        }
      }
      this.history = []; // Undo could otherwise pretend that trashed files are back.
      this.save(true);
      this.say(`${itemIds.length - failed.length} moved to Eagle's trash.${failed.length ? ` Not moved: ${failed.join(', ')}.` : ''}`);
    });
  }

  /** Moves images of the dataset, discarded ones or ones from the trash bin to Source data. A trashed file must be restored in Eagle first. */
  async moveToSource(itemIds) {
    const trashedIds = itemIds.filter((itemId) => this.never[itemId] && this.never[itemId].state === 'trashed');
    const restored = trashedIds.length ? (await loadItemsById(trashedIds)).filter((item) => item && !item.isDeleted) : [];
    restored.forEach((item) => this.items.set(item.id, item));
    const restoredIds = new Set(restored.map((item) => item.id));
    const movable = itemIds.filter((itemId) => !trashedIds.includes(itemId) || restoredIds.has(itemId));
    const goneCount = itemIds.length - movable.length;
    const goneNote = goneCount ? ` ${countText(goneCount, 'image')} must be restored from Eagle's trash first.` : '';
    if (movable.length) {
      this.remember();
      this.leaveGallery(movable);
      for (const itemId of movable) {
        delete this.never[itemId];
        // "checked" stops the copy check from discarding the image again.
        this.plan.images[itemId] = { status: 'source', checked: true };
      }
      this.classifySome(movable);
      this.counts = null;
      this.save(true);
    }
    this.say(`${countText(movable.length, 'image')} back in Source data.${goneNote}`);
    this.draw();
  }

  /**
   * Compares images with everything that went from the trash bin to Eagle's trash, in the background.
   * Identical files are discarded; look-alikes only get a warning.
   */
  async checkForRejectedCopies(itemIds) {
    const rejected = Object.values(this.never).filter((entry) => entry.sha256);
    if (!rejected.length) return;
    const { folderId } = this.plan;
    let copies = 0;
    let lookAlikes = 0;
    for (const itemId of itemIds) {
      const isOpen = () => this.plan && this.plan.folderId === folderId && this.plan.images[itemId];
      if (!isOpen() || this.plan.images[itemId].checked) continue;
      let fingerprint;
      try {
        fingerprint = await Fingerprint.ofFile(this.items.get(itemId).filePath);
      } catch (error) {
        console.warn('Could not check', itemId, error);
        continue;
      }
      if (!isOpen()) continue;
      const record = this.plan.images[itemId];
      const results = rejected.map((entry) => Fingerprint.compare(fingerprint, entry));
      record.checked = true;
      if (results.includes('same')) {
        record.status = 'skip';
        record.warning = 'Copy of an image you put into the trash bin';
        copies++;
      } else if (results.includes('similar')) {
        record.warning = 'Looks like an image you put into the trash bin';
        lookAlikes++;
      }
    }
    if (!copies && !lookAlikes) return;
    this.counts = null;
    this.save();
    this.say([
      copies ? `${copies} exact ${copies === 1 ? 'copy' : 'copies'} of images from the trash bin discarded.` : '',
      lookAlikes ? `${countText(lookAlikes, 'image')} marked with "!", because of a likeness to images from the trash bin.` : '',
    ].filter(Boolean).join(' '));
    this.draw();
  }

  /** Runs a long job while clicks are ignored, and shows its errors. */
  async whileBusy(job) {
    if (this.isBusy) return;
    this.isBusy = true;
    document.body.classList.add('busy');
    try {
      await job();
    } catch (error) {
      console.error(error);
      this.say(`Something went wrong: ${error.message}`);
    } finally {
      this.isBusy = false;
      document.body.classList.remove('busy');
      this.draw();
    }
  }
}
