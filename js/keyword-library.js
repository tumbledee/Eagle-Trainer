/*
 * Keyword library: the plugin's own list of variation keywords, sorted into topics.
 * Every plan gets a copy of all lists, so editing a plan never changes this file.
 *
 * Each entry is [id, name, tags, training word]. An image has the keyword when it carries at
 * least one of the tags. Tags follow Danbooru names; upper case and underscores do not matter.
 * The training word is written into the caption when the keyword was set by hand and the image
 * has none of the tags. It defaults to the first tag. '' means there is no single fitting word.
 */

const KEYWORD_LIBRARY = [
  {
    id: 'framing', name: 'Framing', keywords: [
      ['closeup', 'Close-up', ['close-up', 'extreme close-up']],
      ['portrait', 'Portrait', ['portrait']],
      ['upperbody', 'Upper body', ['upper body']],
      ['cowboy', 'Cowboy shot', ['cowboy shot']],
      ['fullbody', 'Full body', ['full body']],
      ['wide', 'Wide shot', ['wide shot', 'very wide shot']],
      ['lowerbody', 'Lower body', ['lower body']],
    ],
  },
  {
    id: 'viewAngle', name: 'View angle', keywords: [
      ['front', 'Front', ['front view', 'from front', 'straight-on'], 'straight-on'],
      ['threequarter', '3/4 view', ['three-quarter view', '3/4 view']],
      ['side', 'From side', ['from side', 'side view', 'profile']],
      ['behind', 'From behind', ['from behind', 'back view']],
      ['above', 'From above', ['from above', 'high angle', "bird's-eye view"]],
      ['below', 'From below', ['from below', 'low angle', "worm's-eye view"]],
    ],
  },
  {
    id: 'focus', name: 'Focus position', keywords: [
      ['face', 'Face', ['face focus', 'eye focus', 'mouth focus']],
      ['chest', 'Chest', ['breast focus', 'pectoral focus']],
      ['hands', 'Hands', ['hand focus']],
      ['back', 'Back', ['back focus']],
      ['hips', 'Hips', ['hip focus', 'ass focus']],
      ['legs', 'Legs', ['leg focus', 'thigh focus']],
      ['feet', 'Feet', ['foot focus']],
      ['object', 'Object', ['object focus', 'weapon focus', 'food focus', 'vehicle focus'], 'object focus'],
      ['animal', 'Animal', ['animal focus']],
    ],
  },
  {
    // Only bright or dark on purpose: finer light is not worth tagging (User, 2026-12-23).
    id: 'lighting', name: 'Lighting', keywords: [
      ['bright', 'Bright', ['day', 'morning', 'sunlight', 'sunbeam', 'dappled sunlight'], 'bright'],
      ['dark', 'Dark', ['dark', 'night', 'night sky', 'moonlight', 'dappled moonlight', 'dim lighting', 'chiaroscuro']],
    ],
  },
  {
    id: 'background', name: 'Background', keywords: [
      ['simple', 'Simple', ['simple background', 'white background', 'grey background', 'black background', 'gradient background', 'transparent background', 'two-tone background']],
      ['indoors', 'Indoors', ['indoors']],
      ['outdoors', 'Outdoors', ['outdoors']],
      ['patterned', 'Abstract or patterned', ['abstract background', 'patterned background', 'floral background', 'starry background']],
    ],
  },
  {
    id: 'pose', name: 'Pose', keywords: [
      ['standing', 'Standing', ['standing', 'standing on one leg']],
      ['sitting', 'Sitting', ['sitting', 'seiza', 'wariza', 'indian style']],
      ['kneeling', 'Kneeling', ['kneeling', 'on one knee']],
      ['squatting', 'Squatting', ['squatting']],
      ['lying', 'Lying', ['lying', 'on back', 'on stomach', 'on side']],
      ['leaning', 'Leaning', ['leaning forward', 'leaning back', 'leaning to the side', 'against wall'], 'leaning'],
      ['moving', 'Walking or running', ['walking', 'running'], ''],
      ['airborne', 'Jumping or floating', ['jumping', 'floating', 'flying', 'midair', 'falling'], ''],
      ['action', 'Action', ['fighting stance', 'fighting', 'battle', 'dancing', 'kicking', 'punching'], ''],
    ],
  },
  {
    id: 'expression', name: 'Expression', keywords: [
      ['neutral', 'Neutral', ['expressionless', 'neutral expression']],
      ['smile', 'Smile', ['smile', 'light smile', 'grin']],
      ['laughing', 'Laughing', ['laughing', 'happy', ':d']],
      ['angry', 'Angry', ['angry', 'annoyed', 'glaring', 'clenched teeth']],
      ['sad', 'Sad', ['sad', 'crying', 'tears', 'frown']],
      ['surprised', 'Surprised or scared', ['surprised', 'scared', 'wide-eyed']],
      ['embarrassed', 'Embarrassed', ['embarrassed', 'blush']],
      ['closedeyes', 'Closed eyes', ['closed eyes']],
      ['openmouth', 'Open mouth', ['open mouth']],
    ],
  },
  {
    id: 'gaze', name: 'Gaze', keywords: [
      ['viewer', 'At viewer', ['looking at viewer']],
      ['away', 'Away or to the side', ['looking away', 'looking to the side', 'looking afar']],
      ['back', 'Looking back', ['looking back']],
      ['up', 'Up', ['looking up']],
      ['down', 'Down', ['looking down']],
      ['another', 'At someone or something', ['looking at another', 'looking at object']],
    ],
  },
  {
    id: 'clothing', name: 'Clothing type', keywords: [
      ['casual', 'Casual', ['casual', 'hoodie', 't-shirt', 'jeans', 'sweater']],
      ['uniform', 'Uniform', ['school uniform', 'serafuku', 'military uniform', 'maid', 'uniform'], 'uniform'],
      ['formal', 'Formal', ['formal', 'suit', 'evening gown', 'wedding dress']],
      ['dress', 'Dress', ['dress', 'sundress']],
      ['traditional', 'Traditional', ['japanese clothes', 'kimono', 'yukata', 'chinese clothes', 'hanfu'], 'traditional clothes'],
      ['armor', 'Armor', ['armor', 'bodysuit', 'mecha musume']],
      ['swimwear', 'Swimwear', ['swimsuit', 'bikini', 'one-piece swimsuit', 'swim trunks']],
      ['outerwear', 'Outerwear', ['coat', 'jacket', 'cape', 'cloak']],
    ],
  },
];

