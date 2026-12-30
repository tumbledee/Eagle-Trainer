/*
 * Matrix: finds the keywords of each image, counts the cells and lists the gaps.
 * Plain calculation, without Eagle or the page.
 */

const UNCLASSIFIED = 'unclassified';
const TOO_MUCH_FACTOR = 1.5;
const TOO_MUCH_MINIMUM = 3; // Fewer extra images than this are never "too much".

/** Checks one keyword's tag rules against the tags of an image. Both must be normalized. */
function matchesKeyword(keyword, tagSet) {
  const has = (tag) => tagSet.has(tag);
  if (!keyword.anyOf.length && !keyword.allOf.length) return false;
  if (keyword.anyOf.length && !keyword.anyOf.some(has)) return false;
  return keyword.allOf.every(has) && !keyword.noneOf.some(has);
}

/** Returns Map(itemId -> Set of keyword ids), from the tag rules, the linked subfolders and the choices made by hand. */
function classifyItems(plan, items) {
  // Normalizing the rules once, not once per image, keeps large folders fast.
  const keywords = plan.groups.flatMap(activeKeywords).map((keyword) => ({
    id: keyword.id,
    anyOf: keyword.anyOf.map(normalizeTag),
    allOf: keyword.allOf.map(normalizeTag),
    noneOf: keyword.noneOf.map(normalizeTag),
    folderIds: keyword.folderIds || [],
  }));
  const existingIds = new Set(keywords.map((keyword) => keyword.id));
  const result = new Map();
  for (const item of items) {
    const tagSet = new Set((item.tags || []).map(normalizeTag));
    const itemFolderIds = item.folders || [];
    const isInFolder = (keyword) => keyword.folderIds.some((folderId) => itemFolderIds.includes(folderId));
    const found = new Set(keywords.filter((keyword) => isInFolder(keyword) || matchesKeyword(keyword, tagSet)).map((keyword) => keyword.id));
    const assignment = plan.assignments[item.id];
    if (assignment) {
      assignment.added.forEach((keywordId) => { if (existingIds.has(keywordId)) found.add(keywordId); });
      assignment.removed.forEach((keywordId) => found.delete(keywordId));
    }
    result.set(item.id, found);
  }
  return result;
}

/** Returns the given keywords that an image has, as ids, or [UNCLASSIFIED]. */
function findValues(keywords, itemKeywords) {
  const values = keywords.filter((keyword) => itemKeywords.has(keyword.id)).map((keyword) => keyword.id);
  return values.length ? values : [UNCLASSIFIED];
}

/**
 * Finds the goal of a cell: set by hand, else the automatic one. Plans without automatic goals
 * use the goal of the row or column, else of the view.
 */
function getCellGoal(view, rowId, columnId, automaticGoals) {
  if (rowId === UNCLASSIFIED || columnId === UNCLASSIFIED) return { count: 0, importance: 0 };
  const key = cellKey(rowId, columnId);
  if (automaticGoals && !view.cellGoals[key]) return automaticGoals.get(key) || { count: 0, importance: 0 };
  const fromKeywords = [view.keywordGoals[rowId], view.keywordGoals[columnId]].filter(Boolean);
  // If row and column both have a goal, the lower importance wins: "optional" stays optional.
  fromKeywords.sort((first, second) => first[1] - second[1] || first[0] - second[0]);
  const goal = view.cellGoals[key]
    || (rowId === columnId ? view.aloneGoal : fromKeywords[0] || view.goal);
  return goal[0] > 0 && goal[1] > 0 ? { count: goal[0], importance: goal[1] } : { count: 0, importance: 0 };
}

/**
 * Counts one view of the plan.
 * An image with several values counts in each of its cells, so cells can add up to more
 * than the number of images. If rows and columns use the same list, the diagonal holds
 * images with only that keyword ("alone") and the other cells hold images with both.
 * Keywords hidden in the layout get no row or column; images with only those are unclassified.
 */
