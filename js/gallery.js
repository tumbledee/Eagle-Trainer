/*
 * Gallery: image cards, how they are selected, and the bar with the actions below them.
 * Used by Resource and Gather images, and twice at once by the keyword view of the Board.
 *
 * Click adds or removes one image, Shift + click a range, dragging draws a frame that selects
 * (with Ctrl: deselects), and a double click selects only one image.
 * In the keyword view a click opens the image and dragging a card moves it (image-drag.js). There,
 * Ctrl + click adds or removes one image, and a frame starts in the space between the cards.
 */

const GALLERY_STEP = 2000;       // Cards shown at first, and added by "Show more"
const FRAME_START_DISTANCE = 6;  // Pixels the mouse must move before a click becomes a frame
const SCROLL_EDGE = 40;          // Height of the zone at the edge where a frame scrolls the gallery

class ImageGallery {
  constructor() {
    this.place = '';          // Which gallery is open. Another place starts at the top and with new cards
    this.owner = null;        // Holds "selection", "focusedId" and "selectionChanged()": the app, or the keyword view for each side
    this.limit = GALLERY_STEP;
    this.area = null;         // Element that holds the cards and scrolls
    this.bar = null;
    this.cards = new Map();   // item id -> card element, reused so that pictures do not flicker
    this.shownIds = [];       // Ids of the cards in their order
    this.anchorId = '';       // Image clicked last, where a Shift selection starts
    this.scrollTop = 0;
    this.revealId = '';       // Card to scroll to after the next drawing
    this.frame = null;        // The frame being drawn, see startFrame()
    this.ignoresClick = false;
  }

  /**
   * Prepares the cards.
   * sections: [{ heading, entries: [{ id, item, name, note, warning, title, issues: [{ label, text }] }] }], heading is an element or null
   * emptyText: shown without any image. actions: [{ text, run(itemIds), className }] for the bar.
   * owner: holds the selection, else the app. openImage(itemId): a click opens the image instead of selecting it.
   * drag: [{ getTarget(), run(itemIds) }] makes the cards movable to the elements that getTarget() returns.
   * Returns { area, bar } to put on the page.
   */
  render(app, { place, sections, emptyText, actions, owner = app, openImage = null, drag = null }) {
    if (place !== this.place) this.reset(place);
    Object.assign(this, { owner, openImage, drag });
    if (!this.area) this.createArea(app);
    if (this.area.isConnected) this.scrollTop = this.area.scrollTop; // The scroll event may still be on its way.
    const allEntries = sections.flatMap((section) => section.entries);
    const existingIds = new Set(allEntries.map((entry) => entry.id));
    for (const itemId of this.owner.selection) if (!existingIds.has(itemId)) this.owner.selection.delete(itemId);
    if (!this.owner.selection.has(this.owner.focusedId)) this.owner.focusedId = [...this.owner.selection].pop() || '';

    let room = this.limit;
    const oldIds = this.shownIds;
    this.shownIds = [];
    const content = sections.flatMap((section) => {
      const shown = section.entries.slice(0, room);
      room -= shown.length;
      this.shownIds.push(...shown.map((entry) => entry.id));
      return [section.heading, ...shown.map((entry) => this.updateCard(entry))].filter(Boolean);
    });
    const hiddenCount = allEntries.length - this.shownIds.length;
    if (!allEntries.length) content.push(createNode('p', { className: 'hint', textContent: emptyText }));
    if (hiddenCount) content.push(createButton(`Show more (${hiddenCount} left)`, () => { this.limit += GALLERY_STEP; app.draw(); }, { className: 'showMore' }));

    const isSameList = oldIds.length === this.shownIds.length && oldIds.every((itemId, index) => itemId === this.shownIds[index]);
    if (!isSameList && this.frame) { // Its positions would be wrong now.
      clearInterval(this.frame.timer);
      this.frame = null;
    }
    if (!isSameList || content.length !== this.shownIds.length || this.area.childElementCount !== content.length) this.area.replaceChildren(...content);
    for (const itemId of this.cards.keys()) if (!existingIds.has(itemId)) this.cards.delete(itemId);
    this.actions = actions;
    this.bar = createNode('div', { className: 'bar actionBar' });
    this.showSelection(app);
    return { area: this.area, bar: this.bar };
  }

