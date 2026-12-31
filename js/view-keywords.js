/*
 * Keywords view: the page with the three keyword sections of the open dataset.
 */

// Explains each section on the page.
const SECTION_TEXTS = {
  primary: {
    hint: 'What the LoRA should learn. These fill the rows of the grids.',
    toggle: 'Use as training keywords, right after the trigger word',
  },
  secondary: {
    hint: 'Further keywords of your own.',
    toggle: 'Use as training keywords, after the primary keywords',
  },
  variation: {
    hint: 'Predefined Danbooru words for different circumstances. These fill the columns of the grids. Click a keyword to switch it off or on for this dataset.',
    toggle: 'Use as training keywords, after the secondary keywords. Only the ones an image has are written',
  },
};

const KeywordsView = {
  variations: null, // VariationLists

  /** Creates the variation lists. Called once when the plugin opens. */
  start() {
    this.variations = new VariationLists({
      getPlan: () => app.plan,
      showTraining: true,
      onChange: () => {
        ensureOneGrid(app.plan);
        app.planChanged();
      },
    });
  },

  /** Draws the three sections. */
  draw() {
    const { plan } = app;
    this.variations.draw();
    const editorNodes = this.createEditors(plan);
    byId('keywordSections').replaceChildren(...SECTIONS.map((section) => {
      const toggle = createCheckbox(SECTION_TEXTS[section.id].toggle, plan.training[section.id], (checked) => {
        plan.training[section.id] = checked;
        app.planChanged();
      });
      toggle.classList.add('toggle');
      return createNode('section', { className: 'section' },
        createNode('h2', { textContent: section.name }),
        createNode('p', { className: 'muted', textContent: SECTION_TEXTS[section.id].hint }),
        toggle,
        section.id === 'variation'
          ? [this.createUpdateNotice(plan), this.variations.node]
          : editorNodes[section.id]);
    }));
    byId('keywordSections').prepend(TagHints.createStatus());
  },

  /** Offers the current lists to a dataset that was made with an older version. */
  createUpdateNotice(plan) {
    if (!hasRetiredLists(plan)) return null;
    return createNode('p', { className: 'notice' }, 'This dataset still has the old, longer lists. Your own keywords stay. ',
      createConfirmButton('Use the new short lists', 'Click again: old lists and their grids are removed', () => {
        updateVariationLists(plan);
        app.planChanged();
        this.draw();
        app.say('Lists updated. Undo brings the old ones back.');
      }));
  },

  /** Creates the lines of the primary and secondary keywords, as { primary, secondary }. Every change is saved at once. */
  createEditors(plan) {
    const groups = ['primary', 'secondary'].map((tier) => findGroup(plan, tier));
    // A keyword may have moved between the lists, so both are stored together. That makes it one step for Undo.
    const store = (removedKeyword) => {
      groups.forEach((group, index) => Object.assign(group, { keywords: editors[index].keywords, headings: editors[index].headings }));
      if (removedKeyword) removeKeywordReferences(plan, new Set([removedKeyword.id]));
      app.planChanged();
    };
    const editors = groups.map((group) => new KeywordEditor({
      title: group.name, keywords: group.keywords, headings: getHeadings(group), hasHeadings: true, confirmRemove: true, onChange: store,
      onFold: () => app.save(), // Remembered, but no step for Undo.
    }));
    KeywordEditor.link(editors);
    return { primary: editors[0].node, secondary: editors[1].node };
  },
};
