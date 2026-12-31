/*
 * Plan: the keywords, grid layouts and goals of one dataset folder.
 * Everything here is plain data and calculation, without Eagle or the page.
 *
 * Plan structure:
 *   { version, folderId, folderName, noFolder, library, type, trigger, openViewId,
 *     sourceFolders: [{ id, name }]                 linked Eagle folders whose images are in Source data
 *     search:      { includedTags, excludedTags }   tag fields of Gather images; missing = both empty
 *     technical:   { resolution, batchSize }        for the technical grid; missing = 1024 and 4
 *     ignoredTagIssues: [id]                        findings of the tag grid the user does not want to see
 *     imagesPerKeyword: { primary, secondary }      for automatic goals; missing = fixed goals
 *     training:    { primary, secondary, variation }   true = write these keywords into captions
 *     groups:      [{ id, name, tier, training, keywords: [keyword], headings: [{ id, name, isFolded }] }]
 *                  headings only sort the keywords of a primary or secondary list; missing = none
 *     views:       [{ id, name, shown, rows, columns, hiddenRows, hiddenColumns, badges,
 *                     goal, aloneGoal, keywordGoals, cellGoals }]          the grid layouts
 *     assignments: { itemId: { added: [keywordId], removed: [keywordId] } }   set by hand
 *     images:      { itemId: { status, warning, checked } } }
 *
 * With noFolder, the dataset has no Eagle folder; folderId is then an own id and folderName its name.
 *
 * Image status: 'source' waits in Source data, 'set' is confirmed for the dataset, 'skip' is
 * discarded. Images of the dataset folder without an entry are in Source data.
 *
 * The groups are: one list of primary keywords, one of secondary keywords, and one list per
 * variation topic (framing, lighting...), filled from the keyword library.
 *
 * Keyword: { id, name, anyOf, allOf, noneOf, trainingWord, fromLibrary, off, folderId, folderIds, description, headingId }
 * description = what the keyword is meant for; missing = the library's text, if there is one.
 * off = not used in this dataset: no row or column, no button for sorting, no caption word.
 * folderId links a keyword to a subfolder: every image in it has the keyword. folderIds also
 * holds the folders inside it.
 * Keywords live in the plan only. Eagle's tags are read and never changed.
 */

const PLAN_VERSION = 3;
const NO_HEADING_NAME = 'Without heading'; // Title above the keywords that have none, if the list has headings
const SECTIONS = [
  { id: 'primary', name: 'Primary keywords' },
  { id: 'secondary', name: 'Secondary keywords' },
  { id: 'variation', name: 'Variation keywords' },
];

