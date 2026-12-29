/*
 * Eagle data: every call to the Eagle library except dialogs and the selection.
 * moveItemToTrash() is the only call that changes the library.
 */

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif']);

/** Tells whether an Eagle item is an image that training tools can read. */
function isImage(item) {
  return IMAGE_EXTENSIONS.has(String(item.ext).toLowerCase());
}

/** Collects the ids of a folder and all its subfolders. */
function collectFolderIds(folder, folderIds = new Set()) {
  folderIds.add(folder.id);
  for (const child of folder.children || []) collectFolderIds(child, folderIds);
  return folderIds;
}

/**
 * Loads all items of the folders, subfolders included and each item once.
 * Asks Eagle for one folder at a time, because it is untested whether a request with
 * several folders means "in any of them" or "in all of them" (T-1).
 */
async function loadFolderItems(folders, onProgress = () => {}) {
  const folderIds = new Set();
  folders.forEach((folder) => collectFolderIds(folder, folderIds));
  const itemsById = new Map();
  let finished = 0;
  for (const folderId of folderIds) {
    for (const item of await eagle.item.get({ folders: [folderId] })) itemsById.set(item.id, item);
    onProgress(++finished, folderIds.size);
  }
  return { items: [...itemsById.values()], folderCount: folderIds.size };
}

/** Lists all folders in tree order as { folder, depth }, for the dataset list. */
async function listFolders() {
  const folders = await eagle.folder.getAll();
  // Eagle may return subfolders both on their own and inside their parent, so find the real top level.
  const childIds = new Set(folders.flatMap((folder) => (folder.children || []).map((child) => child.id)));
  const listed = [];
  const seenIds = new Set();
  const addFolder = (folder, depth) => {
    if (seenIds.has(folder.id)) return;
    seenIds.add(folder.id);
    listed.push({ folder, depth });
    (folder.children || []).forEach((child) => addFolder(child, depth + 1));
  };
  folders.filter((folder) => !childIds.has(folder.id)).forEach((folder) => addFolder(folder, 0));
  return listed;
}

/** Loads items by id, in portions so that a large plan does not block Eagle. */
async function loadItemsById(itemIds) {
  const portionSize = 200;
  const items = [];
  for (let start = 0; start < itemIds.length; start += portionSize) {
    items.push(...await eagle.item.getByIds(itemIds.slice(start, start + portionSize)));
  }
  return items;
}

/**
 * Finds images in the whole library that carry at least one of the tags.
 * Asks for one tag at a time, because it is untested whether several tags mean "any" or "all" (T-1).
 */
async function findItemsByTags(tags, onProgress) {
  const wanted = new Set(tags.map(normalizeTag));
  // Eagle may store "school_uniform" or "School uniform", so look up how the library writes it.
  const tagNames = (await eagle.tag.get()).map((tag) => tag.name).filter((name) => wanted.has(normalizeTag(name)));
  const itemsById = new Map();
  for (const [index, tagName] of tagNames.entries()) {
    onProgress(index + 1, tagNames.length);
    for (const item of await eagle.item.get({ tags: [tagName] })) itemsById.set(item.id, item);
  }
  return [...itemsById.values()];
}

/**
 * Lists the tags of the library that are used by images, as { name, count }.
 * If Eagle's own tag list is empty or fails, the tags are collected from the images instead.
 */
async function loadLibraryTags() {
  let tags = [];
  try {
    tags = ((await eagle.tag.get()) || []).filter((tag) => tag && tag.name).map((tag) => ({ name: tag.name, count: tag.count }));
  } catch (error) {
    console.warn('Eagle\'s tag list failed, reading the images instead', error);
  }
  if (tags.length) {
    // Unused tags are left out, but only if Eagle tells the counts at all.
    const hasCounts = tags.some((tag) => tag.count > 0);
    return { tags: tags.filter((tag) => !hasCounts || tag.count > 0).map((tag) => ({ name: tag.name, count: tag.count || 0 })), source: '' };
  }
  const counts = new Map();
  for (const item of await eagle.item.get({ fields: ['id', 'tags'] })) {
    for (const tag of item.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  return { tags: [...counts].map(([name, count]) => ({ name, count })), source: ', read from its images' };
}

/** Moves one image to Eagle's trash and tells whether that worked. */
async function moveItemToTrash(itemId) {
  const [item] = await eagle.item.getByIds([itemId]);
  if (!item) return false;
  return item.isDeleted || (await item.moveToTrash()) !== false;
}

/** Address of the small picture of an item. Small files may have no thumbnail of their own. */
function getThumbnailUrl(item) {
  return (item.noThumbnail ? item.fileURL : item.thumbnailURL) || item.fileURL || '';
}
