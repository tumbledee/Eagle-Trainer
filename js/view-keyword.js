/*
 * Keyword view: opens from the Board with a click on a cell, row or column. On the left are the images
 * that have its keywords, on the right all other images of Source data and Dataset. Dragging an image to
 * the other side gives it the keywords or takes them away, and dragging it to the field below discards it.
 * It never searches in Eagle.
 */

const IMPORTANCE_NAMES = ['Optional', 'Nice to have', 'Should have', 'Must have'];

/** Creates one side of the keyword view: a gallery with a selection of its own. */
function createKeywordSide() {
  const gallery = new ImageGallery();
  const owner = { selection: new Set(), focusedId: '', selectionChanged: () => gallery.showSelection(app) };
  return { gallery, owner, element: null };
}

const KeywordView = {
  inside: createKeywordSide(),
  others: createKeywordSide(),
  discardField: null, // Element below both sides. Images dropped on it are discarded
  openPlace: '', // Cell, row or column that was drawn last
  filterLines: null, // Element with the buttons of the keyword field
  filterScroll: 0,

  render(app) {
    const view = app.currentView();
    const matrix = app.matrixOf(view);
    const { rowId, columnId } = app.panel;
    const row = matrix.rows.find((entry) => entry.id === rowId);
    const column = matrix.columns.find((entry) => entry.id === columnId);
    const cell = matrix.cells.find((entry) => entry.row === row && entry.column === column);
    const items = cell ? cell.items : row ? matrix.rowItems.get(rowId) : column ? matrix.columnItems.get(columnId) : [];
    // "Unclassified" is no keyword, so there is nothing to give or take away by dragging.
    const keywordIds = [...new Set([row, column].filter(Boolean).map((entry) => entry.id))];
    const hasKeywords = keywordIds.length > 0 && !keywordIds.includes(UNCLASSIFIED);

    const place = [app.plan.folderId, view.id, rowId, columnId].join('|');
    if (place !== this.openPlace) for (const { owner } of [this.inside, this.others]) owner.selection = new Set();
    this.openPlace = place;

    return createNode('div', { className: 'workspace' },
      this.renderBar(app, view, matrix, { row, column, cell, items, hasKeywords }),
      createNode('div', { className: `keywordArea${hasKeywords ? '' : ' single'}` },
        this.renderInside(app, place, items, hasKeywords ? keywordIds : []),
        hasKeywords ? this.renderOthers(app, place, items, keywordIds, this.findUnwantedIds(matrix, cell)) : null),
      this.renderDiscardField());
  },

  /** Draws the field below both sides that discards what is dropped on it. */
  renderDiscardField() {
    this.discardField = createNode('div', { className: 'discardField', textContent: 'Discarded: drop images here. They keep their keywords.' });
    return this.discardField;
  },

  /** The place to drop images on to discard them, for the galleries of both sides. */
  createDiscardDrop(app) {
    return { getTarget: () => this.discardField, run: (itemIds) => app.discard(itemIds) };
  },

  /** Call after the page was drawn. */
  restoreScroll() {
    this.inside.gallery.restoreScroll();
    this.others.gallery.restoreScroll();
    if (this.filterLines) this.filterLines.scrollTop = this.filterScroll;
  },

  /** Draws the bar at the top: back, the name, the goal and the actions for all images on the left. */
  renderBar(app, view, matrix, { row, column, cell, items, hasKeywords }) {
    return createNode('div', { className: 'bar' },
      createButton('← Back', () => { app.panel = null; app.draw(); }),
      createNode('h2', { textContent: app.getPanelName() }),
      hasKeywords ? this.createGoalForm(app, view, matrix, cell) : null,
      createNode('span', { className: 'spacer' }),
      this.createAxisButtons(app, view, row, column, cell),
      cell && hasKeywords ? createButton('Find images', () => app.runSafely(() => app.findForCell(row, column))) : null,
      items.length ? createButton('Select in Eagle', () => app.runSafely(() => eagle.item.select(items.map((item) => item.id)))) : null,
      items.length ? createButton(`Sort ${countText(items.length, 'image')} again`, () => app.returnToSource(items.map((item) => item.id)), { title: 'Moves them back to Source data' }) : null);
  },

  /** An "alone" cell only holds images without another keyword of its list, so a new image loses the others. */
  findUnwantedIds(matrix, cell) {
    if (!cell || cell.row.id !== cell.column.id) return [];
    const ids = new Set([...matrix.rows, ...matrix.columns].map((entry) => entry.id));
    return [...ids].filter((id) => id !== cell.row.id && id !== UNCLASSIFIED);
  },

  /** Draws the left side: the images that have the keywords. */
  renderInside(app, place, items, keywordIds) {
    const hasKeywords = keywordIds.length > 0;
    const discardDrop = this.createDiscardDrop(app);
    const takeOut = (itemIds) => app.takeOutOfKeywords(itemIds, keywordIds);
    const { area, bar } = this.inside.gallery.render(app, {
      place,
      owner: this.inside.owner,
      sections: [{ heading: null, entries: items.map((item) => this.describeImage(app, item, `${item.width} × ${item.height}${item.star ? `, ${item.star}★` : ''}`)) }],
      emptyText: hasKeywords ? 'No images yet. Drag some here from the right.' : 'No images.',
      actions: [{ text: 'Discarded', run: discardDrop.run }, ...(hasKeywords ? [{ text: 'Take out →', run: takeOut }] : [])],
      openImage: (itemId) => app.openImage(itemId, keywordIds),
      drag: [discardDrop, ...(hasKeywords ? [{ getTarget: () => this.others.element, run: takeOut }] : [])],
    });
    this.inside.element = createNode('section', { className: 'keywordSide' },
      createNode('div', { className: 'bar' }, createNode('h2', { textContent: `${hasKeywords ? 'In this keyword' : 'Images'}: ${items.length}` })), area, bar);
    return this.inside.element;
  },

  /** Draws the right side: all other images of Source data and Dataset that fit the filter. */
  renderOthers(app, place, insideItems, keywordIds, unwantedIds) {
    const filter = app.otherFilter;
    const insideIds = new Set(insideItems.map((item) => item.id));
    const { lists } = app.getCounts();
    const pools = [{ id: 'source', name: 'Source data' }, { id: 'set', name: 'Dataset' }]
      .map((pool) => ({ ...pool, items: lists[pool.id].filter((item) => !insideIds.has(item.id)) }));
    const openPools = pools.filter((pool) => filter[pool.id]);
    const keywordFilter = this.renderKeywordFilter(app, openPools.flatMap((pool) => pool.items));
    const primary = findGroup(app.plan, 'primary').keywords;
    const sections = openPools.map((pool) => ({ ...pool, items: pool.items.filter((item) => this.fitsFilter(app, item)) })).filter((pool) => pool.items.length)
      .map(({ name, items }, index) => ({
        heading: createNode('h2', { className: `sideHeading${index ? ' galleryHeading' : ''}`, textContent: `${name}: ${items.length}` }),
        entries: items.map((item) => this.describeImage(app, item, primary.filter((keyword) => app.keywordsOf(item.id).has(keyword.id)).map((keyword) => keyword.name).join(', '))),
      }));
    const discardDrop = this.createDiscardDrop(app);
    const moveIn = (itemIds) => app.moveIntoKeywords(itemIds, keywordIds, unwantedIds);
    const { area, bar } = this.others.gallery.render(app, {
      place: [place, filter.source, filter.set, filter.unsorted, ...filter.keywordIds].join('|'), // Another filter starts at the top.
      owner: this.others.owner,
      sections,
      emptyText: openPools.length ? 'No other images fit.' : 'Switch on Source data or Dataset above.',
      actions: [{ text: '← Put in', run: moveIn }, { text: 'Discarded', run: discardDrop.run }],
      openImage: (itemId) => app.openImage(itemId, []),
      drag: [discardDrop, { getTarget: () => this.inside.element, run: moveIn }],
    });
    this.others.element = createNode('section', { className: 'keywordSide' },
      createNode('div', { className: 'bar' },
        createNode('h2', { textContent: `Other images: ${sections.reduce((sum, section) => sum + section.entries.length, 0)}` }),
        pools.map((pool) => createButton(`${pool.name} ${pool.items.length}`, () => {
          filter[pool.id] = !filter[pool.id];
          app.draw();
        }, { className: filter[pool.id] ? 'on' : '', ariaPressed: String(filter[pool.id]), title: filter[pool.id] ? 'Click to hide them' : 'Click to show them' }))),
      keywordFilter, area, bar);
    return this.others.element;
  },

  /** Tells whether an image has one of the chosen keywords, or none at all if "Unsorted" is chosen. Without a choice all fit. */
  fitsFilter(app, item) {
    const { unsorted, keywordIds } = app.otherFilter;
    if (!unsorted && !keywordIds.size) return true;
    const existing = app.keywordsOf(item.id);
    return (unsorted && !existing.size) || [...keywordIds].some((id) => existing.has(id));
  },

  /** Draws the keyword field that folds out. Keywords without any image are left out. */
  renderKeywordFilter(app, items) {
    const filter = app.otherFilter;
    const groups = app.plan.groups.map((group) => ({ name: group.name, keywords: activeKeywords(group) }));
    const keywords = groups.flatMap((group) => group.keywords);
    const activeIds = new Set(keywords.map((keyword) => keyword.id));
    for (const id of filter.keywordIds) if (!activeIds.has(id)) filter.keywordIds.delete(id); // Deleted or switched off meanwhile.

    const counts = new Map();
    let unsortedCount = 0;
    for (const item of items) {
      const existing = app.keywordsOf(item.id);
      if (!existing.size) unsortedCount++;
      for (const id of existing) counts.set(id, (counts.get(id) || 0) + 1);
    }
    /** Makes a button that changes the choice. */
    const createToggle = (name, count, isOn, change, title = '') => createButton([name, count === null ? null : createNode('small', { textContent: count })].filter(Boolean),
      () => { change(); app.draw(); }, { className: `listtab${isOn ? ' on' : ''}`, ariaPressed: String(isOn), title });
    const toggleKeyword = (id) => { if (!filter.keywordIds.delete(id)) filter.keywordIds.add(id); };

    const chosenNames = [filter.unsorted ? 'Unsorted' : '', ...keywords.filter((keyword) => filter.keywordIds.has(keyword.id)).map((keyword) => keyword.name)].filter(Boolean);
    const lines = groups.map((group) => {
      const shown = group.keywords.filter((keyword) => counts.has(keyword.id) || filter.keywordIds.has(keyword.id));
      return shown.length ? createNode('div', { className: 'filterLine' }, createNode('span', { className: 'hint', textContent: group.name }),
        shown.map((keyword) => createToggle(keyword.name, counts.get(keyword.id) || 0, filter.keywordIds.has(keyword.id), () => toggleKeyword(keyword.id), getKeywordHint(keyword)))) : null;
    });
    this.filterLines = createNode('div', { className: 'filterLines', onscroll: (event) => { if (event.target.isConnected) this.filterScroll = event.target.scrollTop; } },
      createNode('div', { className: 'filterLine' },
        createToggle('All', null, !chosenNames.length, () => { filter.unsorted = false; filter.keywordIds.clear(); }),
        createToggle('Unsorted', unsortedCount, filter.unsorted, () => { filter.unsorted = !filter.unsorted; })),
      lines.filter(Boolean));
    const details = createNode('details', { className: 'keywordFilter', open: filter.isOpen },
      createNode('summary', { textContent: `Keywords: ${chosenNames.join(', ') || 'all'}` }),
      this.filterLines);
    details.addEventListener('toggle', () => { filter.isOpen = details.open; });
    return details;
  },

  /** Describes an image for a gallery. Only the size is checked here. */
  describeImage(app, item, note) {
    const record = app.plan.images[item.id];
    return { id: item.id, item, name: item.name, note, warning: record ? record.warning : '', issues: app.sizeIssuesOf(item) };
  },

  /** Buttons to leave out a variation keyword, for the list behind a row or column. */
  createAxisButtons(app, view, row, column, cell) {
    const entry = row || column;
    const group = entry && findGroup(app.plan, row ? view.rows : view.columns);
    if (cell || !entry || entry.id === UNCLASSIFIED || group.tier !== 'variation') return null;
    return [
      createButton('Hide in this grid', () => app.hideInGrid(view, entry.id, row ? 'hiddenRows' : 'hiddenColumns')),
      createButton('Switch off in this dataset', () => app.switchOffKeyword(entry.id), { title: 'No goals, no button for sorting, no caption word. The Keywords tab switches it on again' }),
    ];
  },

  /** Draws the goal of a cell. For a row or column it sets the goal of every cell in it. */
  createGoalForm(app, view, matrix, cell) {
    const { rowId, columnId } = app.panel;
    const [count, importance] = cell ? [cell.goal.count, cell.goal.importance] : view.goal;
    // Cells of a row can have different automatic goals, so no number is shown for all of them.
    const isMixed = !cell && Boolean(app.plan.imagesPerKeyword);
    const input = createNode('input', { type: 'number', min: 0, max: 999, value: isMixed ? '' : count, placeholder: 'auto', className: 'goal' });
    const select = createNode('select');
    fillSelect(select, IMPORTANCE_NAMES.map((name, value) => ({ value, name })), importance);
    const cells = matrix.cells.filter((entry) => {
      const inScope = (!rowId || entry.row.id === rowId) && (!columnId || entry.column.id === columnId);
      // "Alone" cells have another meaning, so they only change when chosen themselves.
      const isAlone = entry.row.id === entry.column.id && !cell;
      const hasKeywords = entry.row.id !== UNCLASSIFIED && entry.column.id !== UNCLASSIFIED;
      return inScope && hasKeywords && !isAlone;
    });
    /** Saves a change of the goals. change(key, entry) runs for each cell. */
    const save = (change, message) => {
      app.remember();
      for (const entry of cells) change(cellKey(entry.row.id, entry.column.id), entry);
      app.counts = null;
      app.save();
      app.say(message);
      app.draw();
    };
    const apply = () => {
      const typed = input.value === '' ? null : Math.max(0, Math.round(Number(input.value) || 0));
      save((key, entry) => {
        // Without a number, every cell keeps its own and only the importance changes.
        const goalCount = typed === null ? entry.goal.count : typed;
        // A number above zero means the goal is wanted, even if the cell was optional before.
        view.cellGoals[key] = [goalCount, goalCount ? Number(select.value) || 2 : 0];
      }, typed === 0 ? 'Saved as optional.' : 'Goal saved.');
    };
    const isByHand = app.plan.imagesPerKeyword && cells.some((entry) => view.cellGoals[cellKey(entry.row.id, entry.column.id)]);
    const backButton = isByHand ? createButton('Back to automatic', () => save((key) => { delete view.cellGoals[key]; }, 'The goal is calculated again.')) : null;
    input.onchange = apply;
    select.onchange = () => {
      if (select.value === '0') input.value = 0;
      else if (input.value === '0') input.value = view.goal[0] || 1;
      apply();
    };
    return [createNode('label', { className: 'inline' }, cell ? 'Goal' : 'Goal of every cell', input, select), backButton];
  },
};
