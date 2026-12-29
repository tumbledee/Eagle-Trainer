/*
 * Keyword editor: a list of keywords, one line each, and an empty line to add more.
 * Lines are dragged by their handle to change the order.
 * Used by the form for a new dataset and by the Keywords tab, so both look the same.
 */

class KeywordEditor {
  /**
   * onChange(removedKeyword) runs after every change; "keywords" then holds the new list.
   * confirmRemove asks for a second click, for keywords that are saved already.
   */
  constructor({ keywords = [], captionTitle = 'Word for the caption', confirmRemove = false, onChange = () => {} } = {}) {
    Object.assign(this, { captionTitle, confirmRemove, onChange });
    this.list = createNode('div');
    this.newInputs = this.createInputs({
      name: '', caption: 'same as keyword', include: 'same as keyword', exclude: 'none',
    });
    for (const input of Object.values(this.newInputs)) {
      input.onchange = () => {}; // A chosen tag hint calls this.
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        this.addNew();
      });
    }
    this.node = createNode('div', {},
      createNode('div', { className: 'keywordLine keywordHeads' }, ['', 'Keyword', 'Caption', 'Tags include', 'Tags exclude'].map((text) => createNode('span', { textContent: text }))),
      this.list,
      createNode('div', { className: 'keywordLine newKeyword' }, createNode('span'), Object.values(this.newInputs), createButton('Add', () => this.addNew(), { className: 'primary' })));
    this.setKeywords(keywords);
  }

  /** Creates the four inputs of a line. */
  createInputs(placeholders) {
    const create = (field, label, title) => createNode('input', { type: 'text', autocomplete: 'off', ariaLabel: label, title, placeholder: placeholders[field] });
    const inputs = {
      name: create('name', 'Keyword', 'Name of the keyword'),
      caption: create('caption', 'Caption', this.captionTitle),
      include: create('include', 'Tags include', 'An image with any of these Eagle tags has the keyword. Separate tags with commas'),
      exclude: create('exclude', 'Tags exclude', 'An image with any of these Eagle tags does not have the keyword. Separate tags with commas'),
    };
    TagHints.connect(inputs.include);
    TagHints.connect(inputs.exclude);
    return inputs;
  }

  /** Replaces the list and draws it. */
  setKeywords(keywords) {
    this.keywords = keywords;
    this.list.replaceChildren(...keywords.map((keyword) => this.createLine(keyword)));
  }

  /** Changes the list because of a click, and reports it. */
  changeKeywords(keywords, removedKeyword = null) {
    this.setKeywords(keywords);
    this.onChange(removedKeyword);
  }

  /** Empties the line for a new keyword. */
  clearNew() {
    for (const input of Object.values(this.newInputs)) input.value = '';
    TagHints.hide();
  }

  /** Adds what is typed in the empty line. Returns false if tags or a caption have no keyword. */
  addNew(keepFocus = true) {
    const { name, caption, include, exclude } = this.newInputs;
    const keywordName = name.value.trim();
    if (!keywordName) {
      const isEmpty = ![caption, include, exclude].some((input) => input.value.trim());
      if (keepFocus || !isEmpty) {
        app.say('Type a keyword first.');
        name.focus();
      }
      return isEmpty;
    }
    const keyword = createKeyword(keywordName, parseTagList(include.value));
    keyword.noneOf = parseTagList(exclude.value);
    keyword.trainingWord = caption.value.trim() || keywordName;
    this.clearNew();
    app.say('');
    this.changeKeywords([...this.keywords, keyword]);
    if (keepFocus) name.focus();
    return true;
  }

  /** Draws a keyword of the list. Every field can be changed. */
  createLine(keyword) {
    const inputs = this.createInputs({ name: '', caption: 'none', include: 'none', exclude: 'none' });
    const [unknownInclude, unknownExclude] = [0, 1].map(() => createNode('small', { className: 'unknown' }));
    const show = () => {
      inputs.name.value = keyword.name;
      inputs.caption.value = keyword.trainingWord;
      inputs.include.value = keyword.anyOf.join(', ');
      inputs.exclude.value = keyword.noneOf.join(', ');
      // Predefined lists hold many tags on purpose, and a subfolder needs no tag at all.
      const describeUnknown = (tags) => {
        const unknown = keyword.fromLibrary || keyword.folderId ? [] : TagHints.findUnknown(tags);
        return unknown.length ? `Not in your library: ${unknown.join(', ')}` : '';
      };
      unknownInclude.textContent = describeUnknown(keyword.anyOf);
      unknownExclude.textContent = describeUnknown(keyword.noneOf);
    };
    /** Makes an input change the keyword. */
    const connect = (input, change) => {
      input.onchange = () => {
        change(input.value);
        show();
        this.onChange(null);
      };
    };
    connect(inputs.name, (value) => {
      const newName = value.trim() || keyword.name;
      // Caption and tag follow the name until they are changed on their own.
      if (keyword.trainingWord === keyword.name) keyword.trainingWord = newName;
      if (keyword.anyOf.length === 1 && keyword.anyOf[0] === keyword.name) keyword.anyOf = [newName];
      keyword.name = newName;
    });
    connect(inputs.caption, (value) => { keyword.trainingWord = value.trim(); });
    connect(inputs.include, (value) => { keyword.anyOf = parseTagList(value); });
    connect(inputs.exclude, (value) => { keyword.noneOf = parseTagList(value); });
    show();

    const handle = createDragHandle(this.list, (from, to) => {
      const keywords = [...this.keywords];
      keywords.splice(to, 0, ...keywords.splice(from, 1));
      this.changeKeywords(keywords);
    });
    const removeKeyword = () => this.changeKeywords(this.keywords.filter((other) => other !== keyword), keyword);
    const remove = this.confirmRemove ? createConfirmButton('Remove', 'Sure?', removeKeyword) : createButton('Remove', removeKeyword);

    return createNode('div', { className: 'keywordLine' },
      handle,
      createNode('div', {}, inputs.name, keyword.folderId ? createNode('small', { className: 'muted', textContent: 'and all images in its subfolder' }) : null),
      inputs.caption,
      createNode('div', {}, inputs.include, unknownInclude, this.createAlsoNeeded(keyword)),
      createNode('div', {}, inputs.exclude, unknownExclude),
      remove);
  }

  /** Shows tags that must all be present. Older versions had a field for them, so the rule must stay visible. */
  createAlsoNeeded(keyword) {
    if (!keyword.allOf.length) return null;
    const line = createNode('small', { className: 'alsoNeeded' }, `Also needs all of: ${keyword.allOf.join(', ')} `,
      createButton('Clear', () => {
        keyword.allOf = [];
        line.remove();
        this.onChange(null);
      }));
    return line;
  }
}
