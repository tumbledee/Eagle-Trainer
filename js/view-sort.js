/*
 * Sort view: the panel on the right in Resource, with one large image and a button for each keyword.
 * The buttons apply to all selected images. The variation lists are tabs; a list is greyed out once
 * the image has a keyword from it.
 */

const SortView = {
  largeImage: null,

  /** The variation lists, those used in shown grids first. */
  getVariationLists(app) {
    const usedIds = new Set(app.shownViews().flatMap((view) => [view.rows, view.columns]));
    const lists = app.plan.groups.filter((group) => group.tier === 'variation' && activeKeywords(group).length);
    return [...lists.filter((group) => usedIds.has(group.id)), ...lists.filter((group) => !usedIds.has(group.id))];
  },

  /** The variation list whose keywords are shown. */
  getOpenList(app) {
    const lists = this.getVariationLists(app);
    return lists.find((group) => group.id === app.variationListId) || lists[0];
  },

  /** Tells whether every selected image already has a keyword of the list. */
  isListUsed(app, group) {
    return [...app.selection].every((itemId) => activeKeywords(group).some((keyword) => app.keywordsOf(itemId).has(keyword.id)));
  },

  /** Draws the content of the panel, as a list of elements. Discarded images only have the picture. */
  render(app) {
    if (!app.selection.size) {
      return [createNode('div', { className: 'emptystate' },
        createNode('h2', { textContent: 'No image selected' }),
        createNode('p', { className: 'hint', textContent: 'Click an image to see it here and choose its keywords. Double click selects only that image.' }))];
    }
    const record = app.plan.images[app.focusedId];
    const picture = [createNode('div', { className: 'large' }, this.getLargeImage(app)),
      record && record.warning ? createNode('p', { className: 'warning', textContent: record.warning }) : null].filter(Boolean);
    if (app.category === 'skip') return picture;
    const focused = app.items.get(app.focusedId);
    if (focused) picture.push(...app.issuesOf(focused).map((issue) => createNode('p', { className: 'issueText', textContent: issue.text })));
    const gaps = app.gaps();
    const fills = app.category === 'source' ? gaps.filter((gap) => fillsGap(gap, app.keywordsOf(app.focusedId))) : [];
    let status = [];
    if (app.selection.size > 1) status = [createNode('b', { textContent: `${app.selection.size} images selected. ` }), 'Every button applies to all of them.'];
    else if (fills.length) status = ['Fills ', createNode('b', { textContent: countText(fills.length, 'gap') }), `: ${fills.slice(0, 6).map((gap) => gap.label).join(', ')}${fills.length > 6 ? '…' : ''}`];
    else if (app.category === 'source') status = ['Fills no gap yet'];
    return [...picture, createNode('p', { className: 'fills' }, status),
      createNode('div', { className: 'keywordPanel' },
        createNode('div', { className: 'actions' }, createButton('Same as last', () => app.repeatLastKeywords(), { title: 'Adds the keywords of the image you added last' })),
        createNode('p', { className: 'hint automatic', textContent: 'Dashed keywords were assigned automatically, from Eagle tags or a subfolder. Click to change them.' }),
        ['primary', 'secondary'].map((tier) => this.renderOwnKeywords(app, tier, gaps)),
        this.renderVariations(app, gaps))];
  },

  /** Draws the primary or secondary keywords under their headings. */
  renderOwnKeywords(app, tier, gaps) {
    const group = findGroup(app.plan, tier);
    if (!group.keywords.length && tier === 'secondary') return null;
    return createNode('section', { className: 'group' }, createNode('h2', { textContent: group.name }),
      group.keywords.length
        ? splitByHeading(group.keywords, getHeadings(group)).filter(({ keywords }) => keywords.length).map(({ heading, keywords }) => {
          const chips = createNode('div', { className: 'chips' }, keywords.map((keyword) => this.renderChip(app, keyword, gaps)));
          return getHeadings(group).length ? createNode('div', { className: 'chipGroup' }, createNode('h3', { textContent: heading ? heading.name : NO_HEADING_NAME }), chips) : chips;
        })
        : createButton('Add primary keywords', () => app.openMode('keywords')));
  },

  /** Draws the variation lists as tabs that also show what was found, and the keywords of the open one. Greyed lists still work. */
  renderVariations(app, gaps) {
    const lists = this.getVariationLists(app);
    const openList = this.getOpenList(app);
    if (!openList) return null;
    const tabs = lists.map((group) => {
      const found = activeKeywords(group).filter((keyword) => [...app.selection].every((itemId) => app.keywordsOf(itemId).has(keyword.id)));
      return createNode('button', {
        type: 'button', className: `listtab${group === openList ? ' on' : ''}${this.isListUsed(app, group) ? ' used' : ''}`,
        title: this.isListUsed(app, group) ? 'Already used. Click to change it or add another keyword' : '',
        onclick: () => { app.variationListId = group.id; app.draw(); },
      }, group.name, found.length ? createNode('small', { textContent: found.map((keyword) => keyword.name).join(', ') }) : null);
    });
    return createNode('section', { className: 'group' },
      createNode('h2', { textContent: 'Variation keywords' }),
      createNode('div', { className: `chips${this.isListUsed(app, openList) ? ' used' : ''}` }, activeKeywords(openList).map((keyword) => this.renderChip(app, keyword, gaps))),
      createNode('div', { className: 'listtabs' }, tabs));
  },

  /** Draws a keyword. Filled = set by hand, dashed = found by a tag or subfolder, plain = off. Dashed ones count too. */
  renderChip(app, keyword, gaps) {
    const { plan } = app;
    const selection = [...app.selection];
    const isOn = selection.every((itemId) => app.keywordsOf(itemId).has(keyword.id));
    const isByHand = isOn && selection.every((itemId) => plan.assignments[itemId] && plan.assignments[itemId].added.includes(keyword.id));
    // An own keyword needs images as a whole; the gaps of all its grids together would count each image several times.
    const progress = app.keywordProgress().find((entry) => entry.id === keyword.id);
    const need = progress ? Math.max(0, progress.goal - progress.count) : countNeed(keyword.id, app.keywordsOf(app.focusedId), gaps);
    return createNode('button', {
      type: 'button', className: `chip${isByHand ? ' on' : isOn ? ' suggested' : ''}`, ariaPressed: String(isOn),
      title: getKeywordHint(keyword, isOn && !isByHand ? 'Found by a tag or subfolder. It counts already; click to take it away' : ''),
      onclick: () => app.toggleKeyword(keyword.id),
    },
    createNode('span', {}, keyword.name, need ? createNode('small', { textContent: `needs ${need}` }) : null));
  },

  /** Keeps the same picture element while only keywords change, so nothing flickers. */
  getLargeImage(app) {
    const item = app.items.get(app.focusedId);
    if (!item) return createNode('span', { className: 'noimage', textContent: 'Not in Eagle' });
    if (!this.largeImage || this.largeImage.dataset.itemId !== item.id) {
      this.largeImage = createNode('img', { alt: item.name, draggable: false, data: { itemId: item.id } });
      this.largeImage.onerror = (event) => { event.target.onerror = null; event.target.src = getThumbnailUrl(item); };
      this.largeImage.src = item.fileURL || getThumbnailUrl(item);
      // Loads the next image already, so that it shows at once.
      const next = app.items.get(Gallery.shownIds[Gallery.shownIds.indexOf(item.id) + 1]);
      if (next) new Image().src = next.fileURL || getThumbnailUrl(next);
    }
    return this.largeImage;
  },
};
