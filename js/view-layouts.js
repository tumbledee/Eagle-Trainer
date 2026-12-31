/*
 * Layouts view: the Grid Layout tab, where grids are chosen, changed and added.
 */

const LayoutsView = {
  openId: '', // Layout whose settings are open

  /** Connects the buttons. Called once when the plugin opens. */
  start() {
    byId('addLayout').onclick = () => this.add();
    byId('restoreLayouts').onclick = () => {
      const added = addMissingBaseLayouts(app.plan);
      this.saveChange();
      app.say(added ? `${countText(added, 'grid')} added at the end.` : 'No base grid is missing.');
    };
  },

  /** Opens the tab with the settings of one layout. */
  open(view) {
    this.openId = view.id;
    app.openMode('layouts');
  },

  /** Adds a grid of the primary keywords by the first variation list. */
  add() {
    const { plan } = app;
    const columns = plan.groups.find((group) => group.tier === 'variation') || plan.groups[0];
    const view = createLayout({ rows: 'primary', columns: columns.id, name: 'New grid' });
    plan.views.unshift(view);
    this.openId = view.id;
    this.saveChange();
  },

  saveChange() {
    app.planChanged(false);
    this.draw();
  },

  /** Draws all layouts. */
  draw() {
    const { plan } = app;
    byId('layoutList').replaceChildren(...plan.views.map((view, index) => this.createCard(view, index)));
    const openCard = byId('layoutList').querySelector('details[open]');
    if (openCard) openCard.scrollIntoView({ block: 'nearest' });
  },

  /** Draws one layout: whether it is shown, and its settings. */
  createCard(view, index) {
    const { plan } = app;
    const countShown = (groupId, hidden) => activeKeywords(findGroup(plan, groupId)).filter((keyword) => !hidden.includes(keyword.id)).length;
    const size = `${countText(countShown(view.rows, view.hiddenRows), 'row')}, ${countText(countShown(view.columns, view.hiddenColumns), 'column')}`;
    const shownCheckbox = createCheckbox('Show', view.shown, (checked) => { view.shown = checked; this.saveChange(); });
    // The last shown grid stays, because the board needs one.
    shownCheckbox.firstChild.disabled = view.shown && plan.views.filter((other) => other.shown).length === 1;

    const nameInput = createNode('input', {
      type: 'text', value: view.name, placeholder: getLayoutName(plan, { ...view, name: '' }), title: 'Name of the grid',
      onchange: () => { view.name = nameInput.value.trim(); this.saveChange(); },
    });
    const removeButton = createConfirmButton('Remove grid', 'Click again to remove it with its goals', () => {
      plan.views = plan.views.filter((other) => other !== view);
      if (!plan.views.some((other) => other.shown)) plan.views[0].shown = true;
      this.saveChange();
    });
    removeButton.disabled = plan.views.length < 2;
    const moveUp = createNode('button', {
      type: 'button', className: 'quiet', textContent: '↑ Move up', disabled: index === 0,
      onclick: () => { plan.views.splice(index - 1, 2, view, plan.views[index - 1]); this.saveChange(); },
    });
    const swap = createNode('button', {
      type: 'button', textContent: '⇄ Swap', title: 'Swap rows and columns. Goals are kept',
      onclick: () => {
        [view.rows, view.columns] = [view.columns, view.rows];
        [view.hiddenRows, view.hiddenColumns] = [view.hiddenColumns, view.hiddenRows];
        this.saveChange();
      },
    });

    const details = createNode('details', { open: view.id === this.openId, className: 'groupCard' },
      createNode('summary', {}, `${getLayoutName(plan, view)} `, createNode('span', { className: 'muted', textContent: `${size}${view.shown ? '' : ', not shown'}` })),
      createNode('div', { className: 'toolbar' }, shownCheckbox, nameInput, moveUp, removeButton),
      createNode('div', { className: 'toolbar' },
        createNode('label', {}, 'Rows (y) ', this.createListSelect(view, 'rows')), swap,
        createNode('label', {}, 'Columns (x) ', this.createListSelect(view, 'columns')),
        createNode('label', {}, 'Badges ', this.createListSelect(view, 'badges'))),
      this.createChips(view));
    // Remembers the open card. Only one is open at a time.
    details.ontoggle = () => {
      if (details.open && this.openId !== view.id) {
        this.openId = view.id;
        for (const other of byId('layoutList').querySelectorAll('details[open]')) if (other !== details) other.open = false;
      } else if (!details.open && this.openId === view.id) {
        this.openId = '';
      }
    };
    return details;
  },

  /** Draws the list to choose where rows, columns or badges come from. */
  createListSelect(view, axis) {
    const { plan } = app;
    const select = createNode('select', {
      onchange: () => {
        view[axis] = select.value;
        if (axis === 'rows') view.hiddenRows = [];
        if (axis === 'columns') view.hiddenColumns = [];
        this.saveChange();
      },
    });
    const toOption = (group) => ({ value: group.id, name: group.name });
    const options = [
      { label: 'Your keywords', options: plan.groups.filter((group) => group.tier !== 'variation').map(toOption) },
      { label: 'Variation keywords', options: plan.groups.filter((group) => group.tier === 'variation').map(toOption) },
    ];
    fillSelect(select, axis === 'badges' ? [{ value: '', name: 'None' }, ...options] : options, view[axis]);
    return select;
  },

  /** Draws the keywords of both axes as buttons that hide or show them, below a checkbox for each heading. */
  createChips(view) {
    const createAxisChips = (title, groupId, fields) => {
      const group = findGroup(app.plan, groupId);
      const keywords = activeKeywords(group);
      const headings = getHeadings(group);
      const isHidden = (keyword) => view[fields[0]].includes(keyword.id);
      const setHidden = (changed, hide) => {
        const changedIds = changed.map((keyword) => keyword.id);
        for (const field of fields) view[field] = [...view[field].filter((keywordId) => !changedIds.includes(keywordId)), ...(hide ? changedIds : [])];
        this.saveChange();
      };
      const createButtons = (shown) => createNode('div', { className: 'chips' }, shown.map((keyword) => createNode('button', {
        type: 'button', className: isHidden(keyword) ? 'chip' : 'chip on', textContent: keyword.name, title: getKeywordHint(keyword),
        ariaPressed: String(!isHidden(keyword)), onclick: () => setHidden([keyword], !isHidden(keyword)),
      })));
      /** Draws a heading with a checkbox that switches all its keywords. A dash means that only some are shown. */
      const createHeading = ({ heading, keywords: ownKeywords }) => {
        const hiddenCount = ownKeywords.filter(isHidden).length;
        const checkbox = createCheckbox(heading ? heading.name : NO_HEADING_NAME, hiddenCount === 0, () => setHidden(ownKeywords, hiddenCount === 0));
        checkbox.firstChild.indeterminate = hiddenCount > 0 && hiddenCount < ownKeywords.length;
        checkbox.title = 'Show or hide all these keywords in this grid';
        return createNode('div', { className: 'chipGroup' }, checkbox, createButtons(ownKeywords));
      };
      const hint = headings.length ? 'click a keyword to hide or show it, or the box of a heading for all its keywords' : 'click a keyword to hide or show it';
      return [
        createNode('p', { className: 'muted', textContent: `${title}: ${hint}` }),
        ...(!keywords.length ? [createButton('No keywords yet. Add some', () => app.openMode('keywords'))]
          : !headings.length ? [createButtons(keywords)]
            : splitByHeading(keywords, headings).filter((part) => part.keywords.length).map(createHeading)),
      ];
    };
    // With the same keywords on both axes, one row of buttons changes both.
    const sameAxes = view.rows === view.columns && [...view.hiddenRows].sort().join() === [...view.hiddenColumns].sort().join();
    return createNode('div', {}, sameAxes
      ? createAxisChips('Rows and columns', view.rows, ['hiddenRows', 'hiddenColumns'])
      : [...createAxisChips('Rows', view.rows, ['hiddenRows']), ...createAxisChips('Columns', view.columns, ['hiddenColumns'])]);
  },
};
