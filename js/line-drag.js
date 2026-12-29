/*
 * Line drag: changes the order of a list by dragging a line by its handle.
 * A teal bar shows where the line will land. Escape cancels.
 */

const DRAG_EDGE = 50; // Closer to the edge of the page than this, in pixels, the page scrolls
const DRAG_SCROLL_STEP = 10; // Pixels per frame while scrolling

/**
 * Creates the handle of a line. "list" is the element that holds all lines.
 * onMove(from, to) gets the old and the new position; it only runs if they differ.
 * With the keyboard, the arrow keys move the line by one.
 */
function createDragHandle(list, onMove) {
  const handle = createNode('button', {
    type: 'button', className: 'dragHandle', textContent: '⠿', ariaLabel: 'Move this line',
    title: 'Drag to change the order, or use the arrow keys. The order is also the order in the grids and captions',
  });
  const findLine = () => [...list.children].findIndex((line) => line.contains(handle));

  handle.addEventListener('pointerdown', (event) => {
    if (event.button === 0) startLineDrag(handle, list, findLine(), event, onMove);
  });
  handle.addEventListener('keydown', (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const from = findLine();
    const to = from + step;
    if (to < 0 || to >= list.children.length) return;
    onMove(from, to);
    // The list is drawn anew, so the handle to keep using is a different one.
    list.children[to].querySelector('.dragHandle').focus();
  });
  return handle;
}

/** Follows the mouse from pressing the handle until it is released. */
function startLineDrag(handle, list, from, startEvent, onMove) {
  const lines = [...list.children];
  const page = byId('main');
  let mouseY = startEvent.clientY;
  let gap = from; // The line will land before the line with this number
  let frame = null;

  /** Finds the gap nearest to the mouse and marks it. */
  const showGap = () => {
    gap = lines.filter((line) => {
      const box = line.getBoundingClientRect();
      return mouseY > box.top + box.height / 2;
    }).length;
    const staysInPlace = gap === from || gap === from + 1;
    lines.forEach((line, index) => {
      line.classList.toggle('dropBefore', !staysInPlace && index === gap);
      line.classList.toggle('dropAfter', !staysInPlace && gap === lines.length && index === gap - 1);
    });
  };
  /** Scrolls while the mouse is near the upper or lower edge, for long lists. */
  const scrollAtEdge = () => {
    const box = page.getBoundingClientRect();
    if (mouseY < box.top + DRAG_EDGE) page.scrollTop -= DRAG_SCROLL_STEP;
    else if (mouseY > box.bottom - DRAG_EDGE) page.scrollTop += DRAG_SCROLL_STEP;
    showGap();
    frame = requestAnimationFrame(scrollAtEdge);
  };
  const follow = (event) => {
    mouseY = event.clientY;
    // Starts with the first movement, so a plain click never scrolls.
    if (frame === null && Math.abs(mouseY - startEvent.clientY) > 3) {
      lines[from].classList.add('dragged');
      frame = requestAnimationFrame(scrollAtEdge);
    }
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    handle.removeEventListener('pointermove', follow);
    handle.removeEventListener('pointerup', drop);
    handle.removeEventListener('lostpointercapture', stop);
    document.removeEventListener('keydown', cancel, true);
    for (const line of lines) line.classList.remove('dragged', 'dropBefore', 'dropAfter');
  };
  const drop = (event) => {
    const hasMoved = frame !== null;
    mouseY = event.clientY;
    if (hasMoved) showGap();
    stop();
    // Taking the line out moves all later lines up by one.
    const to = gap > from ? gap - 1 : gap;
    if (hasMoved && to !== from) onMove(from, to);
  };
  const cancel = (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    stop();
  };

  // Keeps sending mouse events to the handle, even outside of the window.
  handle.setPointerCapture(startEvent.pointerId);
  handle.addEventListener('pointermove', follow);
  handle.addEventListener('pointerup', drop);
  handle.addEventListener('lostpointercapture', stop);
  document.addEventListener('keydown', cancel, true);
}
