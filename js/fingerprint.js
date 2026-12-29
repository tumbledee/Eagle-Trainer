/*
 * Fingerprint: recognizes copies of rejected images without any AI.
 * sha256 finds identical files. The difference hash (dHash) finds the same picture
 * after resizing or recompressing, but it can be wrong, so it only warns.
 */
const Fingerprint = {
  // Up to this many of the 128 bits may differ for two pictures to count as alike.
  maximumDistance: 4,

  /** Reads a file and returns { sha256, differenceHash }. The hash is '' if the picture cannot be decoded. */
  async ofFile(filePath) {
    const bytes = await require('fs').promises.readFile(filePath);
    const sha256 = require('crypto').createHash('sha256').update(bytes).digest('hex');
    let differenceHash = '';
    try {
      differenceHash = await this.differenceHash(bytes);
    } catch (error) {
      console.warn('No picture fingerprint for', filePath, error);
    }
    return { sha256, differenceHash };
  },

  /**
   * Reduces the picture to 9 × 9 gray averages. Each bit then says whether a field is
   * clearly brighter than its right neighbor (64 bits) or its lower neighbor (64 bits).
   * The averages and the small margin keep noise from saving or resizing out of the result.
   */
  async differenceHash(bytes) {
    const fieldSize = 8;
    const width = 9 * fieldSize;
    // The browser shrinks smoothly here; drawing on a tiny canvas would skip pixels.
    const bitmap = await createImageBitmap(new Blob([bytes]), { resizeWidth: width, resizeHeight: width, resizeQuality: 'high' });
    const context = new OffscreenCanvas(width, width).getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data } = context.getImageData(0, 0, width, width);
    const fields = new Array(81).fill(0);
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        const start = (y * width + x) * 4;
        const gray = data[start] * 0.299 + data[start + 1] * 0.587 + data[start + 2] * 0.114;
        fields[Math.floor(y / fieldSize) * 9 + Math.floor(x / fieldSize)] += gray / (fieldSize * fieldSize);
      }
    }
    const margin = 2;
    let bits = '';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const field = fields[y * 9 + x];
        bits += field > fields[y * 9 + x + 1] + margin ? '1' : '0';
        bits += field > fields[(y + 1) * 9 + x] + margin ? '1' : '0';
      }
    }
    return bits;
  },

  /** Compares two fingerprints: 'same', 'similar' or ''. */
  compare(first, second) {
    if (first.sha256 && first.sha256 === second.sha256) return 'same';
    if (!first.differenceHash || !second.differenceHash) return '';
    // Almost empty pictures have nearly all bits equal and would match each other.
    const ones = [...first.differenceHash].filter((bit) => bit === '1').length;
    if (ones < 12 || ones > 116) return '';
    let distance = 0;
    for (let index = 0; index < first.differenceHash.length; index++) {
      if (first.differenceHash[index] !== second.differenceHash[index]) distance++;
    }
    return distance <= this.maximumDistance ? 'similar' : '';
  },
};
