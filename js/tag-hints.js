/*
 * Tag hints: offers the tags of the open Eagle library while typing, and marks tags it does not have.
 */

const HINTS_SHOWN = 10;

const TagHints = {
  tags: new Map(), // normalized tag -> { name, count }
  status: 'Tags are being read from Eagle…',
  input: null,     // Input the hints belong to
  markedIndex: -1, // Hint chosen with the arrow keys, -1 for none

  /** Reads the tags from Eagle again. The result is also shown as text, so a failure is visible. */
  async load() {
    try {
      const { tags, source } = await loadLibraryTags();
      this.tags = new Map(tags.map((tag) => [normalizeTag(tag.name), tag]));
      this.status = tags.length ? `Suggestions: ${countText(tags.length, 'tag')} from your Eagle library${source}.` : 'Your Eagle library has no tags yet, so there are no suggestions.';
    } catch (error) {
      console.warn('No tag hints', error);
      this.tags = new Map();
      this.status = `No suggestions, because Eagle's tags could not be read: ${error.message}`;
    }
    for (const node of document.querySelectorAll('.tagStatus')) node.textContent = this.status;
  },

  /** Creates the line that tells where the suggestions come from. load() keeps it current. */
  createStatus() {
    return createNode('p', { className: 'muted tagStatus', textContent: this.status });
  },

  /** Lists the tags that no image in the library has. Empty while the tags are not loaded. */
  findUnknown(tags) {
    return this.tags.size ? tags.filter((tag) => !this.tags.has(normalizeTag(tag))) : [];
  },

  /** Tells how many images have a tag. 0 if the library does not have it. */
  countOf(tag) {
    const known = this.tags.get(normalizeTag(tag));
    return known ? known.count : 0;
  },

  /** Makes an input offer hints. */
  connect(input) {
    input.autocomplete = 'off'; // The browser must not mix in words typed earlier.
    input.addEventListener('input', () => this.show(input));
    input.addEventListener('focus', () => { if (!input.value) this.show(input); });
    input.addEventListener('blur', () => this.hide());
    input.addEventListener('keydown', (event) => this.handleKey(event, input));
  },

  hide() {
    byId('tagHints').hidden = true;
    this.markedIndex = -1;
  },

  /** Arrow up and down move through the hints, Enter takes the marked one, Escape closes the list. */
  handleKey(event, input) {
    if (event.isComposing) return;
    const hints = byId('tagHints');
    if (event.key === 'Escape') this.hide();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); // The cursor would jump to the start or end of the text.
      if (hints.hidden) this.show(input);
      if (!hints.hidden) this.mark(this.markedIndex + (event.key === 'ArrowDown' ? 1 : -1));
    }
    if (event.key === 'Enter' && !hints.hidden && this.markedIndex >= 0) {
      event.preventDefault();
      event.stopImmediatePropagation(); // Enter would also add the unfinished keyword.
      this.take(hints.children[this.markedIndex].dataset.tagName);
    }
  },

  /** Marks a hint. After the last one comes the first, and the other way round. */
  mark(index) {
    const { children } = byId('tagHints');
    if (index < 0) this.markedIndex = children.length - 1;
    else this.markedIndex = index % children.length;
    [...children].forEach((hint, position) => hint.classList.toggle('marked', position === this.markedIndex));
  },

  /** Finds tags for a typed word: those that start with it first, then the most used. Without a word, the most used tags. */
  find(typed, usedTags) {
    const startsWithWord = (key) => key.startsWith(typed) || key.includes(` ${typed}`);
    return [...this.tags].filter(([key]) => key.includes(typed) && key !== typed && !usedTags.has(key))
      .sort(([firstKey, first], [secondKey, second]) => startsWithWord(secondKey) - startsWithWord(firstKey) || second.count - first.count)
      .slice(0, HINTS_SHOWN).map(([, tag]) => tag);
  },

  /** Shows the tags that fit the word being typed. */
  show(input) {
    this.input = input;
    this.markedIndex = -1;
    const typed = normalizeTag(input.value.slice(0, input.selectionStart).split(',').pop());
    const matches = this.find(typed, new Set(parseTagList(input.value).map(normalizeTag)));
    const hints = byId('tagHints');
    hints.hidden = !matches.length;
    if (!matches.length) return;
    hints.replaceChildren(...matches.map((tag) => createNode('button', {
      type: 'button', tabIndex: -1, data: { tagName: tag.name },
      // "mousedown" comes before the input loses the focus, so it is not saved half typed.
      onmousedown: (event) => { event.preventDefault(); this.take(tag.name); },
    }, tag.name, createNode('small', { textContent: tag.count ? countText(tag.count, 'image') : '' }))));
    const box = input.getBoundingClientRect();
    hints.style.left = `${Math.max(0, Math.min(box.left, window.innerWidth - 280))}px`;
    // Above the input if there is no room below, so the input stays readable.
    const hasRoomBelow = box.bottom + 4 + hints.offsetHeight <= window.innerHeight;
    hints.style.top = `${Math.max(0, hasRoomBelow ? box.bottom + 4 : box.top - hints.offsetHeight - 4)}px`;
  },

  /** Replaces the unfinished word with a tag and saves the input. */
  take(tagName) {
    const { input } = this;
    const cursor = input.selectionStart;
    const before = input.value.slice(0, cursor).split(',').slice(0, -1).map((part) => part.trim());
    const after = parseTagList(input.value.slice(cursor).split(',').slice(1).join(','));
    input.value = [...before, tagName, ...after].join(', ');
    this.hide();
    input.onchange();
  },
};
