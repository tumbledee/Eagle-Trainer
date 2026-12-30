/*
 * Technical grid: a Board view with the resolution buckets as rows, and as columns how well the
 * images fill them (size-check.js). It shows images that are too small and buckets with few images.
 */

const PICTURES_PER_CELL = 5;
const SIZE_LEVELS = [
  { id: 'tooSmall', name: 'Too small', hint: 'Enlarged by more than a third, so clearly blurred' },
  { id: 'enlarged', name: 'Slightly small', hint: 'Enlarged a little, usually fine' },
  { id: 'fits', name: 'Large enough', hint: 'Used as it is or made smaller' },
  { id: 'unknown', name: 'Unknown size', hint: 'Eagle has no width and height' },
];

const TechnicalGridView = {
  render(app) {
    const items = app.setItems();
    if (!items.length) return createBoardHint('The dataset is empty', 'This grid shows the sizes of images you added to the dataset.');
    const settings = getTechnicalSettings(app.plan);
    const rows = groupByBucket(items, settings.resolution);
    return createNode('div', {}, this.renderSettings(app, settings),
      createNode('div', { className: 'boardarea' }, this.renderGrid(app, rows, settings), this.renderFindings(app, rows, settings)));
  },

  /** Draws the fields for resolution and batch size. */
  renderSettings(app, settings) {
    const change = (values) => {
      app.plan.technical = { ...settings, ...values };
      app.planChanged(false);
      app.draw();
    };
    const select = createNode('select', { onchange: () => change({ resolution: Number(select.value) }) });
    fillSelect(select, TRAINING_RESOLUTIONS.map((value) => ({ value, name: `${value} × ${value}` })), settings.resolution);
    const input = createNode('input', {
      type: 'number', min: 1, max: 64, className: 'goal', value: settings.batchSize,
      onchange: () => change({ batchSize: Math.max(1, Math.min(64, Math.round(Number(input.value)) || settings.batchSize)) }),
    });
    return createNode('div', { className: 'bar' }, createNode('label', { className: 'inline' }, 'Training resolution', select), createNode('label', { className: 'inline' }, 'Batch size', input),
      createNode('span', { className: 'hint', textContent: 'Use the same values as in your trainer. Buckets follow kohya\'s rules.' }));
  },

  /** Draws the buckets with their images. The column for unknown sizes only appears if it is needed. */
  renderGrid(app, rows, settings) {
    const levels = SIZE_LEVELS.filter((level) => level.id !== 'unknown' || rows.some((row) => row.levels.unknown.length));
    const grid = createNode('div', { className: 'grid' }, createNode('span'),
      levels.map((level) => createNode('span', { className: 'head columnhead', textContent: level.name, title: level.hint })),
      rows.map((row) => {
        const isSparse = this.isSparse(row, settings);
        return [createNode('button', { type: 'button', className: 'head rowhead', title: 'Click to see the images in Resource', onclick: () => app.showInResource(row.items.map((item) => item.id)) },
          row.bucket ? `${row.bucket.width} × ${row.bucket.height}` : 'No size',
          createNode('small', { className: isSparse ? 'unknown' : 'muted', textContent: `${countText(row.items.length, 'image')}${isSparse ? ', few' : ''}` })),
        ...levels.map((level) => this.renderCell(app, row, level))];
      }).flat());
    grid.style.setProperty('--columns', levels.length);
    return createNode('div', { className: 'gridscroll' }, grid);
  },

  /** Tells whether a bucket has too few images for one full batch. */
  isSparse(row, settings) {
    return Boolean(row.bucket) && row.items.length < settings.batchSize;
  },

  /** Draws the images of a bucket with one size level. */
  renderCell(app, row, level) {
    const items = row.levels[level.id];
    return createNode('button', {
      type: 'button', className: `cell${items.length && level.id === 'tooSmall' ? ' problem' : ''}`, disabled: !items.length,
      ariaLabel: `${level.name}: ${countText(items.length, 'image')}`, onclick: () => app.showInResource(items.map((item) => item.id)),
    },
    createNode('span', { className: 'slots' }, items.slice(0, PICTURES_PER_CELL).map((item) => createNode('span', { className: 'slot' }, createPicture(item)))),
    createNode('small', { textContent: items.length || '' }));
  },

  /** Lists what should be looked at. */
  renderFindings(app, rows, settings) {
    const idsOf = (levelId) => rows.flatMap((row) => row.levels[levelId]).map((item) => item.id);
    const [tooSmall, enlarged, unknown] = ['tooSmall', 'enlarged', 'unknown'].map(idsOf);
    const sparse = rows.filter((row) => this.isSparse(row, settings));
    const describe = (title, text, itemIds) => (itemIds.length ? createNode('div', { className: 'finding' },
      createNode('b', { textContent: `${title}: ${itemIds.length}` }), createNode('p', { className: 'hint', textContent: text }), createFindingButtons(app, itemIds)) : null);
    return createNode('aside', { className: 'needs' }, createNode('h2', { textContent: 'Sizes to check' }),
      tooSmall.length || sparse.length || unknown.length ? null : createNode('p', { className: 'hint', textContent: 'Nothing found.' }),
      describe('Too small', 'The trainer has to enlarge these by more than a third. Find a larger version, or discard them.', tooSmall),
      describe('Slightly small', 'Enlarged a little. Usually fine.', enlarged),
      describe('Unknown size', 'Eagle has no width and height for these.', unknown),
      sparse.length ? createNode('div', { className: 'finding' }, createNode('b', { textContent: `Buckets with few images: ${sparse.length}` }),
        createNode('p', { className: 'hint', textContent: `Fewer than one batch of ${settings.batchSize}. Crop these images to a more common shape, or add similar ones. Matters less if you train with many repeats.` }),
        sparse.map((row) => createButton(`${row.bucket.width} × ${row.bucket.height}: ${countText(row.items.length, 'image')}`, () => app.showInResource(row.items.map((item) => item.id)), { title: 'See the images in Resource' }))) : null);
  },
};
