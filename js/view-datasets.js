/*
 * Datasets view: the dashboard. Only the list of saved datasets and the two ways to create one.
 */

const KEYWORDS_LISTED = 6;

const DatasetsView = {
  render(app) {
    const datasets = app.listDatasets();
    const damaged = PlanStorage.unreadableFiles;
    return createNode('div', { className: 'dashboard' },
      createNode('div', { className: 'bar' },
        createNode('h1', { textContent: 'Datasets' }),
        createNode('span', { className: 'spacer' }),
        createButton('Create from selected folder', () => app.runSafely(() => app.createFromSelectedFolder()), {
          title: 'Select a folder in Eagle first. Its subfolders become the primary keywords',
        }),
        createButton('Create new', () => app.startDraft(), { className: 'primary', title: 'Start from a preset or empty, without an Eagle folder' })),
      damaged.length ? createNode('p', { className: 'warning', textContent: `Could not be read: ${damaged.join(', ')} in "Documents/Eagle Trainer/Plans"` }) : null,
      datasets.length
        ? datasets.map((dataset) => this.renderDataset(app, dataset))
        : createNode('p', { className: 'hint', textContent: 'No datasets yet.' }));
  },

  /** Draws one line. Without its Eagle folder a dataset cannot be opened, but it stays listed. */
  renderDataset(app, { plan, name, canOpen, note, imageCount, cover }) {
    const type = DATASET_TYPES.find((entry) => entry.id === plan.type);
    const keywords = findGroup(plan, 'primary').keywords.map((keyword) => keyword.name);
    const more = keywords.length - KEYWORDS_LISTED;
    return createNode('button', {
      type: 'button', className: 'dataset', disabled: !canOpen, data: { folderId: plan.folderId },
      onclick: () => app.runSafely(() => app.openFromOverview(plan.folderId)),
    },
    createNode('span', { className: 'cover' }, cover ? createPicture(cover) : createNode('span', { className: 'noimage' })),
    createNode('span', { className: 'datasetText' },
      createNode('strong', { textContent: name }),
      createNode('small', { textContent: keywords.length ? `${keywords.slice(0, KEYWORDS_LISTED).join(', ')}${more > 0 ? ` and ${more} more` : ''}` : 'No primary keywords' }),
      note ? createNode('small', { className: 'low', textContent: note }) : null),
    createNode('small', { textContent: type ? type.name : '' }),
    createNode('small', { className: 'datasetCount', textContent: countText(imageCount, 'image') }));
  },
};
