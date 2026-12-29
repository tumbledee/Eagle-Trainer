/*
 * Board view: the grid of the confirmed images, the "What to get" list, and the list of
 * images behind a cell, row or column. The tag grid and the technical grid are further views of it.
 */

const PICTURES_PER_CELL = 5;
const GAPS_SHOWN = 40;
const CARDS_SHOWN = 300;
const IMPORTANCE_NAMES = ['Optional', 'Nice to have', 'Should have', 'Must have'];

/** Views of the Board that check images instead of counting keywords. */
const CHECK_VIEWS = [
  { id: 'tags', name: 'Tag grid', render: (app) => TagGridView.render(app) },
  { id: 'technical', name: 'Technical grid', render: (app) => TechnicalGridView.render(app) },
];

const BoardView = {
  render(app) {
    if (app.panel) return this.renderCellPanel(app);
    const checkView = CHECK_VIEWS.find((entry) => entry.id === app.checkViewId);
    const view = app.currentView();
    const tabs = app.shownViews().map((entry) => createButton(getLayoutName(app.plan, entry), () => {
      app.checkViewId = '';
      app.plan.openViewId = entry.id;
      app.save();
      app.draw();
    }, { className: entry === view && !checkView ? 'on' : '' }));
    tabs.push(createNode('span', { className: 'tabGap' }), ...CHECK_VIEWS.map(({ id, name }) => createButton(name, () => {
      app.checkViewId = id;
      app.draw();
    }, { className: checkView && checkView.id === id ? 'on' : '' })));
    if (checkView) return createNode('div', {}, createNode('div', { className: 'bar' }, tabs), checkView.render(app));
    const matrix = app.matrixOf(view);
    return createNode('div', {},
      createNode('div', { className: 'bar' }, tabs,
        createButton('Edit this grid', () => LayoutsView.open(view), { className: 'quiet' }),
        createNode('span', { className: 'spacer' }),
        createNode('span', { className: 'count', textContent: `${countText(matrix.total, 'image')} in the dataset, ${matrix.missingSlots} still needed here` })),
      createNode('div', { className: 'boardarea' }, this.renderGrid(app, view, matrix), this.renderNeeds(app, matrix)));
  },

  /** Draws the grid. The unclassified row and column only appear if they hold images. */
  renderGrid(app, view, matrix) {
    const emptyGroup = [view.rows, view.columns].map((groupId) => findGroup(app.plan, groupId)).find((group) => !activeKeywords(group).length);
    if (emptyGroup) {
      return createNode('div', { className: 'emptystate gridscroll' },
        createNode('h2', { textContent: `"${emptyGroup.name}" is empty` }),
        createNode('p', { className: 'hint', textContent: 'This grid fills itself as soon as there are keywords.' }),
        createButton('Add keywords', () => app.openMode('keywords'), { className: 'primary' }));
    }
    const isShown = (items) => (entry) => entry.id !== UNCLASSIFIED || items.get(entry.id).length > 0;
    const rows = matrix.rows.filter(isShown(matrix.rowItems));
    const columns = matrix.columns.filter(isShown(matrix.columnItems));
    const cells = new Map(matrix.cells.map((cell) => [`${cell.row.id}|${cell.column.id}`, cell]));
    const createHead = (entry, count, target, className) => createButton(entry.name, () => {
      app.panel = { kind: 'cell', ...target };
      app.draw();
    }, { className: `head ${className}`, title: `${countText(count, 'image')}. Click to see them` });

    const grid = createNode('div', { className: 'grid' }, createNode('span'),
      columns.map((column) => createHead(column, matrix.columnItems.get(column.id).length, { rowId: null, columnId: column.id }, 'columnhead')),
      rows.map((row) => [
        createHead(row, matrix.rowItems.get(row.id).length, { rowId: row.id, columnId: null }, 'rowhead'),
        ...columns.map((column) => this.renderCell(app, cells.get(`${row.id}|${column.id}`))),
      ]).flat());
    grid.style.setProperty('--columns', columns.length);
    const badges = matrix.cells[0].badges;
    return createNode('div', { className: 'gridscroll' }, grid,
      badges.length ? createNode('p', { className: 'hint', textContent: `Badges, dashed = missing: ${badges.map((badge) => `${badge.label} ${badge.name}`).join(' · ')}` }) : null);
  },

  /** Draws one cell: at most five pictures, then a slot for each missing image. */
  renderCell(app, cell) {
    const { row, column, goal, count, items } = cell;
    const isUnclassified = row.id === UNCLASSIFIED || column.id === UNCLASSIFIED;
    const missing = Math.max(0, goal.count - count);
    const slotCount = Math.min(missing, Math.max(1, PICTURES_PER_CELL - count));
    const label = goal.count ? `${count} of ${goal.count}${cell.status === 'tooMuch' ? ', too much' : ''}` : count || !isUnclassified ? `${count ? `${count}, ` : ''}${isUnclassified ? 'unsorted' : 'optional'}` : '';
    return createNode('button', {
      type: 'button',
      className: `cell${isUnclassified ? ' unclassified' : ''}`,
      ariaLabel: `${app.getCellName(row, column)}: ${label}`,
      onclick: () => {
        app.panel = { kind: 'cell', rowId: row.id, columnId: column.id };
        app.draw();
      },
    },
    createNode('span', { className: 'slots' },
      items.slice(0, PICTURES_PER_CELL).map((item) => createNode('span', { className: 'slot' }, createPicture(item))),
      Array.from({ length: slotCount }, () => createNode('span', { className: `slot ${cell.urgency}`, textContent: cell.urgency === 'first' ? '+' : '' }))),
    createNode('small', { className: missing ? 'low' : '', textContent: label }),
    cell.badges.length && (count || goal.count) ? createNode('span', { className: 'badges' }, cell.badges.map((badge) => createNode('span', {
      className: badge.count ? 'badge' : 'badge missing', textContent: badge.label, title: `${badge.name}: ${badge.count}`,
    }))) : null);
  },

  /** Draws one combined list over all shown grids, most urgent first. */
  renderNeeds(app, matrix) {
    const gaps = app.gaps();
    const isAloneGap = (gap) => gap.cell.row.id === gap.cell.column.id;
    const sections = [['first', 'Get first'], ['next', 'Get next'], ['later', 'Later']].map(([urgency, title]) => {
      const lines = gaps.filter((gap) => gap.urgency === urgency);
      if (!lines.length) return null;
      return createNode('details', { open: urgency !== 'later' || lines.length === gaps.length },
        createNode('summary', { textContent: `${title} (${lines.length})` }),
        lines.slice(0, GAPS_SHOWN).map((gap) => createNode('button', {
          type: 'button', className: 'need', title: `${getLayoutName(app.plan, gap.view)}. Click to find images`,
          onclick: () => app.runSafely(() => app.findForCell(gap.cell.row, isAloneGap(gap) ? gap.cell.row : gap.cell.column)),
        }, createNode('b', { textContent: gap.needed }), gap.label)),
        lines.length > GAPS_SHOWN ? createNode('p', { className: 'hint', textContent: `and ${lines.length - GAPS_SHOWN} more` }) : null);
    });
    const tooMuch = listTooMuch(matrix);
    return createNode('aside', { className: 'needs' },
      this.renderProgress(app),
      createNode('h2', { textContent: 'What to get' }),
      createNode('p', { className: 'hint', textContent: gaps.length ? 'From all grids. Click one to find images.' : 'Every goal is reached.' }),
      sections,
      tooMuch.length ? createNode('details', {}, createNode('summary', { textContent: `Too much in this grid (${tooMuch.length})` }),
        tooMuch.map((cell) => createNode('p', { className: 'hint', textContent: `${cell.count - cell.goal.count} over: ${app.getCellName(cell.row, cell.column)}` }))) : null,
      createNode('details', {}, createNode('summary', { textContent: 'Tag coverage' }),
        createNode('p', { className: 'hint', textContent: 'Dataset images with at least one keyword of the list. Low means keywords are missing, not images.' }),
        measureCoverage(app.plan, app.setItems(), app.classification).map(({ group, found, total }) => createNode('div', { className: 'coverage' },
          createNode('span', { textContent: group.name }), createNode('span', { textContent: `${found} of ${total}` }),
          createNode('progress', { max: total || 1, value: found })))));
  },

  /** Draws how many images each primary and secondary keyword has and needs. */
  renderProgress(app) {
    if (!app.plan.imagesPerKeyword) {
      return createNode('div', { className: 'progressBlock' }, createNode('h2', { textContent: 'Images per keyword' }),
        createNode('p', { className: 'hint', textContent: 'This dataset has fixed goals. They can be calculated from a number per keyword instead. Goals you set by hand stay.' }),
        createButton('Calculate goals', () => app.calculateGoals()));
    }
    const lines = app.keywordProgress();
    if (!lines.length) return null;
    const draw = ({ name, count, goal }) => createNode('div', { className: 'coverage' },
      createNode('span', { textContent: name }),
      createNode('span', { textContent: `${count} of ${goal}${count < goal ? `, ${goal - count} missing` : ''}` }),
      createNode('progress', { max: goal || 1, value: Math.min(count, goal || 1) }));
    const [primary, secondary] = ['primary', 'secondary'].map((tier) => lines.filter((line) => line.tier === tier));
    return createNode('div', { className: 'progressBlock' }, createNode('h2', { textContent: 'Images per keyword' }),
      primary.length ? createNode('p', { className: 'hint', textContent: `${countText(app.setItems().length, 'image')} of about ${countPlannedImages(app.plan)}` }) : null,
      primary.map(draw),
      secondary.length ? createNode('details', {}, createNode('summary', { textContent: `Secondary, less important (${secondary.length})` }), secondary.map(draw)) : null);
  },

  /** Draws a card with a picture and buttons below it. */
  createCard(item, name, note, ...buttons) {
    return createNode('div', { className: 'card' },
      createNode('span', { className: 'picture' }, item ? createPicture(item) : createNode('span', { className: 'noimage', textContent: name || 'Not in Eagle' })),
      createNode('small', { textContent: note }), buttons);
  },

  /** Draws the images of one cell, row or column, with the goal. */
  renderCellPanel(app) {
    const view = app.currentView();
    const matrix = app.matrixOf(view);
    const { rowId, columnId } = app.panel;
    const row = matrix.rows.find((entry) => entry.id === rowId);
    const column = matrix.columns.find((entry) => entry.id === columnId);
    const cell = matrix.cells.find((entry) => entry.row === row && entry.column === column);
    const items = cell ? cell.items : row ? matrix.rowItems.get(rowId) : column ? matrix.columnItems.get(columnId) : [];
    const hasKeywords = rowId !== UNCLASSIFIED && columnId !== UNCLASSIFIED;
    const close = () => { app.panel = null; app.draw(); };
    const describe = (item) => {
      const isSmall = app.sizeOf(item).level === 'tooSmall';
      return `${item.width} × ${item.height}${isSmall ? ', small' : ''}${item.star ? `, ${item.star}★` : ''}`;
    };
    return createNode('div', {},
      createNode('div', { className: 'bar' },
        createNode('h2', { textContent: cell ? app.getCellName(row, column) : (row || column || { name: 'Changed grid' }).name }),
        hasKeywords ? this.createGoalForm(app, view, matrix, cell) : null,
        createNode('span', { className: 'spacer' }),
        this.createAxisButtons(app, view, row, column, cell),
        cell && hasKeywords ? createButton('Find images', () => app.runSafely(() => app.findForCell(row, column))) : null,
        items.length ? createButton('Select in Eagle', () => app.runSafely(() => eagle.item.select(items.map((item) => item.id)))) : null,
        items.length ? createButton(`Sort ${countText(items.length, 'image')} again`, () => app.returnToSource(items.map((item) => item.id)), { title: 'Moves them back to Source data' }) : null,
        createButton('Close', close)),
      createNode('div', { className: 'cards' }, items.length
        ? items.slice(0, CARDS_SHOWN).map((item) => this.createCard(item, item.name, describe(item), createButton('Change', () => app.returnToSource([item.id]))))
        : createNode('p', { className: 'hint', textContent: 'No images yet.' })),
      items.length > CARDS_SHOWN ? createNode('p', { className: 'hint', textContent: `Showing ${CARDS_SHOWN} of ${items.length}.` }) : null);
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