// Lists that only fill the primary keywords of a preset. They are no variation lists.
const PRESET_LISTS = [
  {
    id: 'subject', name: 'Subject', keywords: [
      ['onewoman', 'One woman', ['1girl']],
      ['oneman', 'One man', ['1boy']],
      ['several', 'Several people', ['2girls', '3girls', '4girls', '5girls', '6+girls', 'multiple girls', '2boys', '3boys', '4boys', '5boys', '6+boys', 'multiple boys', 'crowd'], ''],
      ['nohumans', 'No people', ['no humans', 'scenery', 'landscape']],
      ['animal', 'Animal or creature', ['animal', 'animal focus', 'creature', 'monster', 'dragon']],
      ['object', 'Object or still life', ['still life', 'object focus', 'food focus', 'vehicle focus']],
    ],
  },
  {
    id: 'location', name: 'Location', keywords: [
      ['room', 'Room', ['bedroom', 'living room', 'kitchen', 'bathroom', 'room', 'office'], 'indoors'],
      ['public', 'Public interior', ['classroom', 'library', 'cafe', 'restaurant', 'shop', 'hallway', 'train interior'], 'indoors'],
      ['city', 'City or street', ['city', 'cityscape', 'street', 'alley', 'town', 'skyline']],
      ['village', 'Village or countryside', ['village', 'rural', 'field', 'farm'], 'rural'],
      ['forest', 'Forest', ['forest', 'nature', 'bamboo forest', 'jungle']],
      ['water', 'Beach or water', ['beach', 'ocean', 'lake', 'river', 'waterfall'], 'water'],
      ['mountain', 'Mountain', ['mountain', 'mountainous horizon', 'cliff']],
      ['historic', 'Castle, ruins or shrine', ['castle', 'ruins', 'shrine', 'temple', 'church'], ''],
      ['scifi', 'Science fiction', ['science fiction', 'cyberpunk', 'space', 'spacecraft interior']],
    ],
  },
];

