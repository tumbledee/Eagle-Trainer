/*
 * Image drag: moves image cards with the mouse to another part of the page.
 * A small picture with the number of images follows the mouse, and the targets light up. Escape cancels.
 */

const IMAGE_DRAG_DISTANCE = 6; // Pixels the mouse must move before a click becomes a drag

/**
 * Call when the mouse goes down on a card.
 * area: element with the cards. item: image to show at the mouse. count: number of images that move.
 * targets: [{ element, onDrop() }], the places to drop on. If two overlap, the first one counts.
 * onEnd() runs after every drag, even a cancelled one.
 */
function prepareImageDrag(startEvent, { area, item, count, targets, onEnd }) {
  let marker = null; // The picture at the mouse. It exists once the drag has started

  const findTarget = (event) => targets.find(({ element }) => {
    const box = element.getBoundingClientRect();
    return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
  });
  const start = () => {
    marker = createNode('div', { className: 'dragMarker' }, item ? createPicture(item) : null, count > 1 ? createNode('b', { textContent: count }) : null);
    document.body.append(marker);
    for (const { element } of targets) element.classList.add('dropTarget');
    area.setPointerCapture(startEvent.pointerId); // The mouse may leave the window.
    area.addEventListener('lostpointercapture', stop);
  };
  const follow = (event) => {
    if (!marker && Math.hypot(event.clientX - startEvent.clientX, event.clientY - startEvent.clientY) < IMAGE_DRAG_DISTANCE) return;
    if (!marker) start();
    marker.style.left = `${event.clientX}px`;
    marker.style.top = `${event.clientY}px`;
    const reached = findTarget(event);
    for (const target of targets) target.element.classList.toggle('dropHere', target === reached);
  };
  const stop = () => {
    window.removeEventListener('pointermove', follow);
    window.removeEventListener('pointerup', drop);
    window.removeEventListener('pointercancel', stop);
    document.removeEventListener('keydown', cancel, true);
    area.removeEventListener('lostpointercapture', stop);
    if (!marker) return;
    marker.remove();
    marker = null;
    for (const { element } of targets) element.classList.remove('dropTarget', 'dropHere');
    onEnd();
  };
  const drop = (event) => {
    const reached = marker && findTarget(event);
    stop();
    if (reached) reached.onDrop();
  };
  const cancel = (event) => {
    if (event.key !== 'Escape' || !marker) return;
    event.preventDefault();
    event.stopPropagation();
    stop();
  };

  window.addEventListener('pointermove', follow);
  window.addEventListener('pointerup', drop);
  window.addEventListener('pointercancel', stop);
  document.addEventListener('keydown', cancel, true);
}
