/*
 * Create view: the form for a new dataset, with a name, a preset, two blocks of keywords and
 * the variation lists.
 */

const CreateView = {
  draft: null,             // Dataset being created
  primary: null,           // KeywordEditor
  secondary: null,         // KeywordEditor
  primaryNote: null,       // Text above the primary keywords
  imageInputs: null,       // { primary, secondary }: fields for the images per keyword
  suggestedImages: null,   // Numbers the preset filled in
  totalNote: null,         // Text with the images of the whole dataset
  variations: null,        // VariationLists
  variationPlan: null,     // Unfinished plan that holds the variation lists and grids of own lists
  presetTexts: new Map(),  // Keywords the preset filled in, as text, to tell them from the user's own

  /** Connects the form. Called once when the plugin opens. */
  start() {
    this.primary = new KeywordEditor({ title: 'Primary keywords', hasHeadings: true, onChange: () => this.showDependent() });
    this.secondary = new KeywordEditor({ title: 'Secondary keywords', hasHeadings: true, onChange: () => this.showDependent() });
    KeywordEditor.link([this.primary, this.secondary]);
    this.primaryNote = createNode('p', { className: 'muted' });
    const createImageInput = () => createNode('input', { type: 'number', min: 0, max: MOST_IMAGES_PER_KEYWORD, className: 'goal', oninput: () => this.showDependent() });
    this.imageInputs = { primary: createImageInput(), secondary: createImageInput() };
    this.totalNote = createNode('span', { className: 'muted' });
    this.variations = new VariationLists({
      getPlan: () => this.variationPlan,
      // A list whose keywords are primary or secondary keywords already would only repeat them.
      isHidden: (group) => sharesKeywords(group, [...this.primary.keywords, ...this.secondary.keywords]),
    });
    const createBlock = (title, ...content) => createNode('section', { className: 'section' }, createNode('h2', { textContent: title }), content);
    const createImageLine = (tier, note) => createNode('div', { className: 'toolbar' }, createNode('label', { className: 'inline' }, `Images per ${tier} keyword`, this.imageInputs[tier]), note);
    byId('keywordEditors').replaceChildren(TagHints.createStatus(),
      createBlock('Primary keywords', this.primaryNote, createImageLine('primary', this.totalNote), this.primary.node),
      createBlock('Secondary keywords', createNode('p', { className: 'muted', textContent: 'Optional. Further keywords of your own, less important than the primary ones.' }),
        createImageLine('secondary', null), this.secondary.node),
      createBlock('Variation keywords', createNode('p', { className: 'muted', textContent: 'Circumstances that should vary. Click a keyword to switch it off if this dataset does not need it.' }), this.variations.node));
    fillSelect(byId('typeSelect'), DATASET_TYPES.map((type) => ({ value: type.id, name: type.name })));
    byId('typeSelect').onchange = () => this.applyPreset();
    byId('copySelect').onchange = () => this.showFields();
    byId('createPlan').onclick = () => app.runSafely(() => this.create());
    byId('cancelCreate').onclick = () => app.cancelDraft();
  },

  /** Shows the form for a new dataset. A redraw keeps what was typed. */
  open(draft) {
    if (this.draft === draft) return;
    this.draft = draft;
    TagHints.load(); // Tags may be new since the start.
    const { folder, name, subfolders } = draft;
    byId('createTitle').textContent = folder ? `Create dataset from "${folder.name}"` : 'Create new dataset';
    byId('nameRow').hidden = Boolean(folder);
    byId('datasetNameInput').value = name;
    fillSelect(byId('copySelect'), [{ value: '', name: 'Nothing, start new' }, ...app.plans.map((plan) => ({ value: plan.folderId, name: plan.folderName }))], '');
    byId('copyRow').hidden = !app.plans.length;
    byId('typeSelect').value = DATASET_TYPES[0].id;
    this.presetTexts = new Map();
    this.suggestedImages = null;
    this.variationPlan = {
      groups: [{ id: 'primary', tier: 'primary', keywords: [] }, ...KEYWORD_LIBRARY.map((group) => copyLibraryGroup(group.id))],
      views: [],
      assignments: {},
    };
    this.variations.openIds.clear();
    this.variations.nameInput.value = '';
    this.primary.setKeywords(subfolders.map((subfolder) => createSubfolderKeyword(subfolder)));
    this.secondary.setKeywords([]);
    this.primary.clearNew();
    this.secondary.clearNew();
    this.showFields();
    this.applyPreset();
  },

  /** A copied dataset brings its own preset and keywords, so those fields are not needed. */
  showFields() {
    byId('newPlanFields').hidden = Boolean(byId('copySelect').value);
  },

  /** Explains the preset and swaps its keywords. Subfolders and the user's own or changed keywords stay. */
  applyPreset() {
    const type = DATASET_TYPES.find((entry) => entry.id === byId('typeSelect').value);
    const hasSubfolders = this.draft.subfolders.length > 0;
    byId('typeDescription').textContent = type.description;
    if (!hasSubfolders) {
      const own = this.primary.keywords.filter((keyword) => this.presetTexts.get(keyword.id) !== JSON.stringify(keyword));
      const filled = (type.primaryLibrary ? copyLibraryGroup(type.primaryLibrary).keywords : [])
        .filter((keyword) => ![...own, ...this.secondary.keywords].some((other) => other.id === keyword.id));
      this.presetTexts = new Map(filled.map((keyword) => [keyword.id, JSON.stringify(keyword)]));
      this.primary.setKeywords([...filled, ...own], this.primary.headings);
    }
    this.primary.newInputs.name.placeholder = type.primaryExample ? `e.g. ${type.primaryExample}` : '';
    let source = '';
    if (hasSubfolders) source = ' Taken from the subfolders: images in a subfolder have its keyword automatically.';
    else if (type.primaryLibrary) source = ' Filled in by the preset. Remove what you do not need.';
    else if (type.id !== 'blank') source = ' Only you know these names, so the preset leaves them empty.';
    this.primaryNote.textContent = `What the LoRA should learn: ${type.primaryHint}.${source}`;
    this.suggestImages(type.id);
    this.showDependent();
  },

  /** Fills in the images per keyword for a preset. Numbers the user typed stay. */
  suggestImages(typeId) {
    const old = this.suggestedImages;
    this.suggestedImages = suggestImagesPerKeyword(typeId);
    for (const [tier, input] of Object.entries(this.imageInputs)) {
      if (!old || input.value === String(old[tier])) input.value = this.suggestedImages[tier];
    }
  },

  /** Reads the images per keyword from the form. */
  readImagesPerKeyword() {
    const read = (tier) => parseImagesPerKeyword(this.imageInputs[tier].value, this.suggestedImages[tier]);
    return { primary: read('primary'), secondary: read('secondary') };
  },

  /** Updates what depends on the primary keywords: the number of images and the variation lists. */
  showDependent() {
    const count = this.primary.keywords.length;
    const { primary } = this.readImagesPerKeyword();
    this.totalNote.textContent = count ? `${countText(count, 'keyword')} × ${primary} = about ${count * primary} images. A rule of thumb you can change.` : 'A rule of thumb you can change.';
    this.variations.draw();
  },

  /** Creates and saves the dataset, then opens it. A keyword that is typed but not added yet counts too. */
  async create() {
    const { folder } = this.draft;
    const name = folder ? folder.name : byId('datasetNameInput').value.trim();
    if (!name) {
      app.say('Give the dataset a name first.');
      byId('datasetNameInput').focus();
      return;
    }
    const target = { folderId: folder ? folder.id : createId('dataset'), folderName: name, noFolder: !folder, library: eagle.library.name };
    const source = app.plans.find((plan) => plan.folderId === byId('copySelect').value);
    if (!source && !(this.primary.addNew(false) && this.secondary.addNew(false))) return;
    const plan = source ? copyPlan(source, target) : createPlan({
      ...target,
      typeId: byId('typeSelect').value,
      primaryKeywords: this.primary.keywords,
      secondaryKeywords: this.secondary.keywords,
      primaryHeadings: this.primary.headings,
      secondaryHeadings: this.secondary.headings,
      imagesPerKeyword: this.readImagesPerKeyword(),
      variations: this.variationPlan,
    });
    byId('createPlan').disabled = true; // A second click must not create it twice.
    try {
      await app.createDataset(plan);
    } finally {
      byId('createPlan').disabled = false;
    }
  },
};
