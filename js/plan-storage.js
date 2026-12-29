/*
 * Plan storage: one JSON file per dataset folder, in "Documents/Eagle Trainer/Plans".
 * Files are easier to back up than the plugin's internal storage.
 * Uses fileSystem and pathTools from export-files.js.
 */

const PlanStorage = {
  folder: '',
  lastSave: Promise.resolve(),
  unreadableFiles: [], // Names of plan files that loadAll() could not read

  /** Finds or creates the folder for the plans. */
  async getFolder() {
    if (!this.folder) {
      const documents = await eagle.app.getPath('documents');
      const folder = pathTools.join(documents, 'Eagle Trainer', 'Plans');
      await fileSystem.promises.mkdir(folder, { recursive: true });
      this.folder = folder;
    }
    return this.folder;
  },

  /** Path of the plan file of an Eagle folder. */
  async getPath(folderId) {
    return pathTools.join(await this.getFolder(), `${makeSafeFileName(folderId)}.json`);
  },

  /** Loads a plan, or returns null if the folder has none. A damaged file is an error, never "no plan". */
  async load(folderId) {
    await this.lastSave.catch(() => {});
    const path = await this.getPath(folderId);
    let text;
    try {
      text = await fileSystem.promises.readFile(path, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    let plan;
    try {
      plan = JSON.parse(text);
    } catch (error) {
      throw new Error(`The plan file is damaged: ${path}`);
    }
    if (plan.version < PLAN_VERSION) {
      // Keep the old file beside the new one before the converted plan is saved over it.
      await fileSystem.promises.writeFile(path.replace(/\.json$/, `.version${plan.version}.backup`), text, 'utf8');
      const upgraded = upgradePlan(plan);
      await this.save(upgraded);
      return upgraded;
    }
    if (plan.version !== PLAN_VERSION) throw new Error(`The plan file has an unknown version: ${path}`);
    return plan;
  },

  /** Saves a plan. Saves run one after another. */
  save(plan) {
    const text = JSON.stringify(plan, null, 2);
    const { folderId } = plan;
    this.lastSave = this.lastSave.catch(() => {}).then(async () => this.writeSafely(await this.getPath(folderId), text));
    return this.lastSave;
  },

  /** Reads every plan of this plugin, for the overview and for copying keywords. Files of other plugins are left out. */
  async loadAll() {
    await this.lastSave.catch(() => {});
    const folder = await this.getFolder();
    const plans = [];
    const unreadable = [];
    for (const fileName of await fileSystem.promises.readdir(folder)) {
      if (!fileName.endsWith('.json')) continue;
      try {
        const plan = JSON.parse(await fileSystem.promises.readFile(pathTools.join(folder, fileName), 'utf8'));
        if (plan.folderId && plan.version <= PLAN_VERSION) plans.push(upgradePlan(plan));
      } catch (error) {
        console.warn('Skipped plan file', fileName, error);
        unreadable.push(fileName);
      }
    }
    this.unreadableFiles = unreadable;
    return plans.sort((first, second) => first.folderName.localeCompare(second.folderName));
  },

  /** Path of the list of images that are blocked in every plan. It lies beside the "Plans" folder, which another plugin also uses. */
  async getNeverPath() {
    return pathTools.join(await this.getFolder(), '..', 'trainer-never.json');
  },

  /** Loads the "Never" list: { itemId: { library, name, state: 'waiting' | 'trashed', sha256, differenceHash } }. */
  async loadNever() {
    await this.lastSave.catch(() => {});
    try {
      return JSON.parse(await fileSystem.promises.readFile(await this.getNeverPath(), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw new Error(`The "Never" list could not be read: ${error.message}`);
    }
  },

  saveNever(never) {
    const text = JSON.stringify(never, null, 1);
    this.lastSave = this.lastSave.catch(() => {}).then(async () => this.writeSafely(await this.getNeverPath(), text));
    return this.lastSave;
  },

  /** Writes to a second file first, so a crash while writing cannot destroy the old one. */
  async writeSafely(path, text) {
    await fileSystem.promises.writeFile(`${path}.new`, text, 'utf8');
    await fileSystem.promises.rename(`${path}.new`, path);
  },

  /** Puts a plan aside as a backup, so a new one can be created. Returns the backup's path. */
  async archive(folderId) {
    await this.lastSave.catch(() => {});
    const path = await this.getPath(folderId);
    const backupPath = path.replace(/\.json$/, `.${Date.now()}.backup`);
    await fileSystem.promises.rename(path, backupPath);
    return backupPath;
  },
};