function buildMatrix(plan, view, items, classification) {
  const rowGroup = findGroup(plan, view.rows);
  const columnGroup = findGroup(plan, view.columns);
  const badgeGroup = view.badges ? findGroup(plan, view.badges) : null;
  const rowKeywords = activeKeywords(rowGroup).filter((keyword) => !view.hiddenRows.includes(keyword.id));
  const columnKeywords = activeKeywords(columnGroup).filter((keyword) => !view.hiddenColumns.includes(keyword.id));
  const sameGroup = rowGroup === columnGroup && rowKeywords.length === columnKeywords.length
    && rowKeywords.every((keyword, index) => keyword === columnKeywords[index]);
  const automaticGoals = plan.imagesPerKeyword ? calculateGoals(plan, view, rowKeywords, columnKeywords) : null;
  const createAxis = (keywords, group) => [
    ...keywords.map(({ id, name }) => ({ id, name })),
    { id: UNCLASSIFIED, name: keywords.length < group.keywords.length ? 'Hidden or unclassified' : 'Unclassified' },
  ];
  const rows = createAxis(rowKeywords, rowGroup);
  const columns = createAxis(columnKeywords, columnGroup);

  // Collect the images of every cell, row and column.
  const cellItems = new Map();
  const rowItems = new Map(rows.map((row) => [row.id, []]));
  const columnItems = new Map(columns.map((column) => [column.id, []]));
  for (const item of items) {
    const itemKeywords = classification.get(item.id);
    const rowValues = findValues(rowKeywords, itemKeywords);
    const columnValues = findValues(columnKeywords, itemKeywords);
    rowValues.forEach((rowId) => rowItems.get(rowId).push(item));
    columnValues.forEach((columnId) => columnItems.get(columnId).push(item));
    for (const rowId of rowValues) {
      for (const columnId of columnValues) {
        const isAlone = rowValues.length === 1 && columnValues.length === 1;
        if (rowId === columnId && rowId !== UNCLASSIFIED && !isAlone) continue;
        const key = `${rowId}|${columnId}`;
        if (!cellItems.has(key)) cellItems.set(key, []);
        cellItems.get(key).push(item);
      }
    }
  }

  const badgeKeywords = badgeGroup ? activeKeywords(badgeGroup) : [];
  const badgeLabels = badgeGroup ? shortenNames(badgeKeywords.map((keyword) => keyword.name)) : [];
  const cells = [];
  rows.forEach((row, rowIndex) => {
    columns.forEach((column, columnIndex) => {
      const itemsInCell = cellItems.get(`${row.id}|${column.id}`) || [];
      const goal = getCellGoal(view, row.id, column.id, automaticGoals);
      cells.push({
        row, column, goal,
        items: itemsInCell,
        count: itemsInCell.length,
        mirrored: sameGroup && columnIndex < rowIndex,
        badges: badgeKeywords.map((keyword, index) => ({
          name: keyword.name,
          label: badgeLabels[index],
          count: itemsInCell.filter((item) => classification.get(item.id).has(keyword.id)).length,
        })),
      });
    });
  });

  // Mirrored cells repeat another cell, so they are left out of every sum.
  const counted = cells.filter((cell) => !cell.mirrored && cell.goal.count > 0);
  const totalGoal = counted.reduce((sum, cell) => sum + cell.goal.count, 0);
  const totalCount = counted.reduce((sum, cell) => sum + cell.count, 0);
  cells.forEach((cell) => Object.assign(cell, rateCell(cell, totalGoal, totalCount)));

  return {
    rows, columns, cells, rowItems, columnItems, sameGroup, totalGoal,
    total: items.length,
    missingSlots: counted.reduce((sum, cell) => sum + Math.max(0, cell.goal.count - cell.count), 0),
  };
}

