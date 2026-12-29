/*
 * Export view: the form that copies images and writes captions.
 */

const ExportView = {
  /** Connects the form. Called once when the plugin opens. */
  start() {
    byId('outDir').value = localStorage.getItem('outDir') || '';
    byId('browse').onclick = () => this.chooseOutputFolder();
    byId('go').onclick = () => this.run();
    byId('trigger').onchange = () => { if (app.plan) SettingsView.setTrigger(byId('trigger')); };
  },

  /** Shows the toggles for training keywords and the open dataset as a source. */
  draw() {
    const { plan, folder } = app;
    byId('datasetSource').disabled = !plan;
    byId('datasetSourceName').textContent = plan ? `Dataset "${folder.name}": ${countText(app.setItems().length, 'confirmed image')}` : 'Dataset (none open)';
    if (plan) byId('trigger').value = plan.trigger;
    // The dataset is what most exports are about, so it is chosen when it opens.
    if (plan && this.planFolderId !== plan.folderId) byId('datasetSource').checked = true;
    this.planFolderId = plan ? plan.folderId : '';
    if (!plan && byId('datasetSource').checked) document.querySelector('input[name=mode][value=items]').checked = true;
    byId('trainingToggles').replaceChildren(...(plan ? [
      createNode('p', { textContent: `Training keywords of "${folder.name}", placed after the trigger word:` }),
      ...SECTIONS.map((section) => createCheckbox(section.name, plan.training[section.id], (checked) => {
        plan.training[section.id] = checked;
        app.planChanged(false);
      })),
      createNode('p', { className: 'muted', textContent: 'Only keywords the image has. They are chosen in the Keywords tab.' }),
    ] : [createNode('p', { className: 'muted', textContent: 'Open a dataset in the Datasets tab to use its training keywords.' })]));
  },

  /** Adds a line to the log. */
  log(message) {
    const log = byId('log');
    log.textContent += `${message}\n`;
    log.scrollTop = log.scrollHeight;
  },

  /** Lets the user pick the output folder. */
  async chooseOutputFolder() {
    const result = await eagle.dialog.showOpenDialog({
      title: 'Choose output directory',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (!result.canceled && result.filePaths.length) byId('outDir').value = result.filePaths[0];
  },

  /** Shows how much is selected in Eagle. */
  async refreshSelection() {
    try {
      const itemCount = await eagle.item.countSelected();
      const folders = await eagle.folder.getSelected();
      byId('sel').textContent = `Selected: ${itemCount} image(s), ${folders.length} folder(s)`;
    } catch (error) {
      byId('sel').textContent = '';
    }
  },

  /** Reads the options from the form. */
  readOptions() {
    return {
      outputFolder: byId('outDir').value.trim(),
      source: document.querySelector('input[name=mode]:checked').value,
      trigger: byId('trigger').value.trim(),
      exclude: parseTagList(byId('exclude').value),
      underscore: byId('underscore').value,
      naming: byId('naming').value,
      onlyImages: byId('onlyImages').checked,
      skipUntagged: byId('skipUntagged').checked,
      overwrite: byId('overwrite').checked,
    };
  },

  /** Loads the selected images, or everything in the selected folders, or the confirmed images. */
  async loadItems(source) {
    if (source === 'items') return eagle.item.getSelected();
    if (source === 'dataset') return app.setItems();
    const folders = await eagle.folder.getSelected();
    if (!folders.length) return [];
    const { items, folderCount } = await loadFolderItems(folders);
    this.log(`Folders included: ${folderCount}`);
    return items;
  },

  /** Runs the export and reports the result. */
  async run() {
    const options = this.readOptions();
    if (!options.outputFolder) {
      eagle.dialog.showErrorBox('Missing output', 'Please choose an output directory.');
      return;
    }
    if (app.isLoading) {
      byId('log').textContent = 'The dataset is still loading. Please try again in a moment.\n';
      return;
    }
    // Uses a copy, so changing the plan during the export cannot mix two versions.
    const plan = app.plan ? JSON.parse(JSON.stringify(app.plan)) : null;
    localStorage.setItem('outDir', options.outputFolder);
    byId('go').disabled = true;
    byId('log').textContent = '';

    try {
      const allItems = await this.loadItems(options.source);
      if (!allItems.length) {
        this.log(options.source === 'dataset' ? 'The dataset is empty. Add images from Source data in the Resource tab first.' : 'Nothing selected.');
        return;
      }
      const items = allItems.filter((item) => !item.isDeleted
        && (!options.onlyImages || isImage(item))
        && (!options.skipUntagged || (item.tags && item.tags.length)));
      this.log(`Found ${allItems.length}, exporting ${items.length}`);

      byId('bar').max = items.length || 1;
      byId('bar').value = 0;
      const classification = plan ? classifyItems(plan, items) : null;
      options.getTrainingKeywords = (item) => (plan ? getTrainingKeywords(plan, item, classification.get(item.id)) : []);
      const result = await exportItems(items, options, {
        onProgress: (finished) => { byId('bar').value = finished; },
        onFailure: (item, error) => this.log(`FAILED ${item.name}: ${error.message}`),
      });
      this.log(`Done. Exported ${result.exported}, skipped ${result.skipped}, failed ${result.failed}.`);
      eagle.notification.show({ title: 'Eagle Trainer', body: `Exported ${result.exported} images to ${options.outputFolder}` });
    } catch (error) {
      this.log(`ERROR: ${error.message}`);
    } finally {
      byId('go').disabled = false;
    }
  },
};
