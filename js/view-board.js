/*
 * Board view: the grid of the confirmed images and the "What to get" list. A click on a cell, row or
 * column opens the keyword view (view-keyword.js). The tag grid and the technical grid are further views.
 */

const PICTURES_PER_BOX = 4;
const GAPS_SHOWN = 40;

/** Views of the Board that check images instead of counting keywords. */
const CHECK_VIEWS = [
  { id: 'tags', name: 'Tag grid', render: (app) => TagGridView.render(app) },
  { id: 'technical', name: 'Technical grid', render: (app) => TechnicalGridView.render(app) },
];

const BoardView = {
  render(app) {
    if (app.panel) return KeywordView.render(app);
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
      this.renderHeadingChoices(app, view, matrix),
      createNode('div', { className: 'boardarea' }, this.renderGrid(app, view, matrix), this.renderNeeds(app, matrix)));
  },

  /**
   * Finds the headings to choose from for a list: those with keywords in this grid. "chosen" is the heading
   * the user picked, or undefined if all keywords are shown.
   */
  findHeadings(app, groupId, entries) {
    const group = findGroup(app.plan, groupId);
    const shownIds = new Set(entries.map((entry) => entry.id));
    const headings = getHeadings(group).filter((heading) => group.keywords.some((keyword) => keyword.headingId === heading.id && shownIds.has(keyword.id)));
    return { group, headings, chosen: headings.find((heading) => heading.id === app.chosenHeadings[groupId]) };
  },

  /** Draws the headings of the rows and columns as buttons. A click shows only the keywords of that heading. */
  renderHeadingChoices(app, view, matrix) {
    const lists = [this.findHeadings(app, view.rows, matrix.rows)];
    if (view.columns !== view.rows) lists.push(this.findHeadings(app, view.columns, matrix.columns));
    return lists.filter(({ headings }) => headings.length).map(({ group, headings, chosen }) => {
      const createChoice = (name, headingId, isOn, title) => createButton(name, () => {
        app.chosenHeadings[group.id] = headingId;
        app.draw();
      }, { className: `listtab${isOn ? ' on' : ''}`, ariaPressed: String(isOn), title });
      return createNode('div', { className: 'bar headingBar' }, createNode('span', { className: 'hint', textContent: group.name }),
        createChoice('All', '', !chosen, 'Show all keywords'),
        headings.map((heading) => createChoice(heading.name, heading.id, heading === chosen, 'Show only these keywords in the grid')));
    });
  },

  /** Draws the grid. The unclassified row and column only appear if they hold images and no heading is chosen. */
  renderGrid(app, view, matrix) {
    const emptyGroup = [view.rows, view.columns].map((groupId) => findGroup(app.plan, groupId)).find((group) => !activeKeywords(group).length);
    if (emptyGroup) {
      return createNode('div', { className: 'emptystate gridscroll' },
        createNode('h2', { textContent: `"${emptyGroup.name}" is empty` }),
        createNode('p', { className: 'hint', textContent: 'This grid fills itself as soon as there are keywords.' }),
        createButton('Add keywords', () => app.openMode('keywords'), { className: 'primary' }));
    }
    const listShown = (groupId, entries, items) => {
      const { group, chosen } = this.findHeadings(app, groupId, entries);
      if (!chosen) return entries.filter((entry) => entry.id !== UNCLASSIFIED || items.get(entry.id).length > 0);
      const chosenIds = new Set(group.keywords.filter((keyword) => keyword.headingId === chosen.id).map((keyword) => keyword.id));
      return entries.filter((entry) => chosenIds.has(entry.id));
    };
    const rows = listShown(view.rows, matrix.rows, matrix.rowItems);
    const columns = listShown(view.columns, matrix.columns, matrix.columnItems);
    const cells = new Map(matrix.cells.map((cell) => [`${cell.row.id}|${cell.column.id}`, cell]));
    const grid = createNode('div', { className: 'grid' }, createNode('span'),
      columns.map((column) => this.renderHead(app, view, matrix, null, column)),
      rows.map((row) => [
        this.renderHead(app, view, matrix, row, null),
        ...columns.map((column) => this.renderCell(app, cells.get(`${row.id}|${column.id}`))),
      ]).flat());
    grid.style.setProperty('--columns', columns.length);
    const badges = matrix.cells[0].badges;
    return createNode('div', { className: 'gridscroll' }, grid,
      badges.length ? createNode('p', { className: 'hint', textContent: `Badges, dashed = missing: ${badges.map((badge) => `${badge.label} ${badge.name}`).join(' · ')}` }) : null);
  },

  /** Draws the heading of a row or column with its number of images. Orange if the keyword has none or too many. */
  renderHead(app, view, matrix, row, column) {
    const entry = row || column;
    const count = (row ? matrix.rowItems : matrix.columnItems).get(entry.id).length;
    const goal = this.getKeywordGoal(app, view, matrix, row, column);
    const status = entry.id === UNCLASSIFIED ? '' : rateKeyword(count, goal);
    const countNote = `${goal ? `${count} of ${goal}` : count}${status === 'tooMuch' ? ', too many' : ''}`;
    return createButton([entry.name, createNode('small', { textContent: countNote })], () => {
      app.panel = { kind: 'cell', rowId: row && row.id, columnId: column && column.id };
      app.draw();
    }, { className: `head ${row ? 'rowhead' : 'columnhead'}${status === 'missing' || status === 'tooMuch' ? ' problem' : ''}`, title: getKeywordHint(findKeyword(app.plan, entry.id) || {}, 'Click to see and change its images') });
  },

  /**
   * How many images a keyword should have: the number per keyword of the Settings tab. Variation keywords,
   * and all keywords of plans with fixed goals, need as many as the cells of their row or column together.
   */
  getKeywordGoal(app, view, matrix, row, column) {
    const { tier } = findGroup(app.plan, row ? view.rows : view.columns);
    if (app.plan.imagesPerKeyword && tier !== 'variation') return app.plan.imagesPerKeyword[tier];
    return matrix.cells.filter((cell) => (row ? cell.row === row : cell.column === column)).reduce((sum, cell) => sum + cell.goal.count, 0);
  },

  /** Draws one cell: up to four pictures that fill it, with the number of images on top of them. */
  renderCell(app, cell) {
    const { row, column, goal, count, items } = cell;
    const isUnclassified = row.id === UNCLASSIFIED || column.id === UNCLASSIFIED;
    const missing = Math.max(0, goal.count - count);
    const pictures = items.slice(0, PICTURES_PER_BOX);
    const label = goal.count ? `${count} of ${goal.count}${cell.status === 'tooMuch' ? ', too many' : ''}` : count || !isUnclassified ? `${count ? `${count}, ` : ''}${isUnclassified ? 'unsorted' : 'optional'}` : '';
    return createNode('button', {
      type: 'button',
      className: `cell box${isUnclassified ? ' unclassified' : ''}${cell.status === 'tooMuch' ? ' problem' : ''}`,
      ariaLabel: `${app.getCellName(row, column)}: ${label}`,
      onclick: () => {
        app.panel = { kind: 'cell', rowId: row.id, columnId: column.id };
        app.draw();
      },
    },
    createNode('span', { className: `pictures count${pictures.length}${pictures.length ? '' : ` ${cell.urgency}`}` },
      pictures.map(createPicture),
      createNode('small', { className: missing ? 'low' : '', textContent: label })),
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
      tooMuch.length ? createNode('details', {}, createNode('summary', { textContent: `Too many in this grid (${tooMuch.length})` }),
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
};
