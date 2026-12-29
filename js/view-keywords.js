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
          : this.createEditor(findGroup(plan, section.id)));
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

  /** Creates the lines of a list. Every change is saved at once. */
  createEditor(group) {
    const editor = new KeywordEditor({
      keywords: group.keywords,
      confirmRemove: true,
      onChange: (removedKeyword) => {
        group.keywords = editor.keywords;
        if (removedKeyword) removeKeywordReferences(app.plan, new Set([removedKeyword.id]));
        app.planChanged();
      },
    });
    return editor.node;
  },
};
