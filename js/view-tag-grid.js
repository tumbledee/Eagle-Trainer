/*
 * Tag grid: a Board view with the images of the dataset as rows and their tags as columns.
 * Beside it is the list of what the tag check found (tag-check.js). Tags are changed in Eagle, not here.
 */

const TAG_ROWS_STEP = 100;    // Images shown at first, and added by "Show more"
const TAG_COLUMNS_STEP = 60;  // Tags shown at first, and added by "Show more"
const FINDINGS_SHOWN = 100;   // Per kind
const TAG_ISSUE_KINDS = [
  { id: 'untagged', name: 'Without tags' },
  { id: 'missing', name: 'Probably missing' },
  { id: 'typo', name: 'Possible typos' },
  { id: 'spelling', name: 'Written differently' },
  { id: 'synonym', name: 'Same meaning' },
];

const TagGridView = {
  showsAll: false, // All images and tags, instead of only those with a finding
  rowLimit: TAG_ROWS_STEP,
  columnLimit: TAG_COLUMNS_STEP,

  render(app) {
    const items = app.setItems();
    if (!items.length) return createBoardHint('The dataset is empty', 'This grid shows the tags of images you added to the dataset.');
    const report = app.tagReport();
    return createNode('div', { className: 'boardarea' }, this.renderGrid(app, items, report), this.renderFindings(app, report));
  },

  /** Draws the switch and the table. */
  renderGrid(app, items, report) {
    const showsAll = this.showsAll || !report.issues.length;
    const issueKeys = new Set(report.issues.map((issue) => issue.tagKey));
    const allTags = showsAll ? report.tags : report.tags.filter((tag) => issueKeys.has(tag.key));
    const allItems = showsAll ? items : items.filter((item) => report.issuesByItem.has(item.id));
    const tags = allTags.slice(0, this.columnLimit);
    const shownItems = allItems.slice(0, this.rowLimit);
    const show = (change) => () => { change(); app.draw(); };
    const table = createNode('table', { className: 'tagTable' },
      createNode('thead', {}, createNode('tr', {}, createNode('th', { className: 'tagCorner', textContent: `${countText(allItems.length, 'image')}, ${countText(allTags.length, 'tag')}` }),
        tags.map((tag) => createNode('th', {}, createNode('button', {
          type: 'button', className: 'tagHead', title: `${tag.name}: ${countText(tag.itemIds.size, 'image')}. Click to see them in Resource`,
          onclick: () => app.showInResource([...tag.itemIds]),
        }, createNode('span', { textContent: tag.name }), createNode('small', { textContent: tag.itemIds.size })))))),
      createNode('tbody', {}, shownItems.map((item) => this.renderRow(app, item, tags, report.issuesByItem.get(item.id) || []))));
    return createNode('div', { className: 'tagGridArea' },
      createNode('div', { className: 'bar' },
        createButton('With findings', show(() => { this.showsAll = false; }), { className: showsAll ? '' : 'on', disabled: !report.issues.length }),
        createButton('All tags', show(() => { this.showsAll = true; }), { className: showsAll ? 'on' : '' }),
        createNode('span', { className: 'hint' }, createNode('i', { className: 'tagKey has' }), ' has the tag  ', createNode('i', { className: 'tagKey wrong' }), ' check this tag  ', createNode('i', { className: 'tagKey lacking' }), ' probably missing')),
      createNode('div', { className: 'gridscroll tagScroll' }, table),
      createNode('div', { className: 'bar' },
        allItems.length > shownItems.length ? createButton(`Show more images (${allItems.length - shownItems.length} left)`, show(() => { this.rowLimit += TAG_ROWS_STEP; })) : null,
        allTags.length > tags.length ? createButton(`Show more tags (${allTags.length - tags.length} left)`, show(() => { this.columnLimit += TAG_COLUMNS_STEP; })) : null));
  },

  /** Draws one image with a mark for each tag. */
  renderRow(app, item, tags, issues) {
    const kinds = new Map(issues.map((issue) => [issue.tagKey, issue]));
    return createNode('tr', {},
      createNode('th', {}, createNode('button', { type: 'button', className: 'tagImage', ariaLabel: `${item.name}. Click to see it in Resource`, onclick: () => app.showInResource([item.id]) },
        createNode('span', { className: 'cover' }, createPicture(item)), createNode('span', { textContent: item.name }))),
      tags.map((tag) => {
        const issue = kinds.get(tag.key);
        const hasTag = tag.itemIds.has(item.id);
        const state = issue ? (issue.kind === 'missing' ? 'lacking' : 'wrong') : hasTag ? 'has' : '';
        return createNode('td', { className: state, title: issue ? issue.title : hasTag ? tag.name : '' });
      }));
  },

  /** Draws the findings by kind, and the tags that only one image has. */
  renderFindings(app, report) {
    const sections = TAG_ISSUE_KINDS.map(({ id, name }) => {
      const issues = report.issues.filter((issue) => issue.kind === id);
      if (!issues.length) return null;
      return createNode('details', { open: true }, createNode('summary', { textContent: `${name} (${issues.length})` }), issues.slice(0, FINDINGS_SHOWN).map((issue) => createNode('div', { className: 'finding' },
        createNode('span', { textContent: `${issue.title} (${countText(issue.itemIds.length, 'image')})` }),
        createFindingButtons(app, issue.itemIds, createButton('Ignore', () => app.ignoreTagIssue(issue.id), { title: 'Not a problem in this dataset' })))),
      issues.length > FINDINGS_SHOWN ? createNode('p', { className: 'hint', textContent: `and ${issues.length - FINDINGS_SHOWN} more` }) : null);
    });
    const { onceTags } = report;
    return createNode('aside', { className: 'needs' },
      createNode('h2', { textContent: 'Tags to check' }),
      createNode('p', { className: 'hint', textContent: report.issues.length ? 'Simple rules found these, so they can be wrong. Change tags in Eagle, then click Reload.' : 'Nothing found.' }),
      sections,
      onceTags.length ? createNode('details', {}, createNode('summary', { textContent: `Used only once (${onceTags.length})` }),
        createNode('p', { className: 'hint', textContent: 'Often fine, but too rare to be learned.' }),
        onceTags.slice(0, FINDINGS_SHOWN).map((tag) => createButton(tag.name, () => app.showInResource([...tag.itemIds]), { title: 'See the image in Resource' })),
        onceTags.length > FINDINGS_SHOWN ? createNode('p', { className: 'hint', textContent: `and ${onceTags.length - FINDINGS_SHOWN} more` }) : null) : null,
      report.ignoredCount ? createNode('div', { className: 'finding' }, createNode('span', { className: 'hint', textContent: `${report.ignoredCount} ignored` }),
        createNode('div', { className: 'findingButtons' }, createButton('Show again', () => app.showIgnoredTagIssues()))) : null);
  },
};

/** Creates the buttons that lead to the images of a finding. */
function createFindingButtons(app, itemIds, ...more) {
  return createNode('div', { className: 'findingButtons' },
    createButton('Show', () => app.showInResource(itemIds), { title: 'Selects the images in Resource' }),
    createButton('Select in Eagle', () => app.runSafely(() => eagle.item.select(itemIds))), more);
}

/** Creates the text for a Board view that has nothing to show. */
function createBoardHint(title, text) {
  return createNode('div', { className: 'emptystate' }, createNode('h2', { textContent: title }), createNode('p', { className: 'hint', textContent: text }));
}
