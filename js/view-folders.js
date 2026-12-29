/*
 * Folders view: links Eagle folders whose images wait in Source data. Opened from Gather images.
 * The choice is kept in app.panel until it is saved.
 */

const FoldersView = {
  /** Opens the list with the folders the dataset uses now. Closing it leads back to Gather images. */
  open(app) {
    app.panel = { kind: 'folders', chosenIds: new Set(getSourceFolders(app.plan).map((folder) => folder.id)), filter: '' };
    app.draw();
  },

  render(app) {
    const { panel } = app;
    const list = createNode('div', { className: 'folderList' });
    const drawList = () => list.replaceChildren(...this.createLines(app, drawList));
    const filterInput = createNode('input', {
      type: 'text', value: panel.filter, placeholder: 'Find a folder', ariaLabel: 'Find a folder',
      oninput: () => { panel.filter = filterInput.value; drawList(); },
    });
    drawList();
    return createNode('div', { className: 'folders' },
      createNode('div', { className: 'bar' },
        createNode('h2', { textContent: 'Linked folders' }), filterInput,
        createNode('span', { className: 'spacer' }),
        createButton('Use these folders', () => app.runSafely(() => app.setSourceFolders([...panel.chosenIds])), { className: 'primary' }),
        createButton('Cancel', () => { app.panel = null; app.draw(); })),
      createNode('p', { className: 'hint', textContent: 'All images in these folders and their subfolders wait in Source data. New images follow by themselves. Nothing is moved in Eagle. Images already in the dataset stay when you take a folder away.' }),
      list);
  },

  /** Creates one line per folder. Subfolders of a chosen folder are always included. */
  createLines(app, drawList) {
    const { chosenIds, filter } = app.panel;
    const includedIds = new Set(app.folders.filter(({ folder }) => folder.id === app.folder.id || chosenIds.has(folder.id))
      .flatMap(({ folder }) => (folder.children || []).flatMap((child) => [...collectFolderIds(child)])));
    const existingIds = new Set(app.folders.map(({ folder }) => folder.id));
    const gone = getSourceFolders(app.plan).filter((folder) => !existingIds.has(folder.id)).map((folder) => ({ folder, depth: 0, isGone: true }));
    const lines = [...gone, ...app.folders]
      .filter(({ folder }) => folder.name.toLowerCase().includes(filter.trim().toLowerCase()))
      .map(({ folder, depth, isGone }) => {
        const isDatasetFolder = folder.id === app.folder.id;
        const isIncluded = isDatasetFolder || includedIds.has(folder.id);
        const line = createCheckbox(folder.name, isIncluded || chosenIds.has(folder.id), (checked) => {
          if (checked) chosenIds.add(folder.id);
          else chosenIds.delete(folder.id);
          drawList();
        });
        line.firstChild.disabled = isIncluded;
        line.style.paddingLeft = `${depth * 22}px`;
        const note = isGone ? 'not in this Eagle library' : isDatasetFolder ? 'the folder of this dataset' : isIncluded ? 'included' : '';
        if (note) line.append(createNode('small', { className: isGone ? 'unknown' : 'muted', textContent: note }));
        return line;
      });
    return lines.length ? lines : [createNode('p', { className: 'hint', textContent: 'No folder with this name.' })];
  },
};