/** Makes an id that is unique inside a plan. */
function createId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Makes tags comparable: "My_Tag " and "my tag" become the same text. */
function normalizeTag(tag) {
  return String(tag).replace(/\\([()])/g, '$1').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Splits "tag one, tag two" into a clean list. */
function parseTagList(text) {
  return String(text).split(',').map((tag) => tag.trim()).filter(Boolean);
}

/** Builds a keyword. Without any tag, the keyword's own name is the tag to look for. */
function createKeyword(name, tags = []) {
  return {
    id: createId('keyword'), name, anyOf: tags.length ? tags : [name], allOf: [], noneOf: [], trainingWord: name, fromLibrary: false,
  };
}

/** Builds a keyword that every image in a subfolder has. It also finds images tagged with the folder's name. */
function createSubfolderKeyword(folder) {
  return { ...createKeyword(folder.name.trim()), folderId: folder.id, folderIds: [...collectFolderIds(folder)] };
}

/** Creates a plan from a dataset type and the user's keywords. "variations" holds changed or own variation lists. */
function createPlan({ folderId, folderName, noFolder, library, typeId, primaryKeywords, secondaryKeywords, primaryHeadings = [], secondaryHeadings = [], imagesPerKeyword, variations = { groups: [], views: [] } }) {
  const type = DATASET_TYPES.find((entry) => entry.id === typeId);
  const plan = {
    version: PLAN_VERSION,
    folderId,
    folderName,
    noFolder,
    library,
    type: type.id,
    trigger: '',
    sourceFolders: [],
    imagesPerKeyword: imagesPerKeyword || suggestImagesPerKeyword(type.id),
    training: { primary: false, secondary: false, variation: false },
    groups: [
      { id: 'primary', name: 'Primary keywords', tier: 'primary', training: true, keywords: primaryKeywords, headings: primaryHeadings },
      { id: 'secondary', name: 'Secondary keywords', tier: 'secondary', training: true, keywords: secondaryKeywords, headings: secondaryHeadings },
    ],
    views: [],
    assignments: {},
    images: {},
  };
  plan.groups.push(...variations.groups.filter((group) => group.tier === 'variation' && !sharesKeywords(group, [...primaryKeywords, ...secondaryKeywords])));
  addMissingVariationLists(plan);
  addMissingBaseLayouts(plan, type.shown);
  plan.views.push(...variations.views);
  return plan;
}

/** Creates a plan with the keywords, grids and goals of another one, but without its images. */
function copyPlan(source, { folderId, folderName, noFolder, library }) {
  const plan = { ...JSON.parse(JSON.stringify(source)), folderId, folderName, noFolder, library, trigger: '', sourceFolders: [], ignoredTagIssues: [], assignments: {}, images: {} };
  // The subfolders belong to the other dataset.
  for (const keyword of plan.groups.flatMap((group) => group.keywords)) {
    delete keyword.folderId;
    delete keyword.folderIds;
  }
  return plan;
}

/** Tells whether a list has some of the given keywords, for example clothing types that are primary keywords. */
function sharesKeywords(group, keywords) {
  return group.keywords.some((keyword) => keywords.some((other) => other.id === keyword.id));
}

/** The keywords of a list that this dataset uses. */
function activeKeywords(group) {
  return group.keywords.filter((keyword) => !keyword.off);
}

/** Finds a keyword in any list by its id. */
function findKeyword(plan, keywordId) {
  return plan.groups.flatMap((group) => group.keywords).find((keyword) => keyword.id === keywordId);
}

/** The headings of a list. Older plans have none. */
function getHeadings(group) {
  return group.headings || [];
}

/** Sorts keywords under their headings, as [{ heading, keywords }]. Those without a heading come last, with heading null. */
function splitByHeading(keywords, headings) {
  const isKnown = (keyword) => headings.some((heading) => heading.id === keyword.headingId);
  return [
    ...headings.map((heading) => ({ heading, keywords: keywords.filter((keyword) => keyword.headingId === heading.id) })),
    { heading: null, keywords: keywords.filter((keyword) => !isKnown(keyword)) },
  ];
}

/** What a keyword is meant for: the user's own text, else the text of the library. */
function getKeywordDescription(keyword) {
  return keyword.description !== undefined ? keyword.description : KEYWORD_DESCRIPTIONS[keyword.id] || '';
}

/** The text that shows when the mouse rests on a keyword: its description, then what a click does. */
function getKeywordHint(keyword, clickText = '') {
  return [getKeywordDescription(keyword), clickText].filter(Boolean).join('\n');
}

/** The tags that every search result must have and must not have. Older plans have none. */
function getSearchSettings(plan) {
  return { includedTags: [], excludedTags: [], ...plan.search };
}

/** Linked Eagle folders whose images are in Source data. Older plans have none. */
function getSourceFolders(plan) {
  return plan.sourceFolders || [];
}

/** Adds an own variation list, and a grid that shows it by primary keyword. */
function addVariationList(plan, name) {
  const group = { id: createId('list'), name, tier: 'variation', training: true, keywords: [] };
  plan.groups.push(group);
  plan.views.push(createLayout({ rows: 'primary', columns: group.id }));
  return group;
}

/** Removes a variation list with its grids. */
function removeVariationList(plan, groupId) {
  removeKeywordReferences(plan, new Set(findGroup(plan, groupId).keywords.map((keyword) => keyword.id)));
  plan.groups = plan.groups.filter((group) => group.id !== groupId);
  plan.views = plan.views.filter((view) => view.rows !== groupId && view.columns !== groupId);
  for (const view of plan.views) if (view.badges === groupId) view.badges = '';
}

/** Makes sure that the board has a grid to show. */
function ensureOneGrid(plan) {
  if (!plan.views.length) addMissingBaseLayouts(plan, ['primary/viewAngle']);
  if (!plan.views.some((view) => view.shown)) plan.views[0].shown = true;
}

/** Adds every library list the plan lacks. A list whose keywords are primary already is left out. */
function addMissingVariationLists(plan) {
  const usedIds = new Set(plan.groups.flatMap((group) => group.keywords.map((keyword) => keyword.id)));
  for (const { id } of KEYWORD_LIBRARY) {
    if (findGroup(plan, id)) continue;
    const group = copyLibraryGroup(id);
    if (!group.keywords.some((keyword) => usedIds.has(keyword.id))) plan.groups.push(group);
  }
}

/** Adds the base layouts the plan lacks. "shown" lists the ones to show, as "rows/columns". */
function addMissingBaseLayouts(plan, shown = []) {
  const type = DATASET_TYPES.find((entry) => entry.id === plan.type);
  const nameOf = (layout) => `${layout.rows}/${layout.columns}`;
  const position = (layout) => (shown.includes(nameOf(layout)) ? shown.indexOf(nameOf(layout)) : shown.length);
  let added = 0;
  for (const layout of [...BASE_LAYOUTS].sort((first, second) => position(first) - position(second))) {
    if (!findGroup(plan, layout.rows) || !findGroup(plan, layout.columns)) continue;
    if (plan.views.some((view) => nameOf(view) === nameOf(layout))) continue;
    const keywordGoals = { ...KEYWORD_GOALS, ...((type && type.keywordGoals) || {}) };
    // Automatic goals know the preset cell goals already; in the plan they would count as set by hand.
    const cellGoals = plan.imagesPerKeyword ? {} : layout.cellGoals;
    plan.views.push(createLayout({ ...layout, cellGoals, keywordGoals, shown: shown.includes(nameOf(layout)) }));
    added++;
  }
  return added;
}

/** Builds a grid layout. Goals are copied, so plans never share them. */
function createLayout(values) {
  return {
    id: createId('view'),
    name: values.name || '', // Empty = named after its rows and columns
    shown: values.shown !== false,
    rows: values.rows,
    columns: values.columns,
    hiddenRows: [],
    hiddenColumns: [],
    badges: '',
    goal: [...(values.goal || [2, 2])],
    aloneGoal: [...(values.aloneGoal || [10, 3])],
    keywordGoals: JSON.parse(JSON.stringify(values.keywordGoals || KEYWORD_GOALS)),
    cellGoals: JSON.parse(JSON.stringify(values.cellGoals || {})),
  };
}

/** Finds a keyword list by id. */
function findGroup(plan, groupId) {
  return plan.groups.find((group) => group.id === groupId);
}

/** Name of a layout: the user's own, or its rows and columns. */
function getLayoutName(plan, view) {
  const shorten = (name) => name.replace(/^(Primary|Secondary) keywords$/, '$1');
  return view.name || `${shorten(findGroup(plan, view.rows).name)} × ${shorten(findGroup(plan, view.columns).name)}`;
}

/** Puts a variation list back to the plugin's own keywords. */
function restoreLibraryList(plan, groupId) {
  const group = findGroup(plan, groupId);
  const original = copyLibraryGroup(groupId);
  const originalIds = new Set(original.keywords.map((keyword) => keyword.id));
  const lostIds = group.keywords.map((keyword) => keyword.id).filter((keywordId) => !originalIds.has(keywordId));
  group.keywords = original.keywords;
  removeKeywordReferences(plan, new Set(lostIds));
}

/** Tells whether a plan still has variation lists that the plugin no longer offers. */
function hasRetiredLists(plan) {
  return plan.groups.some((group) => group.tier === 'variation' && RETIRED_LIST_IDS.includes(group.id)
    && group.keywords.some((keyword) => keyword.fromLibrary));
}

/**
 * Brings the variation lists of an older plan to the current ones. Keywords the user added to a
 * list stay, and so does a list that holds some. Lighting and time of day become bright and dark.
 */
function updateVariationLists(plan) {
  const isOwn = (keyword) => !keyword.fromLibrary;
  const oldIds = new Set();
  const forgetLibraryKeywords = (group) => group.keywords.filter((keyword) => keyword.fromLibrary).forEach((keyword) => oldIds.add(keyword.id));

  const lightingIds = {
    'timeOfDay.day': 'lighting.bright', 'lighting.sunlight': 'lighting.bright', 'timeOfDay.night': 'lighting.dark', 'lighting.moonlight': 'lighting.dark',
  };
  for (const assignment of Object.values(plan.assignments)) {
    assignment.added = [...new Set(assignment.added.map((keywordId) => lightingIds[keywordId] || keywordId))];
  }
  for (const group of plan.groups) {
    if (group.tier !== 'variation' || !RETIRED_LIST_IDS.includes(group.id)) continue;
    forgetLibraryKeywords(group);
    group.keywords = group.keywords.filter(isOwn);
  }
  const lighting = findGroup(plan, 'lighting');
  if (lighting) {
    forgetLibraryKeywords(lighting);
    lighting.keywords = [...copyLibraryGroup('lighting').keywords, ...lighting.keywords.filter(isOwn)];
  }
  plan.groups = plan.groups.filter((group) => group.keywords.length || !RETIRED_LIST_IDS.includes(group.id));
  addMissingVariationLists(plan);

  // Keywords that are still in some list keep their goals.
  for (const keyword of plan.groups.flatMap((group) => group.keywords)) oldIds.delete(keyword.id);
  removeKeywordReferences(plan, oldIds);

  // Grids by time of day become grids by lighting, unless there is one. Other grids of removed lists go.
  const isGone = (groupId) => !findGroup(plan, groupId);
  for (const view of plan.views) {
    if (view.badges && isGone(view.badges)) view.badges = '';
    for (const axis of ['rows', 'columns']) {
      const other = axis === 'rows' ? 'columns' : 'rows';
      const exists = plan.views.some((entry) => entry[axis] === 'lighting' && entry[other] === view[other]);
      if (view[axis] === 'timeOfDay' && isGone('timeOfDay') && !exists) view[axis] = 'lighting';
    }
  }
  plan.views = plan.views.filter((view) => !isGone(view.rows) && !isGone(view.columns));
  ensureOneGrid(plan);
}

/** Forgets goals, hidden marks and hand-made choices of deleted keywords. */
function removeKeywordReferences(plan, keywordIds) {
  for (const view of plan.views) {
    view.hiddenRows = view.hiddenRows.filter((keywordId) => !keywordIds.has(keywordId));
    view.hiddenColumns = view.hiddenColumns.filter((keywordId) => !keywordIds.has(keywordId));
    for (const keywordId of keywordIds) delete view.keywordGoals[keywordId];
    for (const key of Object.keys(view.cellGoals)) {
      if (key.split('|').some((keywordId) => keywordIds.has(keywordId))) delete view.cellGoals[key];
    }
  }
  for (const [itemId, assignment] of Object.entries(plan.assignments)) {
    assignment.added = assignment.added.filter((keywordId) => !keywordIds.has(keywordId));
    assignment.removed = assignment.removed.filter((keywordId) => !keywordIds.has(keywordId));
    if (!assignment.added.length && !assignment.removed.length) delete plan.assignments[itemId];
  }
}

/** Sets or takes away a keyword by hand. This always wins over the tag rules. */
function assignKeyword(plan, itemIds, keywordId, hasKeyword) {
  for (const itemId of itemIds) {
    const assignment = plan.assignments[itemId] || { added: [], removed: [] };
    assignment.added = assignment.added.filter((id) => id !== keywordId);
    assignment.removed = assignment.removed.filter((id) => id !== keywordId);
    assignment[hasKeyword ? 'added' : 'removed'].push(keywordId);
    plan.assignments[itemId] = assignment;
  }
}

/** Drops all hand-made choices of the given images, so only their Eagle tags count again. */
function clearAssignments(plan, itemIds) {
  itemIds.forEach((itemId) => delete plan.assignments[itemId]);
}

/**
 * Lists the training keywords of one image: primary, then secondary, then variation, each only
 * if its toggle is on and the image has the keyword.
 * Own keywords give their training word. Library keywords give the image's own matching tags
 * ("white background" rather than "simple background"), or their training word if set by hand.
 */
function getTrainingKeywords(plan, item, itemKeywords) {
  const words = [];
  for (const section of SECTIONS) {
    if (!plan.training[section.id]) continue;
    for (const group of plan.groups.filter((entry) => entry.tier === section.id && entry.training)) {
      for (const keyword of group.keywords.filter((entry) => itemKeywords.has(entry.id))) {
        const tagNames = new Set(keyword.anyOf.map(normalizeTag));
        const ownTags = keyword.fromLibrary ? (item.tags || []).filter((tag) => tagNames.has(normalizeTag(tag))) : [];
        words.push(...(ownTags.length ? ownTags : [keyword.trainingWord]));
      }
    }
  }
  return words.filter(Boolean);
}