// What each keyword is meant for. Shows when the mouse rests on it, until the user writes an own text.
const KEYWORD_DESCRIPTIONS = {
  'framing.closeup': 'The face or a single detail fills the picture.',
  'framing.portrait': 'Head and shoulders.',
  'framing.upperbody': 'From the head to about the waist.',
  'framing.cowboy': 'From the head to about the middle of the thighs.',
  'framing.fullbody': 'The whole figure, from head to feet.',
  'framing.wide': 'The figure is small and the surroundings take up most of the picture.',
  'framing.lowerbody': 'From the waist down, without the head.',
  'viewAngle.front': 'The viewer looks straight at the front of the figure.',
  'viewAngle.threequarter': 'The figure is turned halfway between front and side.',
  'viewAngle.side': 'The figure is seen from the side, in profile.',
  'viewAngle.behind': 'The back of the figure faces the viewer.',
  'viewAngle.above': 'The viewer looks down at the figure.',
  'viewAngle.below': 'The viewer looks up at the figure.',
  'focus.face': 'The picture centers on the face, eyes or mouth.',
  'focus.chest': 'The picture centers on the chest.',
  'focus.hands': 'The picture centers on the hands. Useful for clean hands.',
  'focus.back': 'The picture centers on the back.',
  'focus.hips': 'The picture centers on the hips.',
  'focus.legs': 'The picture centers on the legs or thighs.',
  'focus.feet': 'The picture centers on the feet or shoes.',
  'focus.object': 'The picture centers on a thing, such as a weapon, food or a vehicle.',
  'focus.animal': 'The picture centers on an animal.',
  'lighting.bright': 'Daylight or another bright scene.',
  'lighting.dark': 'Night or another dark scene, also with strong shadows.',
  'background.simple': 'One color, a gradient or nothing behind the figure.',
  'background.indoors': 'Inside a building or room.',
  'background.outdoors': 'Outside, in nature or a city.',
  'background.patterned': 'Shapes, patterns or effects instead of a real place.',
  'pose.standing': 'The figure stands.',
  'pose.sitting': 'The figure sits, on a seat or on the ground.',
  'pose.kneeling': 'The figure rests on one or both knees.',
  'pose.squatting': 'Knees bent deeply, with only the feet on the ground.',
  'pose.lying': 'The figure lies on the back, stomach or side.',
  'pose.leaning': 'The body leans forward, back, to the side or against something.',
  'pose.moving': 'The figure walks or runs.',
  'pose.airborne': 'The feet are off the ground: jumping, floating, flying or falling.',
  'pose.action': 'Fast or strong movement, such as fighting or dancing.',
  'expression.neutral': 'No clear emotion.',
  'expression.smile': 'A smile or grin.',
  'expression.laughing': 'Laughing or openly happy.',
  'expression.angry': 'Angry, annoyed or glaring.',
  'expression.sad': 'Sad or crying.',
  'expression.surprised': 'Surprised or frightened, often with wide eyes.',
  'expression.embarrassed': 'Embarrassed or blushing.',
  'expression.closedeyes': 'Both eyes are closed.',
  'expression.openmouth': 'The mouth is open, whatever the emotion.',
  'gaze.viewer': 'The eyes look at the viewer.',
  'gaze.away': 'The eyes look past the viewer, to the side or far away.',
  'gaze.back': 'The figure is turned away and looks back over the shoulder.',
  'gaze.up': 'The eyes look up.',
  'gaze.down': 'The eyes look down.',
  'gaze.another': 'The eyes look at another figure or a thing in the picture.',
  'clothing.casual': 'Everyday clothes, such as a hoodie, T-shirt or jeans.',
  'clothing.uniform': 'Clothes of a school, army or job.',
  'clothing.formal': 'Clothes for special occasions, such as a suit or evening gown.',
  'clothing.dress': 'A dress that is neither formal nor traditional.',
  'clothing.traditional': 'Traditional clothes of a culture, such as a kimono or hanfu.',
  'clothing.armor': 'Armor, a combat suit or mechanical parts.',
  'clothing.swimwear': 'Clothes for swimming.',
  'clothing.outerwear': 'A layer worn on top, such as a coat, jacket or cape.',
  'subject.onewoman': 'Exactly one female figure.',
  'subject.oneman': 'Exactly one male figure.',
  'subject.several': 'Two or more figures.',
  'subject.nohumans': 'Scenery or things without any person.',
  'subject.animal': 'An animal, monster or other creature is the subject.',
  'subject.object': 'Things are the subject, without a figure.',
  'location.room': 'A private room or an office.',
  'location.public': 'The inside of a public place, such as a school, cafe or train.',
  'location.city': 'Streets, buildings or a skyline.',
  'location.village': 'A village, fields or a farm.',
  'location.forest': 'Woods, a jungle or other dense nature.',
  'location.water': 'By or in the sea, a lake or a river.',
  'location.mountain': 'Mountains or cliffs, near or on the horizon.',
  'location.historic': 'Old buildings, such as a castle, ruins, a temple or a church.',
  'location.scifi': 'Futuristic places, a space scene or a spacecraft.',
};

// Variation lists of versions before 2.4. Existing datasets keep them until the user updates the lists.
const RETIRED_LIST_IDS = ['cameraEffect', 'depth', 'composition', 'timeOfDay', 'weather', 'season', 'location', 'arms', 'subject', 'palette', 'medium'];

/** Returns one library list in the form a plan stores, with keyword ids such as "framing.portrait". */
function copyLibraryGroup(libraryGroupId) {
  const source = [...KEYWORD_LIBRARY, ...PRESET_LISTS].find((group) => group.id === libraryGroupId);
  if (!source) throw new Error(`Unknown keyword list: ${libraryGroupId}`);
  return {
    id: source.id,
    name: source.name,
    tier: 'variation',
    training: true,
    keywords: source.keywords.map(([id, name, tags, trainingWord = tags[0]]) => ({
      id: `${source.id}.${id}`, name, anyOf: [...tags], allOf: [], noneOf: [], trainingWord, fromLibrary: true,
    })),
  };
}
