/*
 * Plan upgrade: converts plans of older Trainer versions, one step at a time.
 *
 * Version 2 (Trainer 1.2) counted every image of the folder. Version 3 (Trainer 2.0) counts
 * confirmed images, so all images start in Source data.
 *
 * Version 1 had any number of groups in three ranks. Now:
 *   "most important" groups      -> the one list of primary keywords
 *   own "secondary" groups       -> the one list of secondary keywords
 *   library and other groups     -> variation lists
 * Keyword ids stay the same, so goals and keywords set by hand are kept. Where several groups
 * become one list, each old matrix hides the keywords it did not have before.
 */

/** Returns the plan in the current version. The given plan is not changed. */
function upgradePlan(oldPlan) {
  const plan = oldPlan.version === 1 ? upgradeToVersion2(oldPlan) : JSON.parse(JSON.stringify(oldPlan));
  return plan.version === 2 ? { ...plan, version: 3, trigger: '', images: {} } : plan;
}

/** Turns the groups of version 1 into the three keyword sections. */
function upgradeToVersion2(oldPlan) {
  const source = JSON.parse(JSON.stringify(oldPlan));
  const isLibraryId = (groupId) => RETIRED_LIST_IDS.includes(groupId) || KEYWORD_LIBRARY.some((group) => group.id === groupId);
  const plan = {
    version: 2,
    folderId: source.folderId,
    folderName: source.folderName,
    type: source.type,
    openViewId: source.openViewId,
    training: { primary: false, secondary: false, variation: false },
    groups: [
      { id: 'primary', name: 'Primary keywords', tier: 'primary', training: true, keywords: [] },
      { id: 'secondary', name: 'Secondary keywords', tier: 'secondary', training: true, keywords: [] },
    ],
    views: [],
    assignments: source.assignments,
  };

  const newGroupIds = new Map(); // old group id -> new group id
  for (const group of source.groups) {
    const keywords = group.keywords.map(upgradeKeyword);
    const target = group.tier === 'primary' ? 'primary' : group.tier === 'secondary' && !isLibraryId(group.id) ? 'secondary' : '';
    if (target) findGroup(plan, target).keywords.push(...keywords);
    else plan.groups.push({ id: group.id, name: group.name, tier: 'variation', training: true, keywords });
    newGroupIds.set(group.id, target || group.id);
  }
  addMissingVariationLists(plan);

  /** Lists the keywords of the merged list that the old group did not have. */
  const findHidden = (oldGroupId) => {
    const oldIds = new Set(source.groups.find((group) => group.id === oldGroupId).keywords.map((keyword) => keyword.id));
    return findGroup(plan, newGroupIds.get(oldGroupId)).keywords.map((keyword) => keyword.id).filter((id) => !oldIds.has(id));
  };
  plan.views = source.views.map((view) => {
    const merged = findHidden(view.rows).length || findHidden(view.columns).length;
    const oldName = (groupId) => source.groups.find((group) => group.id === groupId).name;
    return {
      ...view,
      name: merged ? `${oldName(view.rows)} × ${oldName(view.columns)}` : '',
      shown: true,
      rows: newGroupIds.get(view.rows),
      columns: newGroupIds.get(view.columns),
      hiddenRows: findHidden(view.rows),
      hiddenColumns: findHidden(view.columns),
      badges: view.badges ? newGroupIds.get(view.badges) : '',
    };
  });
  addMissingBaseLayouts(plan);
  return plan;
}

/** Adds the training word, which version 1 did not have. */
function upgradeKeyword(keyword) {
  const [groupId] = keyword.id.split('.');
  const libraryGroup = KEYWORD_LIBRARY.some((group) => group.id === groupId) ? copyLibraryGroup(groupId) : null;
  const original = libraryGroup && libraryGroup.keywords.find((entry) => entry.id === keyword.id);
  return { ...keyword, trainingWord: original ? original.trainingWord : keyword.name, fromLibrary: Boolean(original) || RETIRED_LIST_IDS.includes(groupId) || groupId === 'lighting' };
}
