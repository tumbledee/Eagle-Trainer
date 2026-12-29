/*
 * Captions: turns the Eagle tags of an image into the text of its .txt file.
 */

/**
 * Builds the caption: trigger word, then the training keywords, then the tags in Eagle's order.
 * Leaves out duplicates and excluded tags. Excluding "my_tag" also excludes "my tag" and
 * the other way round, whatever the underscore setting is (B-1).
 */
function buildCaption(tags, options, trainingKeywords = []) {
  const excluded = new Set(options.exclude.map(normalizeTag));
  const alreadyUsed = new Set();
  const caption = [];

  const addTag = (tag) => {
    let text = String(tag).trim();
    if (options.underscore === 'space') text = text.replace(/_/g, ' ');
    const key = normalizeTag(text);
    if (!key || alreadyUsed.has(key) || excluded.has(key)) return;
    alreadyUsed.add(key);
    caption.push(text);
  };

  if (options.trigger) addTag(options.trigger);
  trainingKeywords.forEach(addTag);
  (tags || []).forEach(addTag);
  return caption.join(', ');
}
