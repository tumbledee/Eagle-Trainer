/*
 * Size check: sorts images into the resolution buckets of a trainer and finds images that are too small.
 * Plain calculation, without Eagle or the page.
 *
 * Trainers cannot mix image shapes in one batch. They scale each image to the nearest of some fixed
 * shapes, the buckets, and crop what is left over. All buckets have about as many pixels as a square
 * of the training resolution. The rules here follow kohya's scripts; other trainers differ slightly.
 */

const TRAINING_RESOLUTIONS = [512, 768, 1024, 1280, 1536];
const BUCKET_STEP = 64;       // Buckets grow in steps of 64 pixels
const BUCKET_SHORTEST = 256;
const BUCKET_LONGEST = 2048;
const TOO_SMALL_SCALE = 4 / 3; // Enlarged by more than a third: clearly blurred. 768 x 768 is just enough for 1024

/** Resolution and batch size the dataset will be trained with. Older plans have none. */
function getTechnicalSettings(plan) {
  return { resolution: 1024, batchSize: 4, ...plan.technical };
}

/** Lists all buckets of a training resolution as { width, height }. */
function listBuckets(resolution) {
  const buckets = new Map();
  const addBucket = (width, height) => buckets.set(`${width}x${height}`, { width, height });
  const square = Math.floor(resolution / BUCKET_STEP) * BUCKET_STEP;
  addBucket(square, square);
  for (let width = BUCKET_SHORTEST; width <= BUCKET_LONGEST; width += BUCKET_STEP) {
    const height = Math.min(BUCKET_LONGEST, Math.floor(resolution * resolution / width / BUCKET_STEP) * BUCKET_STEP);
    if (height < BUCKET_SHORTEST) continue;
    addBucket(width, height);
    addBucket(height, width);
  }
  return [...buckets.values()];
}

/**
 * Finds the bucket of an image and how well it fills it.
 * Returns { bucket, scale, level }. scale above 1 means the image is enlarged.
 * level: 'fits', 'enlarged', 'tooSmall', or 'unknown' if Eagle has no size.
 */
function checkSize(item, buckets) {
  if (!(item.width > 0 && item.height > 0)) return { bucket: null, scale: 0, level: 'unknown' };
  const shape = item.width / item.height;
  const difference = (bucket) => Math.abs(bucket.width / bucket.height - shape);
  const bucket = buckets.reduce((best, other) => (difference(other) < difference(best) ? other : best));
  // The image has to cover the whole bucket, so the side that needs more decides.
  const scale = Math.max(bucket.width / item.width, bucket.height / item.height);
  let level = 'fits';
  if (scale > TOO_SMALL_SCALE) level = 'tooSmall';
  else if (scale > 1) level = 'enlarged';
  return { bucket, scale, level };
}

/** Sorts images into the buckets they use, from tall to wide: [{ bucket, items, levels: { fits, enlarged, tooSmall, unknown } }]. */
function groupByBucket(items, resolution) {
  const buckets = listBuckets(resolution);
  const rows = new Map();
  for (const item of items) {
    const { bucket, level } = checkSize(item, buckets);
    const key = bucket ? `${bucket.width}x${bucket.height}` : '';
    if (!rows.has(key)) rows.set(key, { bucket, items: [], levels: { fits: [], enlarged: [], tooSmall: [], unknown: [] } });
    rows.get(key).items.push(item);
    rows.get(key).levels[level].push(item);
  }
  const shapeOf = ({ bucket }) => (bucket ? bucket.width / bucket.height : Infinity); // Unknown sizes come last.
  return [...rows.values()].sort((first, second) => shapeOf(first) - shapeOf(second));
}
