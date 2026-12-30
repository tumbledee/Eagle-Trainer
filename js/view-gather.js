/*
 * Gather view: the only place that searches the library or brings in images. It opens from Resource and the Board.
 * On the left are the tags of the primary keywords, on the right the tags to include and exclude,
 * the buttons that add images directly, and the search button. Results keep the order Eagle returns.
 */

const GatherView = {
  hidesKeywordTags: localStorage.getItem('hidesKeywordTags') === 'yes', // The list on the left is folded up
  results: null, // Element below the search; redrawn alone when an included or excluded tag changes

  render(app) {
    this.results = createNode('div', { className: 'results' });
    this.drawResults(app);
    const searchPanel = createNode('div', { className: 'searchPanel' });
    searchPanel.append(this.renderKeywordTags(app, searchPanel), this.renderSearchForm(app));
    return createNode('div', { className: 'workspace' },
      createNode('div', { className: 'bar' }, createButton(`← Back to ${app.returnPlace ? app.returnPlace.name : 'Resource'}`, () => app.goBack()),
        createNode('span', { className: 'hint', textContent: 'Searches your entire Eagle library. Nothing is moved in Eagle.' })),
      searchPanel,
      this.results);
  },

  /**
   * Lists the tags of the primary keywords, and marks tags that no image has.
   * A click on the heading folds the list up, which leaves more room for the images.
   */
  renderKeywordTags(app, searchPanel) {
    const { keywords } = findGroup(app.plan, 'primary');
    const hasTagList = TagHints.tags.size > 0;
    const describeTag = (tag) => {
      if (!hasTagList) return createNode('span', { className: 'searchTag', textContent: tag });
      const isUnknown = TagHints.findUnknown([tag]).length > 0;
      return createNode('span', { className: `searchTag${isUnknown ? ' missing' : ''}` }, tag,
        createNode('small', { textContent: isUnknown ? 'not in your library' : TagHints.countOf(tag) || '' }));
    };
    const unknownCount = hasTagList ? TagHints.findUnknown([...new Set(keywords.flatMap(getSearchTags))]).length : 0;
    const hint = createNode('span', { className: 'hint' });
    const foldButton = createButton('', () => {
      this.hidesKeywordTags = !this.hidesKeywordTags;
      localStorage.setItem('hidesKeywordTags', this.hidesKeywordTags ? 'yes' : 'no');
      showFolded();
    }, { className: 'foldButton' });
    /** Only changes the look, so typed tags, the results and the selection stay. */
    const showFolded = () => {
      const isFolded = this.hidesKeywordTags;
      searchPanel.classList.toggle('folded', isFolded);
      foldButton.textContent = `${isFolded ? '▸' : '▾'} Tags from Keywords`;
      foldButton.title = isFolded ? 'Show the tags' : 'Hide the tags, for more room for the images';
      foldButton.ariaExpanded = String(!isFolded);
      if (!keywords.length) hint.textContent = '';
      else if (!isFolded) hint.textContent = 'One of these is enough to find an image';
      else hint.textContent = `${countText(keywords.length, 'keyword')}${unknownCount ? `, ${countText(unknownCount, 'tag')} not in your library` : ''}`;
    };
    showFolded();
    return createNode('section', { className: 'searchTags' },
      createNode('div', { className: 'bar' }, createNode('h2', {}, foldButton), hint,
        createNode('span', { className: 'spacer' }),
        createButton(keywords.length ? 'Change tags' : 'Add primary keywords', () => app.openMode('keywords'), { className: 'quiet' })),
      hasTagList ? null : createNode('p', { className: 'unknown', textContent: `Cannot check which tags exist. ${TagHints.status}` }),
      createNode('div', { className: 'searchLines' }, keywords.length
        ? keywords.map((keyword) => createNode('div', { className: 'searchLine' }, createNode('b', { textContent: keyword.name }), createNode('span', {}, getSearchTags(keyword).map(describeTag))))
        : createNode('p', { className: 'hint', textContent: 'No primary keywords yet. You can still search with "Include tags".' })));
  },

  /** Draws the two tag fields, the buttons that add images directly, and the search button. */
  renderSearchForm(app) {
    return createNode('section', { className: 'searchForm' },
      this.createTagField(app, 'includedTags', 'Include tags', 'every result has all of them'),
      this.createTagField(app, 'excludedTags', 'Exclude tags', 'no result has any of them'),
      createNode('div', { className: 'searchButtons' },
        createButton('Add images from selected folder', () => app.runSafely(() => app.addSelectedFolders()), { title: 'The folder selected in Eagle, with its subfolders. Adds its images once' }),
        createButton('Add images selected in Eagle', () => app.runSafely(() => app.addSelectedInEagle())),
        createButton(getSourceFolders(app.plan).length ? `Linked folders (${getSourceFolders(app.plan).length})` : 'Linked folders', () => FoldersView.open(app), { title: 'Folders whose images always appear in Source data' })),
      createNode('div', { className: 'searchStart' },
        createButton('Search', () => app.runSafely(() => app.findCandidates()), { className: 'primary searchButton' })));
  },

  /** Creates a field for tags. A change applies to the results at once; Enter also searches. */
  createTagField(app, fieldName, label, hint) {
    const unknownNote = createNode('small', { className: 'unknown' });
    const showUnknown = () => {
      const unknown = TagHints.findUnknown(getSearchSettings(app.plan)[fieldName]);
      unknownNote.textContent = unknown.length ? `Not in your library: ${unknown.join(', ')}` : '';
    };
    const commit = () => {
      if (!app.setSearchTags(fieldName, parseTagList(input.value))) return;
      showUnknown();
      this.drawResults(app);
    };
    const input = createNode('input', { type: 'text', value: getSearchSettings(app.plan)[fieldName].join(', '), placeholder: hint, onchange: commit });
    TagHints.connect(input); // Comes first, so Enter on a suggestion takes it instead of searching.
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      commit();
      TagHints.hide();
      app.runSafely(() => app.findCandidates());
    });
    showUnknown();
    return createNode('label', { className: 'tagField' }, createNode('span', { textContent: label }), createNode('span', {}, input, unknownNote));
  },

  /** Draws the found images and the bar below them. */
  drawResults(app) {
    if (!app.candidates) {
      app.clearSelection();
      this.results.replaceChildren(this.createFilterNote(app), createNode('p', { className: 'hint', textContent: 'Click "Search" to find images. Images that are already in this dataset are left out.' }));
      return;
    }
    const itemIds = app.foundIds();
    const primary = findGroup(app.plan, 'primary').keywords;
    const { area, bar } = Gallery.render(app, {
      place: `${app.plan.folderId}|gather|${app.searchNumber}`,
      sections: [{ heading: null, entries: itemIds.map((itemId) => this.describeImage(app, itemId, primary)) }],
      emptyText: app.findFilter ? 'No new image has both keywords. Images without the right tags cannot be found here.' : 'No new images fit. Check the tags on the left and the two fields on the right.',
      actions: [
        { text: 'Add to source data', className: 'primary', run: (chosen) => app.addFoundToSource(chosen) },
        { text: 'Discarded', run: (chosen) => app.discard(chosen) },
        { text: 'Trash bin', className: 'danger', run: (chosen) => app.blockForever(chosen) },
      ],
    });
    this.results.replaceChildren(this.createFilterNote(app, `${itemIds.length} found`), area, bar);
    Gallery.restoreScroll();
  },

  /** Shows the number of results, and the keyword pair if the search was opened from the Board. */
  createFilterNote(app, text = '') {
    return createNode('div', { className: 'bar' }, createNode('span', { className: 'count', textContent: text }),
      app.findFilter ? createButton(`Only ${app.findFilter.label} ✕`, () => { app.findFilter = null; app.draw(); }, { title: 'Show all again' }) : null);
  },

  /** Describes a found image: its primary keywords below it, and for the popup the tags it was found by. */
  describeImage(app, itemId, primary) {
    const item = app.items.get(itemId);
    const keywords = primary.filter((keyword) => app.keywordsOf(itemId).has(keyword.id));
    const searched = new Set([...keywords.flatMap(getSearchTags), ...getSearchSettings(app.plan).includedTags].map(normalizeTag));
    const foundBy = (item.tags || []).filter((tag) => searched.has(normalizeTag(tag)));
    return { id: itemId, item, name: item.name, note: keywords.map((keyword) => keyword.name).join(', '), title: `Found by tag: ${foundBy.join(', ')}`, issues: app.issuesOf(item) };
  },
};
