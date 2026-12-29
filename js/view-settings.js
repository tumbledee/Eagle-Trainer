/*
 * Settings view: what applies to the open dataset as a whole.
 */

const SettingsView = {
  render(app) {
    return createNode('div', { className: 'settings' },
      this.renderDataset(app), this.renderImages(app), this.renderNewPlan(app));
  },

  /** Creates a titled block with an explanation. */
  createBlock(title, text, ...content) {
    return createNode('section', { className: 'section' }, createNode('h2', { textContent: title }),
      createNode('p', { className: 'muted', textContent: text }), content);
  },

  /** Shows where the dataset comes from, and the trigger word. */
  renderDataset(app) {
    const { plan, folder } = app;
    const type = DATASET_TYPES.find((entry) => entry.id === plan.type);
    const origin = plan.noFolder ? 'No Eagle folder of its own' : `Eagle folder "${folder.name}"`;
    const input = createNode('input', { type: 'text', value: plan.trigger, placeholder: 'e.g. mychar', onchange: () => this.setTrigger(input) });
    return this.createBlock(folder.name, `${type ? `Preset: ${type.name}. ` : ''}${origin}.`,
      createNode('div', { className: 'toolbar' }, createNode('label', { className: 'inline' }, 'Trigger word', input),
        createNode('span', { className: 'muted', textContent: 'The first word of every caption.' })));
  },

  /** Saves the trigger word of the plan. Export shows the same one. */
  setTrigger(input) {
    app.plan.trigger = input.value.trim();
    app.planChanged(false);
  },

  /** Shows the images per keyword, which the goals are calculated from. */
  renderImages(app) {
    const { imagesPerKeyword } = app.plan;
    if (!imagesPerKeyword) {
      return this.createBlock('Images per keyword', 'This dataset has fixed goals. They can be calculated from a number per keyword instead. Goals you set by hand stay.',
        createButton('Calculate goals', () => app.calculateGoals()));
    }
    const createInput = (tier) => {
      const input = createNode('input', {
        type: 'number', min: 0, max: MOST_IMAGES_PER_KEYWORD, className: 'goal', value: imagesPerKeyword[tier],
        onchange: () => {
          imagesPerKeyword[tier] = parseImagesPerKeyword(input.value, imagesPerKeyword[tier]);
          input.value = imagesPerKeyword[tier];
          app.planChanged(false);
        },
      });
      return createNode('label', { className: 'inline' }, `Per ${tier} keyword`, input);
    };
    return this.createBlock('Images per keyword', 'The goals in all grids are calculated from this.',
      createNode('div', { className: 'toolbar' }, createInput('primary'), createInput('secondary')));
  },

  /** Offers to put the plan aside. */
  renderNewPlan(app) {
    return this.createBlock('Start over', 'Shows the form for a new dataset again. The old plan is kept as a backup file, and no image is changed.',
      createConfirmButton('Start a new plan', 'Click again: the old plan is kept as a backup file', () => app.runSafely(() => app.startOver())));
  },
};
