/*
 * Tag popup: shows a larger picture and the Eagle tags of an image after the mouse rested on it for a moment.
 * Works for every picture made with createPicture(), for gallery cards and for the large preview.
 * It only shows what is already loaded, so it asks Eagle for nothing.
 */

const POPUP_DELAY = 1500;     // Milliseconds the mouse has to stay on an image
const POPUP_MOST_TAGS = 80;   // More would fill the window
const POPUP_PICTURE_SIZE = 340; // Longest side of the picture, in pixels
const POPUP_DISTANCE = 16;    // Pixels between the mouse and the popup

const TagPopup = {
  target: null,  // Image or card under the mouse
  timer: null,
  mouse: { x: 0, y: 0 },

  /** Listens on the whole page, so views need no code of their own. */
  start(app) {
    document.addEventListener('mousemove', (event) => { this.mouse = { x: event.clientX, y: event.clientY }; });
    document.addEventListener('mouseover', (event) => {
      const target = event.target.closest('.find') || event.target.closest('img[data-item-id]');
      if (target === this.target) return;
      this.hide();
      this.target = target;
      // With a pressed button, a selection frame is being drawn.
      if (target && !event.buttons) this.timer = setTimeout(() => this.show(app), POPUP_DELAY);
    });
    document.documentElement.addEventListener('mouseleave', () => { this.hide(); this.target = null; });
    // Whoever clicks, scrolls or types is doing something else. "true" also catches scrolling inside the gallery.
    for (const name of ['pointerdown', 'wheel', 'scroll', 'keydown']) document.addEventListener(name, () => this.hide(), { capture: true, passive: true });
    window.addEventListener('blur', () => this.hide());
  },

  hide() {
    clearTimeout(this.timer);
    byId('tagPopup').hidden = true;
  },

  /** Fills and shows the popup. Tags that belong to a primary or secondary keyword are marked. */
  show(app) {
    const { target } = this;
    if (!target || !target.isConnected || !app.plan || app.showsOverview()) return;
    const item = app.items.get(target.dataset.itemId);
    if (!item) return;
    const tags = item.tags || [];
    const keywords = ['primary', 'secondary'].flatMap((groupId) => findGroup(app.plan, groupId).keywords);
    const keywordTags = new Set(keywords.flatMap((keyword) => [...keyword.anyOf, ...keyword.allOf]).map(normalizeTag));
    const details = target.dataset.details || '';
    const shownTags = tags.slice(0, POPUP_MOST_TAGS).map((tag) => createNode('span', { className: keywordTags.has(normalizeTag(tag)) ? 'known' : '', textContent: tag }));
    const moreNote = createNode('small');
    const text = createNode('div', { className: 'popupText' },
      createNode('strong', { textContent: item.name }),
      ...details.split('\n').filter(Boolean).map((line) => createNode('p', { textContent: line })),
      createNode('small', { textContent: tags.length ? countText(tags.length, 'tag') : 'No tags in Eagle' }),
      createNode('div', { className: 'popupTags' }, shownTags, moreNote));
    byId('tagPopup').replaceChildren(...[this.createLargePicture(target, item), text].filter(Boolean));
    byId('tagPopup').hidden = false;
    this.fitTags(shownTags, tags.length, moreNote);
    this.place();
  },

  /** Takes away the last tags until the popup fits into the window, and tells how many are missing. */
  fitTags(shownTags, tagCount, moreNote) {
    const popup = byId('tagPopup');
    const showMissing = () => { moreNote.textContent = shownTags.length < tagCount ? `and ${tagCount - shownTags.length} more` : ''; };
    showMissing();
    while (shownTags.length && popup.scrollHeight > popup.clientHeight) {
      shownTags.pop().remove();
      showMissing();
    }
  },

  /** Creates the larger picture. Returns null for an image that is shown at least as large already. */
  createLargePicture(target, item) {
    const shown = target.getBoundingClientRect();
    if (Math.max(shown.width, shown.height) >= POPUP_PICTURE_SIZE) return null;
    const picture = createNode('img', { src: getThumbnailUrl(item), alt: '' });
    // The size is set before the picture is loaded, so the popup does not jump.
    if (item.width && item.height) {
      const scale = Math.min(1, POPUP_PICTURE_SIZE / Math.max(item.width, item.height));
      picture.style.width = `${Math.round(item.width * scale)}px`;
      picture.style.height = `${Math.round(item.height * scale)}px`;
    }
    // The thumbnail is there at once. The sharper original follows, unless it is a file no picture can show, such as a video.
    if (item.fileURL) {
      const original = new Image();
      original.onload = () => { picture.src = original.src; };
      original.src = item.fileURL;
    }
    return picture;
  },

  /** Puts the popup beside the mouse, on the other side if there is no room. */
  place() {
    const popup = byId('tagPopup');
    const fit = (mouse, size, windowSize) => {
      const after = mouse + POPUP_DISTANCE;
      return Math.max(4, after + size <= windowSize - 4 ? after : mouse - POPUP_DISTANCE - size);
    };
    popup.style.left = `${fit(this.mouse.x, popup.offsetWidth, window.innerWidth)}px`;
    // Upwards there may be too little room as well, so it is only moved up as far as needed.
    popup.style.top = `${Math.max(4, Math.min(this.mouse.y + POPUP_DISTANCE, window.innerHeight - popup.offsetHeight - 4))}px`;
  },
};