/** Returns the shortest beginning of each name, from two letters up, that no other name shares. */
function shortenNames(names) {
  const compact = names.map((name) => name.replace(/[^\p{L}\p{N}]/gu, '') || name);
  return compact.map((name, index) => {
    for (let length = 2; length < name.length; length++) {
      const start = name.slice(0, length).toLowerCase();
      if (!compact.some((other, otherIndex) => otherIndex !== index && other.toLowerCase().startsWith(start))) return name.slice(0, length);
    }
    return name;
  });
}

/** Rates a cell as optional, missing, thin, good or tooMuch, and says how urgent its gap is. */
function rateCell(cell, totalGoal, totalCount) {
  const { count, goal } = cell;
  if (!goal.count) return { status: 'optional', priority: 0, urgency: '' };
  if (count >= goal.count) {
    // Too much needs both: far over its own goal, and a far larger share than planned.
    const overGoal = isFarOver(count, goal.count);
    const overShare = count / totalCount > (goal.count / totalGoal) * TOO_MUCH_FACTOR;
    return { status: overGoal && overShare ? 'tooMuch' : 'good', priority: 0, urgency: '' };
  }
  const priority = ((goal.count - count) / goal.count) * goal.importance;
  const urgency = priority >= 2.5 ? 'first' : priority >= 1 ? 'next' : 'later';
  return { status: count ? 'thin' : 'missing', priority, urgency };
}

/**
 * Rates one keyword, a row or column of a grid, by the images it has as a whole.
 * "goal" is 0 if no number is planned. Then it can be missing, but never too much.
 */
function rateKeyword(count, goal) {
  if (!count) return 'missing';
  return goal && isFarOver(count, goal) ? 'tooMuch' : 'good';
}

/** Tells whether there are far more images than planned. */
function isFarOver(count, goalCount) {
  return count > goalCount * TOO_MUCH_FACTOR && count - goalCount >= TOO_MUCH_MINIMUM;
}

/** Lists the cells that need images, most urgent first. */
function listGaps(matrix) {
  return matrix.cells
    .filter((cell) => !cell.mirrored && cell.urgency)
    .map((cell) => ({ cell, needed: cell.goal.count - cell.count, urgency: cell.urgency, priority: cell.priority }))
    .sort((first, second) => second.priority - first.priority || second.needed - first.needed);
}

/** Tells whether an image with these keywords would fill the gap of a cell. */
function fillsGap(gap, itemKeywords) {
  const { row, column } = gap.cell;
  if (!itemKeywords.has(row.id) || !itemKeywords.has(column.id)) return false;
  // An "alone" cell takes only images without another keyword of the list.
  return row.id !== column.id || !gap.rowIds.some((keywordId) => keywordId !== row.id && itemKeywords.has(keywordId));
}

/** Counts how many images a keyword still needs, given the other keywords an image has. */
function countNeed(keywordId, itemKeywords, gaps) {
  let need = 0;
  for (const gap of gaps) {
    const { row, column } = gap.cell;
    if (row.id !== keywordId && column.id !== keywordId) continue;
    const isRow = row.id === keywordId;
    const otherId = isRow ? column.id : row.id;
    const otherIds = isRow ? gap.columnIds : gap.rowIds;
    if (otherId === keywordId || itemKeywords.has(otherId) || !otherIds.some((id) => itemKeywords.has(id))) need += gap.needed;
  }
  return need;
}

/** Lists the cells that hold far more images than planned. */
function listTooMuch(matrix) {
  return matrix.cells.filter((cell) => !cell.mirrored && cell.status === 'tooMuch');
}

/** Counts, for every list used in a shown layout, how many images have at least one of its keywords. */
function measureCoverage(plan, items, classification) {
  const usedIds = new Set(plan.views.filter((view) => view.shown).flatMap((view) => [view.rows, view.columns]));
  return plan.groups.filter((group) => usedIds.has(group.id) && activeKeywords(group).length).map((group) => ({
    group,
    found: items.filter((item) => findValues(activeKeywords(group), classification.get(item.id))[0] !== UNCLASSIFIED).length,
    total: items.length,
  }));
}
