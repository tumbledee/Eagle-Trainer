/*
 * Export files: chooses file names and writes images and captions to the output folder.
 */

const fileSystem = require('fs');
const pathTools = require('path');

/** Replaces characters that are not allowed in file names. */
function makeSafeFileName(name) {
  return String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 80) || 'untitled';
}

/** Tells whether two files hold the same bytes. Compares the size first, because that is fast. */
async function haveSameContent(firstPath, secondPath) {
  const [first, second] = await Promise.all([fileSystem.promises.stat(firstPath), fileSystem.promises.stat(secondPath)]);
  if (first.size !== second.size) return false;
  const [firstBytes, secondBytes] = await Promise.all([
    fileSystem.promises.readFile(firstPath), fileSystem.promises.readFile(secondPath),
  ]);
  return firstBytes.equals(secondBytes);
}

/**
 * Hands out file names (without extension) for one export run.
 * With "name only", images already in the output folder are respected: the same image gets
 * its earlier name back, and a different image with that name gets the next free number (B-2).
 */
class FileNamer {
  constructor(outputFolder, naming) {
    this.outputFolder = outputFolder;
    this.naming = naming;
    this.usedNames = new Set();
    this.existingImages = new Map(); // lower case name without extension -> [file names]
    this.existingNumbers = new Map(); // lower case name without "-2" -> [numbers in use]
  }

  /** Reads which images the output folder already holds. */
  async readExistingFiles() {
    if (this.naming !== 'name') return;
    for (const fileName of await fileSystem.promises.readdir(this.outputFolder)) {
      const extension = pathTools.extname(fileName);
      if (!extension || extension.toLowerCase() === '.txt') continue;
      const key = pathTools.basename(fileName, extension).toLowerCase();
      if (!this.existingImages.has(key)) {
        this.existingImages.set(key, []);
        this.addNumber(key, 1);
        const numbered = key.match(/^(.+)-(\d+)$/);
        if (numbered && Number(numbered[2]) > 1) this.addNumber(numbered[1], Number(numbered[2]));
      }
      this.existingImages.get(key).push(fileName);
    }
  }

  /** Remembers that the output folder holds "name-number". */
  addNumber(baseName, number) {
    if (!this.existingNumbers.has(baseName)) this.existingNumbers.set(baseName, []);
    this.existingNumbers.get(baseName).push(number);
  }

  /** Returns the file name for an image. */
  async getName(item) {
    const safeName = makeSafeFileName(item.name);
    if (this.naming === 'id') return this.reserve(item.id);
    if (this.naming !== 'name') return this.reserve(`${safeName}_${item.id}`);

    const candidate = (number) => (number === 1 ? safeName : `${safeName}-${number}`);
    const existingNumbers = this.existingNumbers.get(safeName.toLowerCase()) || [];
    for (const number of [...existingNumbers].sort((first, second) => first - second)) {
      const key = candidate(number).toLowerCase();
      const existing = this.existingImages.get(key);
      if (existing && !this.usedNames.has(key) && await this.isSameImage(item, existing)) return this.reserve(candidate(number));
    }
    let number = 1;
    const isTaken = (key) => this.usedNames.has(key) || this.existingImages.has(key);
    while (isTaken(candidate(number).toLowerCase())) number++;
    return this.reserve(candidate(number));
  }

  /** Tells whether the only file with a name is the given image. */
  async isSameImage(item, existingFileNames) {
    if (existingFileNames.length !== 1) return false;
    const [fileName] = existingFileNames;
    if (pathTools.extname(fileName).toLowerCase() !== `.${item.ext}`.toLowerCase()) return false;
    return haveSameContent(item.filePath, pathTools.join(this.outputFolder, fileName));
  }

  /** Marks a name as taken in this run. */
  reserve(name) {
    this.usedNames.add(name.toLowerCase());
    return name;
  }
}

/** Copies the images and writes their captions. options.getTrainingKeywords(item) gives extra words. Reports every step through the callbacks. */
async function exportItems(items, options, { onProgress, onFailure }) {
  await fileSystem.promises.mkdir(options.outputFolder, { recursive: true });
  const namer = new FileNamer(options.outputFolder, options.naming);
  await namer.readExistingFiles();
  const result = { exported: 0, skipped: 0, failed: 0 };

  for (const [index, item] of items.entries()) {
    try {
      const name = await namer.getName(item);
      const imagePath = pathTools.join(options.outputFolder, `${name}.${item.ext}`);
      const captionPath = pathTools.join(options.outputFolder, `${name}.txt`);
      if (!options.overwrite && fileSystem.existsSync(imagePath)) {
        result.skipped++;
      } else {
        await fileSystem.promises.copyFile(item.filePath, imagePath);
        await fileSystem.promises.writeFile(captionPath, buildCaption(item.tags, options, options.getTrainingKeywords(item)), 'utf8');
        result.exported++;
      }
    } catch (error) {
      result.failed++;
      onFailure(item, error);
    }
    onProgress(index + 1);
  }
  return result;
}