  /** Forgets the cards, for another list of images. */
  reset(place) {
    this.place = place;
    this.limit = GALLERY_STEP;
    this.area = null;
    this.cards = new Map();
    this.shownIds = [];
    this.anchorId = '';
    this.scrollTop = 0;
    if (this.frame) clearInterval(this.frame.timer);
    this.frame = null;
  }

  /** Creates the scrolling element. It listens for all cards, so a card needs no code of its own. */
  createArea(app) {
    const area = createNode('div', { className: 'cards gallery' });
    const findCardId = (event) => {
      const card = event.target.closest('.find');
      return card ? card.dataset.itemId : '';
    };
    area.addEventListener('scroll', () => { if (area.isConnected) this.scrollTop = area.scrollTop; });
    area.addEventListener('pointerdown', (event) => this.prepareFrame(app, event));
    area.addEventListener('click', (event) => {
      const itemId = findCardId(event);
      if (!itemId || this.ignoresClick || app.isBusy) return;
      if (this.openImage && !event.shiftKey && !event.ctrlKey && !event.metaKey) this.openImage(itemId);
      else this.clickCard(app, itemId, event.shiftKey);
    });
    area.addEventListener('dblclick', (event) => {
      const itemId = findCardId(event);
      if (itemId && !this.openImage && !event.shiftKey && !app.isBusy) this.selectOnly(app, itemId);
    });
    this.area = area;
  }

  /** Creates the card of an image, or refreshes the texts of the one that exists. */
  updateCard({ id, item, name, note, warning, title, issues = [] }) {
    const address = item ? getThumbnailUrl(item) : '';
    let card = this.cards.get(id);
    if (!card || card.dataset.address !== address) {
      card = createNode('button', { type: 'button', className: 'find', data: { itemId: id, address } },
        createNode('span', { className: 'picture' }, item ? createPicture(item) : createNode('span', { className: 'noimage', textContent: name || 'Not in Eagle' })),
        createNode('span', { className: 'issues' }), createNode('small', { className: 'foundAs' }));
      this.cards.set(id, card);
    }
    // The tag popup shows these lines. A second, plain tooltip would cover it.
    card.dataset.details = [warning, title, ...issues.map((issue) => issue.text)].filter(Boolean).join('\n');
    card.title = item ? '' : name || '';
    card.classList.toggle('warned', Boolean(warning));
    card.querySelector('.issues').replaceChildren(...issues.map((issue) => createNode('span', { textContent: issue.label })));
    card.lastChild.textContent = note || '\u00a0'; // A space keeps all cards equally high.
    return card;
  }

  /** Call after the page was drawn: goes back to the old place, or to the card that should be seen. */
  restoreScroll() {
    if (!this.area || !this.area.isConnected) return;
    this.area.scrollTop = this.scrollTop;
    const card = this.cards.get(this.revealId);
    if (card && card.isConnected) card.scrollIntoView({ block: 'nearest' });
    this.revealId = '';
  }

  // ---- Showing the selection ----

  /** Marks the selected cards and refreshes the bar, without drawing the page again. */
  showSelection(app) {
    this.markCards(app);
    this.fillBar(app);
  }

  markCards(app) {
    for (const itemId of this.shownIds) {
      const card = this.cards.get(itemId);
      const isSelected = this.owner.selection.has(itemId);
      card.classList.toggle('selected', isSelected);
      card.classList.toggle('focused', itemId === this.owner.focusedId);
      card.ariaPressed = String(isSelected);
    }
  }

