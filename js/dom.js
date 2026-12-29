/*
 * Page helpers shared by all views.
 */

/** Finds an element by its id. */
function byId(id) {
  return document.getElementById(id);
}

/**
 * Creates an element. Properties are set directly, "data" sets data attributes.
 * Text is added as text, never as HTML, so names from Eagle cannot break the page.
 */
function createNode(tagName, properties = {}, ...children) {
  const node = document.createElement(tagName);
  const { data, ...rest } = properties;
  Object.assign(node, rest);
  Object.assign(node.dataset, data || {});
  node.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return node;
}

/** Fills a select element. Options are { value, name } or { label, options } for a titled block. */
function fillSelect(select, options, selectedValue) {
  const createOption = ({ value, name }) => createNode('option', { value, textContent: name });
  select.replaceChildren(...options.map((option) => (option.options
    ? createNode('optgroup', { label: option.label }, option.options.map(createOption))
    : createOption(option))));
  if (selectedValue !== undefined) select.value = selectedValue;
}

/** Makes a button that needs a second click within three seconds, for actions that remove something. */
function createConfirmButton(text, confirmText, action) {
  const button = createNode('button', { type: 'button', className: 'quiet', textContent: text });
  let timer = null;
  button.onclick = () => {
    if (timer) {
      clearTimeout(timer);
      action();
      return;
    }
    button.textContent = confirmText;
    timer = setTimeout(() => { timer = null; button.textContent = text; }, 3000);
  };
  return button;
}

/** Makes a checkbox with a text. */
function createCheckbox(text, checked, onChange) {
  const box = createNode('input', { type: 'checkbox', checked, onchange: () => onChange(box.checked) });
  return createNode('label', { className: 'check' }, box, ` ${text}`);
}

/** Makes a button. "properties" can hold className, title, disabled and so on. */
function createButton(text, onclick, properties = {}) {
  return createNode('button', { type: 'button', onclick, ...properties }, text);
}

/** Makes a small picture that loads when it comes into view. Its item id lets the tag popup find it. */
function createPicture(item) {
  return createNode('img', { src: getThumbnailUrl(item), alt: item.name, loading: 'lazy', draggable: false, data: { itemId: item.id } });
}

/** Writes "1 image" or "5 images". */
function countText(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
