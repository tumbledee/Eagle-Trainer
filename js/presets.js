/*
 * Presets: the base grid layouts and the dataset types a plan starts from.
 *
 * Every plan gets all base layouts. The dataset type decides which of them are shown at
 * first, in which order, and with which goals. "primary" and "secondary" stand for the
 * user's own keywords; all other names are lists from the keyword library.
 *
 * A goal is [images per cell, importance]. Importance: 3 must, 2 should, 1 nice, 0 optional.
 * In plans with automatic goals (goals.js) the images only say how the images are shared out.
 * All goals are starting values and can be changed per cell, row or column.
 */

// Goals for single keywords. They apply in every layout that uses the keyword.
const KEYWORD_GOALS = {
  'viewAngle.side': [3, 3], 'viewAngle.behind': [3, 3], 'viewAngle.above': [1, 1], 'viewAngle.below': [1, 1],
  'framing.closeup': [1, 1], 'framing.wide': [1, 1], 'framing.lowerbody': [0, 0],
  'background.patterned': [1, 1],
  'subject.animal': [0, 0], 'subject.object': [1, 1], 'subject.nohumans': [1, 1],
};

// Goals for framing by view angle, from the slot board in the note "Dataset Overview Ideas".
const FRAMING_BY_ANGLE_GOALS = buildCellGoals(
  ['viewAngle.front', 'viewAngle.threequarter', 'viewAngle.side', 'viewAngle.behind', 'viewAngle.above', 'viewAngle.below'],
  {
    'framing.closeup': [[2, 1], [1, 1], [0, 0], [0, 0], [0, 0], [0, 0]],
    'framing.portrait': [[5, 2], [4, 2], [3, 3], [0, 0], [0, 0], [0, 0]],
    'framing.upperbody': [[5, 2], [4, 2], [3, 2], [3, 3], [1, 1], [1, 1]],
    'framing.cowboy': [[4, 2], [3, 2], [3, 2], [3, 2], [0, 0], [0, 0]],
    'framing.fullbody': [[3, 2], [3, 2], [3, 3], [3, 3], [0, 0], [0, 0]],
    'framing.wide': [[1, 1], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
    'framing.lowerbody': [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
  },
);

/** Turns a small table of goals into the { "keyword|keyword": goal } form that layouts use. */
function buildCellGoals(columnIds, rows) {
  const goals = {};
  for (const [rowId, values] of Object.entries(rows)) {
    values.forEach((goal, index) => { goals[cellKey(rowId, columnIds[index])] = goal; });
  }
  return goals;
}

/** Name of a cell. Sorted, so swapping rows and columns keeps the goals. */
function cellKey(firstKeywordId, secondKeywordId) {
  return [firstKeywordId, secondKeywordId].sort().join('|');
}

// The most useful grids for LoRA training. Rows fill themselves with the primary keywords.
const BASE_LAYOUTS = [
  { rows: 'primary', columns: 'viewAngle', goal: [3, 2] },
  { rows: 'primary', columns: 'framing', goal: [3, 2] },
  { rows: 'primary', columns: 'expression', goal: [2, 1] },
  { rows: 'primary', columns: 'pose', goal: [1, 1] },
  { rows: 'primary', columns: 'lighting', goal: [2, 2] },
  { rows: 'primary', columns: 'background', goal: [3, 2] },
  { rows: 'primary', columns: 'focus', goal: [1, 1] },
  { rows: 'primary', columns: 'clothing', goal: [1, 1] },
  { rows: 'primary', columns: 'secondary', goal: [2, 2] },
  { rows: 'primary', columns: 'primary', goal: [0, 0], aloneGoal: [10, 3], name: 'Primary keywords alone and together' },
  { rows: 'framing', columns: 'viewAngle', goal: [2, 2], cellGoals: FRAMING_BY_ANGLE_GOALS },
];

/*
 * images          Suggested images per primary keyword, a rule of thumb.
 * primaryLibrary  Fills the primary keywords from this library list. Types without one need names
 *                 only the user knows, such as characters.
 * shown           Base layouts shown at first, as "rows/columns". The first one opens.
 * keywordGoals    Goals that differ from KEYWORD_GOALS for this type.
 */
const DATASET_TYPES = [
  {
    id: 'blank', name: 'Empty', images: 25,
    description: 'No primary keywords. All base grids are ready in the Grid Layout tab.',
    primaryHint: 'your most important keywords',
    shown: ['primary/viewAngle', 'primary/framing'],
  },
  {
    id: 'character', name: 'Character', images: 25,
    description: 'One character. Checks that every outfit is seen from all sides and distances.',
    primaryHint: 'outfits and forms of the character', primaryLibrary: 'clothing',
    shown: ['primary/viewAngle', 'primary/framing', 'framing/viewAngle', 'primary/expression', 'primary/pose', 'primary/lighting'],
  },
  {
    id: 'multiCharacter', name: 'Multi-character', images: 30,
    description: 'Several characters in one LoRA. Compares them side by side and shows who appears together.',
    primaryHint: 'the characters', primaryExample: 'Alice',
    shown: ['primary/viewAngle', 'primary/framing', 'primary/primary', 'primary/expression', 'primary/clothing'],
  },
  {
    id: 'style', name: 'Style', images: 25,
    description: 'An art style. Needs many different subjects and scenes, also images without people.',
    primaryHint: 'the subjects', primaryLibrary: 'subject',
    keywordGoals: { 'subject.nohumans': [2, 2], 'subject.animal': [1, 1] },
    shown: ['primary/framing', 'primary/background', 'primary/lighting', 'primary/viewAngle'],
  },
  {
    id: 'clothing', name: 'Clothing', images: 20,
    description: 'A garment. Should be worn by different people, or the LoRA learns the wearer too.',
    primaryHint: 'the garments and their states', primaryLibrary: 'clothing',
    shown: ['primary/viewAngle', 'primary/framing', 'primary/pose', 'primary/background'],
  },
  {
    id: 'concept', name: 'Concept or pose', images: 20,
    description: 'One pose, object or action. Should appear with many characters, angles and backgrounds.',
    primaryHint: 'variants of the concept', primaryLibrary: 'pose',
    shown: ['primary/viewAngle', 'primary/framing', 'primary/background', 'primary/lighting'],
  },
  {
    id: 'multiConcept', name: 'Multi-concept', images: 30,
    description: 'Several concepts in one LoRA. Shows which concept has no images of its own and which only appear together.',
    primaryHint: 'the concepts', primaryExample: 'Witch hat',
    shown: ['primary/viewAngle', 'primary/primary', 'primary/framing', 'primary/background'],
  },
  {
    id: 'background', name: 'Background', images: 20,
    description: 'Places and scenery. Checks each location by light, view angle and framing.',
    primaryHint: 'the locations', primaryLibrary: 'location',
    keywordGoals: { 'location.scifi': [1, 1] },
    shown: ['primary/lighting', 'primary/viewAngle', 'primary/framing'],
  },
];
