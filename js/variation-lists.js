/*
 * Variation lists: shows every variation list with its keywords as buttons to switch them on
 * and off, a field to edit them, and a line to add an own list.
 * Used by the form for a new dataset and by the Keywords tab.
 */

class VariationLists {
  /**
   * getPlan returns the plan to change; the form for a new dataset gives an unfinished one.
   * isHidden(group) leaves lists out. onChange runs after every change.
   */
  constructor({ getPlan, isHidden = () => false, showTraining = false, onChange = () => {} }) {
    Object.assign(this, { getPlan, isHidden, showTraining, onChange });
    this.openIds = new Set(); // Lists whose keywords are being edited
    this.cards = createNode('div');
    this.nameInput = createNode('input', { type: 'text', autocomplete: 'off', placeholder: 'e.g. Hair style', ariaLabel: 'Name of a new variation list' });
    this.nameInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      this.addList();
    });
    this.node = createNode('div', {}, this.cards,
      createNode('div', { className: 'toolbar newList' }, createNode('span', { textContent: 'New list' }), this.nameInput,
        createButton('Add list', () => this.addList(), { className: 'primary' })));
  }

  /** Draws all lists. */
  draw() {
    const groups = this.getPlan().groups.filter((group) => group.tier === 'variation' && !this.isHidden(group));
    this.cards.replaceChildren(...groups.map((group) => this.createCard(group)));
  }

  /** Reports a change and draws everything again. */
  changeAndDraw() {
    this.onChange();
    this.draw();
  }

  /** Adds an own list with a grid for it, and opens it to type the keywords. */
  addList() {
    const name = this.nameInput.value.trim();
    if (!name) {
      app.say('Type a name for the list first.');
      this.nameInput.focus();
      return;
    }
    const group = addVariationList(this.getPlan(), name);
    this.nameInput.value = '';
    this.openIds.add(group.id);
    this.changeAndDraw();
    app.say(`"${name}" added, with a grid of its own. Now add its keywords.`);
    const input = this.cards.querySelector(`[data-group-id="${group.id}"] .newKeyword input`);
    if (input) input.focus();
  }

  /** Draws one list. */
  createCard(group) {
    const chips = createNode('div', { className: 'chips' });
    const useAll = createCheckbox(group.name, true, (checked) => {
      for (const keyword of group.keywords) this.setOff(keyword, !checked);
      this.onChange();
      drawChips();
    });
    useAll.title = 'Switch the whole list on or off';
    const drawChips = () => {
      useAll.firstChild.checked = activeKeywords(group).length > 0;
      useAll.firstChild.disabled = !group.keywords.length;
      chips.replaceChildren(...(group.keywords.length ? group.keywords.map((keyword) => createNode('button', {
        type: 'button', className: keyword.off ? 'chip' : 'chip on', textContent: keyword.name, ariaPressed: String(!keyword.off),
        title: getKeywordHint(keyword, keyword.off ? 'Not used in this dataset. Click to use it' : 'Click if this dataset does not need it'),
        onclick: () => {
          this.setOff(keyword, !keyword.off);
          this.onChange();
          drawChips();
        },
      })) : [createNode('span', { className: 'muted', textContent: 'No keywords yet.' })]));
    };
    drawChips();

    const details = createNode('details', { open: this.openIds.has(group.id) }, createNode('summary', { textContent: 'Edit keywords' }));
    /** The many fields are only made for lists that are open. */
    const fill = () => { if (details.open && details.children.length === 1) details.append(...this.createFields(group, drawChips)); };
    details.ontoggle = () => {
      if (details.open) this.openIds.add(group.id);
      else this.openIds.delete(group.id);
      fill();
    };
    fill();
    return createNode('div', { className: 'groupCard', data: { groupId: group.id } }, useAll, chips, details);
  }

  /** Switches a keyword on or off for this dataset. It keeps its tags and its goals. */
  setOff(keyword, isOff) {
    if (isOff) keyword.off = true;
    else delete keyword.off;
  }

  /** Creates the fields to edit a list. */
  createFields(group, drawChips) {
    const isLibraryList = KEYWORD_LIBRARY.some((entry) => entry.id === group.id);
    const nameInput = createNode('input', {
      type: 'text', value: group.name, ariaLabel: 'Name of the list',
      onchange: () => { group.name = nameInput.value.trim() || group.name; this.changeAndDraw(); },
    });
    const editor = new KeywordEditor({
      keywords: group.keywords,
      confirmRemove: true,
      captionTitle: 'Word for the caption, if the keyword was set by hand. Otherwise the image has a fitting tag already',
      onChange: (removedKeyword) => {
        group.keywords = editor.keywords;
        if (removedKeyword) removeKeywordReferences(this.getPlan(), new Set([removedKeyword.id]));
        this.onChange();
        drawChips();
      },
    });
    return [
      createNode('div', { className: 'toolbar' },
        isLibraryList ? null : nameInput,
        this.showTraining ? createCheckbox('Use this list for training keywords', group.training, (checked) => { group.training = checked; this.onChange(); }) : null,
        isLibraryList
          ? createConfirmButton('Restore predefined list', 'Click again: own changes to this list are lost', () => { restoreLibraryList(this.getPlan(), group.id); this.changeAndDraw(); })
          : createConfirmButton('Remove list', 'Click again: its grids are removed too', () => { removeVariationList(this.getPlan(), group.id); this.changeAndDraw(); })),
      editor.node,
    ];
  }
}
