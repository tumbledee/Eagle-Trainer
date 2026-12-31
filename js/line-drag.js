/*
 * Line drag: moves a line by dragging its handle, within its list or into another one.
 * A teal bar shows where the line will land. Escape cancels.
 *
 * A place to land is a "gap": gap 0 is before the first line, gap 1 before the second, and so on.
 */

const DRAG_EDGE = 50; // Closer to the edge of the page than this, in pixels, the page scrolls
const DRAG_SCROLL_STEP = 10; // Pixels per frame while scrolling

/**
 * Creates the handle of a line. "source" is the target that holds the line now.
 * A target is an object with "list", the element that holds the lines, "node", the element around it, and
 * getLines(), which returns all lines from top to bottom, also hidden ones.
 * getTargets()               returns all targets the line may go to, from top to bottom, with the source.
 * countLines(from)           returns how many lines move together: more than one for a heading.
 * canLand(from, target, gap) tells whether the line may land there.
 * getMark(from, target, gap) returns { element, isAfter }: where the bar for this place is drawn.
 * onMove(from, target, gap)  moves it. It only runs if the place is a new one.
 * showLine(target, line)     unfolds what hides a line, so the keyboard can go on with it.
 * With the keyboard, the arrow keys move the line to the next place.
 */
function createDragHandle(source, { title, getTargets, countLines, canLand, getMark, onMove, showLine }) {
  const handle = createNode('button', { type: 'button', className: 'dragHandle', textContent: '⠿', ariaLabel: 'Move this line', title });
  const findLine = () => source.getLines().findIndex((line) => line.contains(handle));
  const listGaps = (target) => Array.from({ length: target.getLines().length + 1 }, (_, gap) => gap).filter((gap) => canLand(findLine(), target, gap));

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const from = findLine();
    startLineDrag({ handle, source, from, count: countLines(from), targets: getTargets(), listGaps, getMark, onMove }, event);
  });
  handle.addEventListener('keydown', (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const from = findLine();
    const count = countLines(from);
    let target = source;
    let gap = step < 0 ? listGaps(source).filter((entry) => entry < from).pop() : listGaps(source).find((entry) => entry > from + count);
    if (gap === undefined) {
      // At the end of its list, the line goes on to the next list.
      const targets = getTargets();
      target = targets[targets.indexOf(source) + step];
      if (!target) return;
      gap = step < 0 ? listGaps(target).pop() : listGaps(target)[0];
    }
    onMove(from, target, gap);
    // The list is drawn anew, so the handle to keep using is a different one.
    const newLine = target === source && gap > from ? gap - count : gap;
    showLine(target, newLine);
    target.getLines()[newLine].querySelector('.dragHandle').focus();
  });
  return handle;
}

/** Follows the mouse from pressing the handle until it is released. */
function startLineDrag({ handle, source, from, count, targets, listGaps, getMark, onMove }, startEvent) {
  const page = byId('main');
  let mouseY = startEvent.clientY;
  let place = null; // { target, gap } where the line will land, null if it stays
  let frame = null;

  const clearMarks = () => {
    for (const { list } of targets) {
      for (const element of [list, ...list.querySelectorAll('*')]) element.classList.remove('dropInto', 'dropBefore', 'dropAfter');
    }
  };
  /** Finds the list under the mouse, or the nearest one. */
  const findTarget = () => {
    const distanceTo = ({ node }) => {
      const box = node.getBoundingClientRect();
      return Math.max(box.top - mouseY, mouseY - box.bottom, 0);
    };
    return targets.reduce((nearest, target) => (distanceTo(target) < distanceTo(nearest) ? target : nearest));
  };
  /** Finds the allowed gap nearest to the mouse and marks it. */
  const showGap = () => {
    clearMarks();
    const target = findTarget();
    const isEmpty = !target.getLines().length;
    const heightOf = (gap) => {
      if (isEmpty) return 0;
      const { element, isAfter } = getMark(from, target, gap);
      return element.getBoundingClientRect()[isAfter ? 'bottom' : 'top'];
    };
    const distanceTo = (gap) => Math.abs(heightOf(gap) - mouseY);
    const gap = listGaps(target).reduce((nearest, entry) => (distanceTo(entry) < distanceTo(nearest) ? entry : nearest));
    const staysInPlace = target === source && gap >= from && gap <= from + count;
    place = staysInPlace ? null : { target, gap };
    if (!place) return;
    if (isEmpty) {
      target.list.classList.add('dropInto');
      return;
    }
    const { element, isAfter } = getMark(from, target, gap);
    element.classList.add(isAfter ? 'dropAfter' : 'dropBefore');
  };
  /** Scrolls while the mouse is near the upper or lower edge, for long lists. */
  const scrollAtEdge = () => {
    const box = page.getBoundingClientRect();
    if (mouseY < box.top + DRAG_EDGE) page.scrollTop -= DRAG_SCROLL_STEP;
    else if (mouseY > box.bottom - DRAG_EDGE) page.scrollTop += DRAG_SCROLL_STEP;
    showGap();
    frame = requestAnimationFrame(scrollAtEdge);
  };
  const movedLines = source.getLines().slice(from, from + count);
  const follow = (event) => {
    mouseY = event.clientY;
    // Starts with the first movement, so a plain click never scrolls.
    if (frame === null && Math.abs(mouseY - startEvent.clientY) > 3) {
      for (const line of movedLines) line.classList.add('dragged');
      frame = requestAnimationFrame(scrollAtEdge);
    }
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    handle.removeEventListener('pointermove', follow);
    handle.removeEventListener('pointerup', drop);
    handle.removeEventListener('lostpointercapture', stop);
    document.removeEventListener('keydown', cancel, true);
    for (const line of movedLines) line.classList.remove('dragged');
    clearMarks();
  };
  const drop = (event) => {
    mouseY = event.clientY;
    if (frame !== null) showGap();
    stop();
    if (place) onMove(from, place.target, place.gap);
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