  /** Fills the bar: number of selected images, selecting all, and the actions of this gallery. */
  fillBar(app) {
    const count = this.owner.selection.size;
    this.bar.replaceChildren(
      createNode('span', { className: 'count', textContent: count ? `${count} selected` : this.openImage ? 'Ctrl + click or Shift + click to select' : 'Click, Shift + click or drag to select' }),
      createButton(count ? 'Clear selection' : `Select all shown (${this.shownIds.length})`, () => {
        this.owner.selection = new Set(count ? [] : this.shownIds);
        this.anchorId = '';
        this.owner.focusedId = count ? '' : this.shownIds[0];
        this.owner.selectionChanged();
      }, { disabled: !count && !this.shownIds.length }),
      createNode('span', { className: 'spacer' }),
      ...this.actions.map(({ text, run, className = '' }) => createButton(text, () => app.runSafely(() => run([...this.owner.selection])), { className, disabled: !count })));
  }

  // ---- Clicking ----

  /** Adds or removes one image. With Shift, everything from the last clicked image to this one gets the new state of this one. */
  clickCard(app, itemId, isRange) {
    const isSelecting = !this.owner.selection.has(itemId);
    const anchorIndex = isRange ? this.shownIds.indexOf(this.anchorId) : -1;
    let itemIds = [itemId];
    if (anchorIndex >= 0) {
      const [from, to] = [anchorIndex, this.shownIds.indexOf(itemId)].sort((first, second) => first - second);
      itemIds = this.shownIds.slice(from, to + 1);
    }
    for (const id of itemIds) {
      if (isSelecting) this.owner.selection.add(id);
      else this.owner.selection.delete(id);
    }
    this.anchorId = itemId;
    this.owner.focusedId = isSelecting ? itemId : [...this.owner.selection].pop() || '';
    this.owner.selectionChanged();
  }

  selectOnly(app, itemId) {
    this.owner.selection = new Set([itemId]);
    this.owner.focusedId = itemId;
    this.anchorId = itemId;
    this.owner.selectionChanged();
  }

  // ---- Drawing a frame ----

  /** Remembers where the mouse went down. It becomes a frame once the mouse moves far enough. */
  prepareFrame(app, event) {
    const { area } = this;
    const box = area.getBoundingClientRect();
    const isOnScrollbar = event.clientX - box.left > area.clientWidth;
    if (event.button !== 0 || event.pointerType === 'touch' || isOnScrollbar || app.isBusy || this.frame || event.target.closest('.showMore, .galleryHeading')) return;
    const card = this.drag && event.target.closest('.find');
    if (card) {
      this.prepareDrag(app, event, card.dataset.itemId);
      return;
    }
    const start = { x: event.clientX, y: event.clientY };
    const move = (moveEvent) => {
      if (!this.frame && Math.hypot(moveEvent.clientX - start.x, moveEvent.clientY - start.y) < FRAME_START_DISTANCE) return;
      if (!this.frame) this.startFrame(app, event, moveEvent);
      this.frame.mouse = { x: moveEvent.clientX, y: moveEvent.clientY };
      this.updateFrame(app);
    };
    const pressKey = (keyEvent) => {
      if (keyEvent.key !== 'Escape' || !this.frame) return;
      this.owner.selection = this.frame.before; // Escape takes the frame back.
      stop();
    };
    const stop = () => {
      area.removeEventListener('pointermove', move);
      for (const name of ['pointerup', 'pointercancel']) window.removeEventListener(name, stop);
      document.removeEventListener('keydown', pressKey);
      this.endFrame(app);
    };
    area.addEventListener('pointermove', move);
    for (const name of ['pointerup', 'pointercancel']) window.addEventListener(name, stop);
    document.addEventListener('keydown', pressKey);
  }

  /** Gets ready to move a card. If it is selected, all selected images move with it. */
  prepareDrag(app, event, itemId) {
    const { selection } = this.owner;
    const itemIds = selection.has(itemId) ? this.shownIds.filter((id) => selection.has(id)) : [itemId];
    prepareImageDrag(event, {
      area: this.area,
      item: app.items.get(itemId),
      count: itemIds.length,
      targets: this.drag.map(({ getTarget, run }) => ({ element: getTarget(), onDrop: () => app.runSafely(() => run(itemIds)) })),
      onEnd: () => this.ignoreNextClick(),
    });
  }

