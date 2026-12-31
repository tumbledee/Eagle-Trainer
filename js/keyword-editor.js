/*
 * Keyword editor: a list of keywords, one line each, and an empty line to add more.
 * Lines are dragged by their handle to change the order, or to move them to a linked list.
 * Headings can group the lines: each heading is a box with its keywords, and the keywords without one follow below.
 * Used by the form for a new dataset and by the Keywords tab, so both look the same.
 */

class KeywordEditor {
  /**
   * onChange(removedKeyword) runs after every change; "keywords" and "headings" then hold the new lists.
   * A move to a linked list changes both editors, but only runs onChange of the one the line came from.
   * confirmRemove asks for a second click, for keywords that are saved already.
   * onFold() runs after a heading was folded up or down.
   * hasHeadings allows headings. "title" is the name of the list, for messages.
   */
  constructor({ title = '', keywords = [], headings = [], hasHeadings = false, captionTitle = 'Word for the caption', confirmRemove = false, onChange = () => {}, onFold = () => {} } = {}) {
    Object.assign(this, { title, hasHeadings, captionTitle, confirmRemove, onChange, onFold });
    this.linkedEditors = [this];
    this.list = createNode('div');
    this.newInputs = this.createInputs({
      name: '', caption: 'same as keyword', include: 'same as keyword', exclude: 'none', description: 'no description',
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
      hasHeadings ? createButton('Add heading', () => this.addHeading(), { className: 'quiet addHeading', title: 'Adds a box with a heading. Drag keywords into it' }) : null,
      createNode('div', { className: 'keywordLine keywordHeads' }, ['', 'Keyword', 'Caption', 'Tags include', 'Tags exclude', 'Description'].map((text) => createNode('span', { textContent: text }))),
      this.list,
      createNode('div', { className: 'keywordLine newKeyword' }, createNode('span'), Object.values(this.newInputs), createButton('Add', () => this.addNew(), { className: 'primary' })));
    this.setKeywords(keywords, headings);
  }

  /** Lets lines be dragged between these editors, given from top to bottom. */
  static link(editors) {
    for (const editor of editors) {
      editor.linkedEditors = editors;
      editor.setKeywords(editor.keywords, editor.headings); // The hints of the handles name the other list now.
    }
  }

  /** Creates the inputs of a line. */
  createInputs(placeholders) {
    const create = (field, label, title) => createNode('input', { type: 'text', autocomplete: 'off', ariaLabel: label, title, placeholder: placeholders[field] });
    const inputs = {
      name: create('name', 'Keyword', 'Name of the keyword'),
      caption: create('caption', 'Caption', this.captionTitle),
      include: create('include', 'Tags include', 'An image with any of these Eagle tags has the keyword. Separate tags with commas'),
      exclude: create('exclude', 'Tags exclude', 'An image with any of these Eagle tags does not have the keyword. Separate tags with commas'),
      description: create('description', 'Description', 'What the keyword is meant for. Shows when the mouse rests on the keyword'),
    };
    TagHints.connect(inputs.include);
    TagHints.connect(inputs.exclude);
    return inputs;
  }

  /** Replaces the list and draws it. */
  setKeywords(keywords, headings = []) {
    this.keywords = keywords;
    this.headings = headings;
    this.list.replaceChildren(...splitByHeading(keywords, headings).flatMap(({ heading, keywords: ownKeywords }) => {
      const lines = ownKeywords.map((keyword) => this.createLine(keyword));
      if (heading) return [this.createHeadingBox(heading, lines)];
      if (!headings.length) return lines;
      return [createNode('div', { className: 'headingGroup noHeading' },
        createNode('div', { className: 'keywordLine headingLine' }, createNode('span', { textContent: NO_HEADING_NAME })), lines)];
    }));
  }

  /** All lines from top to bottom, in the order of listEntries(). */
  getLines() {
    return [...this.list.querySelectorAll('.keywordLine')];
  }

  /**
   * Lists what the lines show from top to bottom, as { keyword }, { heading } or { isRest: true }.
   * The last one is the title above the keywords without a heading. It is only there if the list has headings.
   */
  listEntries(hasRest = this.headings.length > 0) {
    return splitByHeading(this.keywords, this.headings).flatMap(({ heading, keywords }) => [
      ...(heading ? [{ heading }] : hasRest ? [{ isRest: true }] : []),
      ...keywords.map((keyword) => ({ keyword })),
    ]);
  }

  /** Takes over lines in a new order and draws them. Each keyword then belongs to the heading above it. */
  setEntries(entries) {
    let heading = null;
    for (const entry of entries) {
      if (entry.heading) heading = entry.heading;
      else if (entry.isRest) heading = null;
      else if (heading) entry.keyword.headingId = heading.id;
      else delete entry.keyword.headingId;
    }
    this.setKeywords(entries.map((entry) => entry.keyword).filter(Boolean), entries.map((entry) => entry.heading).filter(Boolean));
  }

  /** Changes the list because of a click, and reports it. */
  changeEntries(entries, removedKeyword = null) {
    this.setEntries(entries);
    this.onChange(removedKeyword);
  }

  /** Adds a heading below the other ones, ready to type its name. */
  addHeading() {
    const entries = this.listEntries(true);
    const position = entries.findIndex((entry) => entry.isRest);
    entries.splice(position, 0, { heading: { id: createId('heading'), name: 'New heading' } });
    this.changeEntries(entries);
    const input = this.getLines()[position].querySelector('input');
    input.focus();
    input.select();
  }

  /** Empties the line for a new keyword. */
  clearNew() {
    for (const input of Object.values(this.newInputs)) input.value = '';
    TagHints.hide();
  }

  /** Adds what is typed in the empty line. Returns false if tags or a caption have no keyword. */
  addNew(keepFocus = true) {
    const { name, caption, include, exclude, description } = this.newInputs;
    const keywordName = name.value.trim();
    if (!keywordName) {
      const isEmpty = ![caption, include, exclude, description].some((input) => input.value.trim());
      if (keepFocus || !isEmpty) {
        app.say('Type a keyword first.');
        name.focus();
      }
      return isEmpty;
    }
    const keyword = createKeyword(keywordName, parseTagList(include.value));
    keyword.noneOf = parseTagList(exclude.value);
    keyword.trainingWord = caption.value.trim() || keywordName;
    if (description.value.trim()) keyword.description = description.value.trim();
    this.clearNew();
    app.say('');
    this.changeEntries([...this.listEntries(), { keyword }]);
    if (keepFocus) name.focus();
    return true;
  }

  /** Draws a keyword of the list. Every field can be changed. */
  createLine(keyword) {
    const inputs = this.createInputs({ name: '', caption: 'none', include: 'none', exclude: 'none', description: 'no description' });
    const nameField = this.createField(inputs.name);
    const includeField = this.createField(inputs.include);
    const excludeField = this.createField(inputs.exclude);
    if (keyword.folderId) nameField.showMark('📁', 'All images in its subfolder have this keyword too');
    const show = () => {
      inputs.name.value = keyword.name;
      inputs.caption.value = keyword.trainingWord;
      inputs.include.value = keyword.anyOf.join(', ');
      inputs.exclude.value = keyword.noneOf.join(', ');
      inputs.description.value = getKeywordDescription(keyword);
      // Predefined lists hold many tags on purpose, and a subfolder needs no tag at all.
      const describeUnknown = (tags) => {
        const unknown = keyword.fromLibrary || keyword.folderId ? [] : TagHints.findUnknown(tags);
        return unknown.length ? `Not in your library: ${unknown.join(', ')}` : '';
      };
      includeField.showMark('!', describeUnknown(keyword.anyOf));
      excludeField.showMark('!', describeUnknown(keyword.noneOf));
      // The fields are short, so resting the mouse on a description shows all of it.
      if (inputs.description.value) inputs.description.title = inputs.description.value;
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
    connect(inputs.description, (value) => { keyword.description = value.trim(); });
    show();

    const removeKeyword = () => this.changeEntries(this.listEntries().filter((entry) => entry.keyword !== keyword), keyword);
    const remove = this.confirmRemove ? createConfirmButton('Remove', 'Sure?', removeKeyword) : createButton('Remove', removeKeyword);

    return createNode('div', { className: 'keywordLine' },
      this.createHandle('Drag to change the order, or use the arrow keys. The order is also the order in the grids and captions'),
      nameField.node,
      inputs.caption,
      createNode('div', {}, includeField.node, this.createAlsoNeeded(keyword)),
      excludeField.node,
      inputs.description,
      remove);
  }

  /** Puts an input into a box that can show a small mark inside of it, so that hints need no line of their own. */
  createField(input) {
    const mark = createNode('span', { className: 'fieldMark', hidden: true });
    const node = createNode('div', { className: 'field' }, input, mark);
    /** Shows the mark with a text for the mouse. Without a text it is hidden. */
    const showMark = (sign, text) => {
      Object.assign(mark, { textContent: sign, title: text, hidden: !text });
      node.classList.toggle('problem', Boolean(text) && sign === '!');
    };
    return { node, showMark };
  }

  /** Draws the box of a heading with its lines. It can be folded up. */
  createHeadingBox(heading, lines) {
    const box = createNode('div', { className: 'headingGroup' });
    const foldButton = createButton('', () => this.fold(heading, !heading.isFolded), { className: 'foldArrow' });
    const count = createNode('span', { className: 'count', textContent: countText(lines.length, 'keyword') });
    box.showFolded = () => {
      box.classList.toggle('folded', Boolean(heading.isFolded));
      foldButton.textContent = heading.isFolded ? '▸' : '▾';
      foldButton.title = heading.isFolded ? 'Show its keywords' : 'Hide its keywords';
      foldButton.ariaExpanded = String(!heading.isFolded);
    };
    box.append(this.createHeadingLine(heading, foldButton, count), ...lines,
      ...(lines.length ? [] : [createNode('p', { className: 'hint emptyHeading', textContent: 'Drag keywords here.' })]));
    box.dataset.headingId = heading.id;
    box.showFolded();
    return box;
  }

  /** Folds a heading up or down. */
  fold(heading, isFolded) {
    heading.isFolded = isFolded;
    this.list.querySelector(`[data-heading-id="${heading.id}"]`).showFolded();
    this.onFold();
  }

  /** Removes a heading. Its keywords stay, without a heading. */
  removeHeading(heading) {
    this.headings = this.headings.filter((other) => other !== heading);
    this.changeEntries(this.listEntries());
  }

  /** Draws the line with the name of a heading. */
  createHeadingLine(heading, foldButton, count) {
    const input = createNode('input', {
      type: 'text', autocomplete: 'off', value: heading.name, ariaLabel: 'Heading', title: 'Name of the heading',
      onchange: () => {
        heading.name = input.value.trim() || heading.name;
        input.value = heading.name;
        this.onChange(null);
      },
    });
    return createNode('div', { className: 'keywordLine headingLine' },
      this.createHandle('Drag to move the heading with its keywords, or use the arrow keys'),
      foldButton, input, count,
      createButton('Remove', () => this.removeHeading(heading), { title: 'Its keywords stay' }));
  }

  // ---- Moving lines ----

  /** Tells whether a keyword or heading may land in a gap of an editor. Hidden places in a folded heading do not count. */
  canLand(from, editor, gap) {
    const entry = editor.listEntries()[gap];
    if (this.isHeadingAt(from)) return editor.headings.length ? Boolean(entry && !entry.keyword) : gap === 0;
    if (gap === 0) return !(entry && entry.heading);
    return editor.getLines()[gap - 1].offsetParent !== null;
  }

  /** Finds where the bar for a gap is drawn: before the box for a heading, else below the line above. */
  getMark(from, editor, gap) {
    const lines = editor.getLines();
    if (this.isHeadingAt(from)) return { element: lines[gap].closest('.headingGroup') || lines[gap], isAfter: false };
    return gap ? { element: lines[gap - 1], isAfter: true } : { element: lines[0], isAfter: false };
  }

  /** Unfolds the heading that hides a line. */
  showLine(position) {
    const { keyword } = this.listEntries()[position];
    const heading = keyword && this.headings.find((entry) => entry.id === keyword.headingId);
    if (heading && heading.isFolded) this.fold(heading, false);
  }

  /** Tells whether a line is a heading. */
  isHeadingAt(position) {
    const entry = this.listEntries()[position];
    return Boolean(entry && entry.heading);
  }

  /** Counts the lines that move together: a heading takes its keywords along. */
  countMoving(from) {
    if (!this.isHeadingAt(from)) return 1;
    const entries = this.listEntries();
    const next = entries.findIndex((entry, position) => position > from && !entry.keyword);
    return (next < 0 ? entries.length : next) - from;
  }

  /** Creates the handle of a line. */
  createHandle(title) {
    return createDragHandle(this, {
      title: this.linkedEditors.length > 1 ? `${title}. It can also go to the other list` : title,
      getTargets: () => this.linkedEditors,
      countLines: (from) => this.countMoving(from),
      canLand: (from, editor, gap) => this.canLand(from, editor, gap),
      getMark: (from, editor, gap) => this.getMark(from, editor, gap),
      onMove: (from, editor, gap) => this.moveLines(from, editor, gap),
      showLine: (editor, position) => editor.showLine(position),
    });
  }

  /** Moves a keyword, or a heading with its keywords, before line "gap" of this or a linked editor. */
  moveLines(from, editor, gap) {
    const count = this.countMoving(from);
    const entries = this.listEntries();
    const moved = entries.splice(from, count);
    if (editor === this) {
      // Taking the lines out moves all later ones up.
      entries.splice(gap > from ? gap - count : gap, 0, ...moved);
      this.changeEntries(entries);
      return;
    }
    // The first heading of a list goes above its keywords, which stay without one.
    const otherEntries = moved[0].heading ? editor.listEntries(true) : editor.listEntries();
    otherEntries.splice(gap, 0, ...moved);
    editor.setEntries(otherEntries);
    this.changeEntries(entries);
    const { heading, keyword } = moved[0];
    app.say(`"${(heading || keyword).name}" moved to ${editor.title}. Tags and images stay.`);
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
