/*
 * Resource view: all images of the dataset in three categories, with a preview and the keywords
 * of the selected ones. It only handles images that are already there; searching and adding
 * happens in Gather images (view-gather.js).
 */

const CATEGORIES = [
  { id: 'source', name: 'Source data', emptyText: 'Nothing is waiting here. "Gather images" gets more.' },
  { id: 'set', name: 'Dataset', emptyText: 'No images yet. Select some in Source data and click "Add to dataset".' },
  { id: 'skip', name: 'Discard', emptyText: 'Nothing is discarded.' },
];

const ResourceView = {
  panel: null,      // Element with the preview and the keywords
  backButton: null, // Only in Dataset and Discard

  render(app) {
    if (app.isGathering) return GatherView.render(app);
    const category = CATEGORIES.find((entry) => entry.id === app.category);
    const tabs = CATEGORIES.map(({ id, name }) => createButton(`${name} ${app.categoryCount(id)}`, () => app.openCategory(id), { className: id === category.id ? 'on' : '' }));
    this.backButton = category.id === 'source' ? null
      : createButton('Back to source data', () => app.runSafely(() => app.moveToSource([...app.selection])), { title: 'Moves the selected images to Source data' });
    const { area, bar } = Gallery.render(app, {
      place: `${app.plan.folderId}|${category.id}`,
      sections: this.createSections(app, category.id),
      emptyText: category.emptyText,
      actions: this.createActions(app, category.id),
    });
    this.panel = createNode('div', { className: 'sidePanel' });
    this.updateSelection(app);
    return createNode('div', { className: 'workspace' },
      createNode('div', { className: 'bar' },
        app.returnPlace ? createButton(`← Back to ${app.returnPlace.name}`, () => app.goBack()) : null,
        createButton('Gather images', () => app.openGather(), { title: 'Search your Eagle library and add images' }),
        createNode('span', { className: 'tabGap' }), tabs, this.backButton),
      createNode('div', { className: 'resourceArea' }, area, this.panel), bar);
  },

  /** Refreshes what depends on the selection, without drawing the page again. */
  updateSelection(app) {
    if (this.backButton) this.backButton.disabled = !app.selection.size;
    this.panel.replaceChildren(...SortView.render(app));
  },

  /** Lists the images of a category. Discard also has the trash bin, under its own heading. */
  createSections(app, categoryId) {
    const primary = findGroup(app.plan, 'primary').keywords;
    const sections = [{
      heading: null,
      entries: app.getCounts().lists[categoryId].map((item) => ({
        id: item.id,
        item,
        name: item.name,
        note: primary.filter((keyword) => app.keywordsOf(item.id).has(keyword.id)).map((keyword) => keyword.name).join(', '),
        warning: app.plan.images[item.id] ? app.plan.images[item.id].warning : '',
        issues: categoryId === 'skip' ? [] : app.issuesOf(item), // Discarded images need no attention.
      })),
    }];
    const neverIds = categoryId === 'skip' ? app.neverIds() : [];
    if (neverIds.length) {
      const waiting = app.waitingForTrashIds().length;
      sections.push({
        heading: createNode('div', { className: 'bar galleryHeading' }, createNode('h2', { textContent: `Trash bin: ${neverIds.length}` }),
          createNode('span', { className: 'hint', textContent: 'Blocked in every dataset' }), createNode('span', { className: 'spacer' }),
          waiting ? createButton(`Move ${waiting} to Eagle's trash…`, () => app.runSafely(() => app.trashWaitingImages()), { className: 'danger' }) : null),
        entries: neverIds.map((itemId) => {
          const { name, state } = app.never[itemId];
          return { id: itemId, item: app.items.get(itemId), name, note: state === 'trashed' ? "in Eagle's trash" : 'still in Eagle' };
        }),
      });
    }
    return sections;
  },

  /** The buttons of the bar. "Back to source data" is at the top instead. */
  createActions(app, categoryId) {
    const add = { text: 'Add to dataset', className: 'primary', run: (itemIds) => app.confirm(itemIds) };
    const discard = { text: 'Discarded', run: (itemIds) => app.discard(itemIds) };
    const trash = { text: 'Trash bin', className: 'danger', run: (itemIds) => app.blockForever(itemIds) };
    return { source: [add, discard, trash], set: [discard, trash], skip: [trash] }[categoryId];
  },
};
