/*
 * Tag check: finds tags that are probably missing, misspelled or written in several ways.
 * Plain calculation with simple rules, without Eagle or the page. It can be wrong, so every
 * finding can be ignored, and nothing is ever changed in Eagle.
 */

const COMMON_SHARE = 0.8;       // A tag on at least this share of the images is expected on all of them
const COMMON_LEAST_IMAGES = 5;  // Below this number of images, shares mean little
const TYPO_MOST_IMAGES = 2;     // A typo is rare...
const TYPO_FACTOR = 3;          // ...and the right tag at least this many times more common
const TYPO_SHORTEST = 5;        // Short words are too often one letter apart by chance
const ESTABLISHED_COUNT = 10;   // A tag used this often in the whole library is no typo

/** Tags that mean the same. Only clear cases, the first of each line is the Danbooru name. */
const TAG_SYNONYMS = [
  ['straight-on', 'front view', 'from front'],
  ['from side', 'side view'],
  ['from behind', 'back view'],
  ['from above', 'high angle'],
  ['from below', 'low angle'],
  ['upper body', 'waist up'],
  ['outdoors', 'outside'],
  ['indoors', 'inside'],
  ['smile', 'smiling'],
  ['blonde hair', 'blond hair', 'yellow hair'],
  ['grey hair', 'gray hair'],
  ['grey background', 'gray background'],
  ['looking at viewer', 'looking at camera'],
];

/** Makes "long hair", "Long-hair", "longhair" and "long hairs" the same text. */
function simplifyTag(tag) {
  return tag.split(/[\s-]+/).map((word) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word)).join('');
}

/** Tells whether two words differ by one letter: changed, added, left out, or two neighbors swapped. */
function isOneLetterApart(first, second) {
  if (Math.abs(first.length - second.length) > 1 || first === second) return false;
  let start = 0;
  while (start < first.length && first[start] === second[start]) start++;
  const restOf = (text, skipped) => text.slice(start + skipped);
  if (first.length !== second.length) {
    return first.length > second.length ? restOf(first, 1) === restOf(second, 0) : restOf(first, 0) === restOf(second, 1);
  }
  const isSwapped = first[start] === second[start + 1] && first[start + 1] === second[start];
  return restOf(first, 1) === restOf(second, 1) || (isSwapped && restOf(first, 2) === restOf(second, 2));
}

/** Collects all tags, most used first: [{ key, name, itemIds: Set, spellings: Map(spelling -> [itemId]) }]. */
function collectTags(items) {
  const tags = new Map();
  for (const item of items) {
    for (const spelling of item.tags || []) {
      const key = normalizeTag(spelling);
      if (!key) continue;
      if (!tags.has(key)) tags.set(key, { key, name: spelling, itemIds: new Set(), spellings: new Map() });
      const tag = tags.get(key);
      tag.itemIds.add(item.id);
      if (!tag.spellings.has(spelling)) tag.spellings.set(spelling, []);
      tag.spellings.get(spelling).push(item.id);
    }
  }
  for (const tag of tags.values()) {
    // The most used spelling names the tag.
    tag.name = [...tag.spellings].sort((first, second) => second[1].length - first[1].length)[0][0];
  }
  return [...tags.values()].sort((first, second) => second.itemIds.size - first.itemIds.size || first.key.localeCompare(second.key));
}

/**
 * Checks the tags of a dataset. countInLibrary(tag) tells how often the whole library uses a tag.
 * Returns { tags, issues, onceTags, ignoredCount, issuesByItem }.
 * issue: { id, kind, title, tagKey, itemIds } with the images that should be changed.
 */
function checkTags(items, ignoredIds = [], countInLibrary = () => 0) {
  const tags = collectTags(items);
  const issues = [];
  const addIssue = (kind, tagKey, otherKey, title, itemIds) => issues.push({ id: [kind, tagKey, otherKey].join('|'), kind, title, tagKey, itemIds: [...itemIds] });

  const untagged = items.filter((item) => !(item.tags || []).length);
  if (untagged.length) addIssue('untagged', '', '', 'No tags at all', untagged.map((item) => item.id));

  for (const tag of tags) {
    const lacking = items.filter((item) => (item.tags || []).length && !tag.itemIds.has(item.id));
    if (items.length >= COMMON_LEAST_IMAGES && lacking.length && tag.itemIds.size / items.length >= COMMON_SHARE) {
      addIssue('missing', tag.key, '', `"${tag.name}" is missing, but ${tag.itemIds.size} of ${items.length} images have it`, lacking.map((item) => item.id));
    }
    for (const [spelling, itemIds] of tag.spellings) {
      if (spelling !== tag.name) addIssue('spelling', tag.key, spelling, `"${spelling}" is also written "${tag.name}"`, itemIds);
    }
  }

  // Each tag is only reported once, against the most used tag it could stand for.
  const synonymLine = new Map(TAG_SYNONYMS.flatMap((line, index) => line.map((tag) => [tag, index])));
  const bySimpleText = new Map();
  const bySynonym = new Map();
  for (const tag of tags) {
    const simpleText = simplifyTag(tag.key);
    const line = synonymLine.get(tag.key);
    const sameText = bySimpleText.get(simpleText);
    const sameMeaning = line === undefined ? null : bySynonym.get(line);
    if (sameText) addIssue('spelling', tag.key, sameText.key, `"${tag.name}" is also written "${sameText.name}"`, tag.itemIds);
    else if (sameMeaning) addIssue('synonym', tag.key, sameMeaning.key, `"${tag.name}" means the same as "${sameMeaning.name}"`, tag.itemIds);
    else {
      const right = tag.itemIds.size <= TYPO_MOST_IMAGES && tag.key.length >= TYPO_SHORTEST && countInLibrary(tag.name) < ESTABLISHED_COUNT
        // A typo in the first letter is rare, but "cat ears" and "bat ears" are both real. Numbers differ on purpose.
        && tags.find((other) => other.itemIds.size >= tag.itemIds.size * TYPO_FACTOR && other.key[0] === tag.key[0]
          && other.key.replace(/\D/g, '') === tag.key.replace(/\D/g, '') && isOneLetterApart(tag.key, other.key));
      if (right) addIssue('typo', tag.key, right.key, `"${tag.name}" may be a typo of "${right.name}"`, tag.itemIds);
    }
    if (!sameText) bySimpleText.set(simpleText, tag);
    if (line !== undefined && !sameMeaning) bySynonym.set(line, tag);
  }

  const ignored = new Set(ignoredIds);
  const open = issues.filter((issue) => !ignored.has(issue.id));
  const issuesByItem = new Map();
  for (const issue of open) {
    for (const itemId of issue.itemIds) issuesByItem.set(itemId, [...(issuesByItem.get(itemId) || []), issue]);
  }
  return { tags, issues: open, onceTags: tags.filter((tag) => tag.itemIds.size === 1), ignoredCount: issues.length - open.length, issuesByItem };
}