  /** Starts a frame. All positions are measured inside the scrolled content, so scrolling does not move them. */
  startFrame(app, downEvent, moveEvent) {
    const { area } = this;
    const box = area.getBoundingClientRect();
    area.setPointerCapture(moveEvent.pointerId); // The mouse may leave the gallery or the window.
    const node = createNode('div', { className: 'selectFrame' });
    this.frame = {
      node,
      before: new Set(this.owner.selection),
      isRemoving: downEvent.ctrlKey || downEvent.metaKey,
      startX: downEvent.clientX - box.left + area.scrollLeft,
      startY: downEvent.clientY - box.top + area.scrollTop,
      // Measured once, before the frame can change the size of the content.
      width: area.clientWidth,
      height: area.scrollHeight,
      cards: this.shownIds.map((id) => {
        const card = this.cards.get(id);
        return { id, left: card.offsetLeft, top: card.offsetTop, right: card.offsetLeft + card.offsetWidth, bottom: card.offsetTop + card.offsetHeight };
      }),
      timer: setInterval(() => this.scrollWithFrame(app), 30),
    };
    area.append(node);
  }

  /** Draws the frame up to the mouse and selects every card it touches. */
  updateFrame(app) {
    const { area, frame } = this;
    if (!frame.node.isConnected) area.append(frame.node); // The page may have been drawn again meanwhile.
    const box = area.getBoundingClientRect();
    const keepInside = (value, most) => Math.max(0, Math.min(value, most));
    const x = keepInside(frame.mouse.x - box.left + area.scrollLeft, frame.width);
    const y = keepInside(frame.mouse.y - box.top + area.scrollTop, frame.height);
    const [left, right] = [Math.min(x, frame.startX), Math.max(x, frame.startX)];
    const [top, bottom] = [Math.min(y, frame.startY), Math.max(y, frame.startY)];
    Object.assign(frame.node.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });

    const touched = frame.cards.filter((card) => card.left < right && card.right > left && card.top < bottom && card.bottom > top).map((card) => card.id);
    // Always starts from the old selection, so cards the frame leaves again get their old state back.
    this.owner.selection = new Set(frame.before);
    for (const itemId of touched) {
      if (frame.isRemoving) this.owner.selection.delete(itemId);
      else this.owner.selection.add(itemId);
    }
    this.markCards(app);
    this.fillBar(app);
  }

  /** Scrolls while the mouse is at the upper or lower edge, faster the further out it is. */
  scrollWithFrame(app) {
    const { area, frame } = this;
    if (!frame || !frame.mouse) return;
    const box = area.getBoundingClientRect();
    const above = box.top + SCROLL_EDGE - frame.mouse.y;
    const below = frame.mouse.y - (box.bottom - SCROLL_EDGE);
    const distance = above > 0 ? -above : below > 0 ? below : 0;
    if (!distance) return;
    area.scrollTop += Math.sign(distance) * Math.min(40, Math.ceil(Math.abs(distance) / 2));
    this.updateFrame(app);
  }

  /** After dragging, the browser still sends a click for the released mouse button. It must not select or open anything. */
  ignoreNextClick() {
    this.ignoresClick = true;
    setTimeout(() => { this.ignoresClick = false; }, 0);
  }

  /** Removes the frame and keeps what it selected. */
  endFrame(app) {
    if (!this.frame) return;
    clearInterval(this.frame.timer);
    this.frame.node.remove();
    this.frame = null;
    this.ignoreNextClick();
    if (!this.owner.selection.has(this.owner.focusedId)) this.owner.focusedId = [...this.owner.selection].pop() || '';
    this.owner.selectionChanged();
  }
}

/** The gallery of Resource and Gather images. Its selection is this.owner.selection. */
const Gallery = new ImageGallery();
