/*
 * Automatic goals: turns "images per keyword" into a goal for every cell of every grid.
 *
 * One image counts in all grids at once. So each grid shares out the same number of images over
 * its cells, instead of every grid asking for images of its own. Goals set by hand always win.
 * A plan without "imagesPerKeyword" still uses the fixed goals of older versions.
 */

const SECONDARY_SHARE = 0.4; // A secondary keyword needs this part of the images of a primary one.
const ALONE_SHARE = 0.4;     // This part should show a keyword without another one of its list.
const MOST_IMAGES_PER_KEYWORD = 500;

// Many images have no tag for these topics, so their grids ask for fewer images.
const LIST_SHARES = { focus: 0.3, lighting: 0.4, clothing: 0.5 };

/** Suggests the images per keyword for a dataset type. These are rules of thumb. */
function suggestImagesPerKeyword(typeId) {
  const { images } = DATASET_TYPES.find((type) => type.id === typeId) || DATASET_TYPES[0];
  return { primary: images, secondary: Math.round(images * SECONDARY_SHARE) };
}

/** Reads a typed number of images. Returns the old number if it makes no sense. */
function parseImagesPerKeyword(text, oldNumber) {
  const number = Math.round(Number(text));
  return text !== '' && number >= 0 ? Math.min(number, MOST_IMAGES_PER_KEYWORD) : oldNumber;
}

/**
 * Shares out images by weight, one at a time. Every wanted place gets one first, the heaviest
 * before the others; then always the place that is furthest below its share. With fewer images
 * than places, the lightest places get none.
 */
function shareOut(imageCount, weights) {
  const counts = weights.map(() => 0);
  const places = weights.map((weight, index) => index).filter((index) => weights[index] > 0);
  if (!places.length) return counts;
  const isMoreUrgent = (first, second) => {
    if (!counts[first] !== !counts[second]) return !counts[first];
    return weights[first] / (2 * counts[first] + 1) > weights[second] / (2 * counts[second] + 1);
  };
  for (let given = 0; given < imageCount; given++) {
    counts[places.reduce((best, index) => (isMoreUrgent(index, best) ? index : best))]++;
  }
  return counts;
}

/** Calculates the goals of one grid, as Map(cellKey -> { count, importance }). Missing cells are optional. */
function calculateGoals(plan, view, rowKeywords, columnKeywords) {
  const { imagesPerKeyword } = plan;
  const rowGroup = findGroup(plan, view.rows);
  const columnGroup = findGroup(plan, view.columns);
  const isOwn = (group) => group.tier !== 'variation';
  const shareOf = (group) => LIST_SHARES[group.id] || 1;
  // The goals of the presets, [images, importance], say how much each keyword matters.
  const weightOf = (keyword) => view.keywordGoals[keyword.id] || (view.goal[0] ? view.goal : [1, 1]);
  const goals = new Map();
  const setGoal = (row, column, count, importance) => {
    if (count > 0) goals.set(cellKey(row.id, column.id), { count, importance: Math.max(1, importance) });
  };

  if (rowGroup === columnGroup) {
    // Only "alone" is asked for. Which keywords should appear together is the user's choice.
    if (!isOwn(rowGroup)) return goals;
    const count = Math.round(imagesPerKeyword[rowGroup.tier] * ALONE_SHARE);
    for (const keyword of rowKeywords) setGoal(keyword, keyword, count, rowGroup.tier === 'primary' ? 3 : 1);
  } else if (isOwn(rowGroup) && isOwn(columnGroup)) {
    // Each secondary keyword should appear with all primary keywords.
    const [primary, secondary] = rowGroup.tier === 'primary' ? [rowKeywords, columnKeywords] : [columnKeywords, rowKeywords];
    const counts = shareOut(imagesPerKeyword.secondary, primary.map(() => 1));
    for (const keyword of secondary) primary.forEach((other, index) => setGoal(other, keyword, counts[index], 1));
  } else if (isOwn(rowGroup) || isOwn(columnGroup)) {
    // Each primary or secondary keyword shares out its images over the variation list.
    const [own, ownKeywords, list, listKeywords] = isOwn(rowGroup)
      ? [rowGroup, rowKeywords, columnGroup, columnKeywords] : [columnGroup, columnKeywords, rowGroup, rowKeywords];
    const weights = listKeywords.map(weightOf);
    const wanted = weights.map(([count, importance]) => (importance > 0 ? count : 0));
    const counts = shareOut(Math.round(imagesPerKeyword[own.tier] * shareOf(list)), wanted);
    const lessImportant = own.tier === 'secondary' ? 1 : 0;
    for (const keyword of ownKeywords) {
      listKeywords.forEach((other, index) => setGoal(keyword, other, counts[index], weights[index][1] - lessImportant));
    }
  } else {
    // Two variation lists share out the images of the whole dataset.
    const cells = rowKeywords.flatMap((row) => columnKeywords.map((column) => {
      const [first, second] = [weightOf(row), weightOf(column)];
      const [weight, importance] = FRAMING_BY_ANGLE_GOALS[cellKey(row.id, column.id)] || [first[0] * second[0], Math.min(first[1], second[1])];
      return { row, column, weight: importance > 0 ? weight : 0, importance };
    }));
    const imageCount = countPlannedImages(plan) * Math.min(shareOf(rowGroup), shareOf(columnGroup));
    const counts = shareOut(Math.round(imageCount), cells.map((cell) => cell.weight));
    cells.forEach((cell, index) => setGoal(cell.row, cell.column, counts[index], cell.importance));
  }
  return goals;
}

/** Images the dataset should have, if every image shows one primary keyword. */
function countPlannedImages(plan) {
  return Math.max(1, activeKeywords(findGroup(plan, 'primary')).length) * plan.imagesPerKeyword.primary;
}

/** Lists the primary and secondary keywords with the images they have and should have. */
function listKeywordProgress(plan, items, classification) {
  return ['primary', 'secondary'].flatMap((tier) => activeKeywords(findGroup(plan, tier)).map((keyword) => ({
    tier,
    id: keyword.id,
    name: keyword.name,
    count: items.filter((item) => classification.get(item.id).has(keyword.id)).length,
    goal: plan.imagesPerKeyword[tier],
  })));
}

/** Changes a plan with fixed goals to automatic ones. Goals set by hand stay. */
function useAutomaticGoals(plan) {
  plan.imagesPerKeyword = suggestImagesPerKeyword(plan.type);
  for (const view of plan.views) {
    // Older plans hold the preset goals of framing by view angle as if they were set by hand.
    for (const [key, goal] of Object.entries(FRAMING_BY_ANGLE_GOALS)) {
      if (view.cellGoals[key] && view.cellGoals[key].join() === goal.join()) delete view.cellGoals[key];
    }
  }
}
