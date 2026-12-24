// Finds windows, doors, shelves, vents and so on in one picture. A child process of the host, so a graphics driver that falls over
// takes this down and not the haunt. Nothing is saved and nothing leaves the PC. Model: OWLv2 base (Google, Apache 2.0).
// First time on a new PC, with internet: npm install && npm run setup
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { AutoModelForZeroShotObjectDetection, AutoProcessor, AutoTokenizer, RawImage, env } from '@huggingface/transformers';

const MODEL = 'Xenova/owlv2-base-patch16-ensemble';
const MIN_SCORE = 0.28;
// What the model is asked for, and what the phone gets to hear.
const WORDS = [
  ['window', 'window'], ['door', 'door'], ['doorway', 'doorway'], ['shelf', 'shelf'], ['bookcase', 'shelf'], ['cabinet', 'cabinet'],
  ['air vent', 'vent'], ['mirror', 'mirror'], ['picture frame', 'picture'], ['table', 'table'], ['television', 'tv'],
  ['light switch', 'switch'], ['curtain', 'curtain'],
];

env.cacheDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'models');
env.allowRemoteModels = process.argv.includes('--download');

let ready;
async function load() {
  const processor = await AutoProcessor.from_pretrained(MODEL);
  const tokenizer = await AutoTokenizer.from_pretrained(MODEL);
  const text = tokenizer(WORDS.map(([w]) => `a photo of a ${w}`), { padding: true, truncation: true });
  let model;
  for (const device of process.env.HAUNT_EYES_DEVICE ? [process.env.HAUNT_EYES_DEVICE] : ['dml', 'cpu']) {
    try {
      model = await AutoModelForZeroShotObjectDetection.from_pretrained(MODEL, { dtype: 'fp16', device, session_options: { intraOpNumThreads: 4 } });
      console.log(`[Haunt eyes] ready on ${device}`);
      break;
    } catch (error) {
      console.warn(`[Haunt eyes] ${device}: ${error?.message ?? error}`);
    }
  }
  if (!model) throw new Error('no device can run the model');
  return { processor, text, model };
}

function overlap(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const size = (r) => (r[2] - r[0]) * (r[3] - r[1]);
  return Math.max((w * h) / (size(a) + size(b) - w * h), (0.8 * w * h) / Math.min(size(a), size(b)));
}

/** Boxes are left, top, right, bottom as shares of the picture. */
export async function look(jpeg) {
  const { processor, text, model } = await (ready ??= load());
  const image = (await RawImage.fromBlob(new Blob([jpeg]))).rgb();
  // The model wants a square. Squashing would move every box, so pad with grey, right and below.
  const side = Math.max(image.width, image.height);
  const square = new Uint8ClampedArray(side * side * 3).fill(127);
  for (let y = 0; y < image.height; y++) square.set(image.data.subarray(y * image.width * 3, (y + 1) * image.width * 3), y * side * 3);
  const { pixel_values } = await processor(new RawImage(square, side, side, 3));
  const out = await model({ ...text, pixel_values });
  const [, boxes, words] = out.logits.dims;
  const found = [];
  for (let i = 0; i < boxes; i++) {
    const row = out.logits.data.subarray(i * words, (i + 1) * words);
    let best = 0;
    for (let w = 1; w < words; w++) if (row[w] > row[best]) best = w;
    const score = 1 / (1 + Math.exp(-row[best]));
    if (score < MIN_SCORE) continue;
    const [x, y, w, h] = out.pred_boxes.data.subarray(i * 4, i * 4 + 4);
    const share = (v, size) => Math.round(Math.min(1, Math.max(0, (v * side) / size)) * 1e4) / 1e4;
    const box = [share(x - w / 2, image.width), share(y - h / 2, image.height), share(x + w / 2, image.width), share(y + h / 2, image.height)];
    if (box[2] - box[0] < 0.01 || box[3] - box[1] < 0.01) continue;
    found.push({ kind: WORDS[best][1], score: Math.round(score * 100) / 100, box });
  }
  found.sort((a, b) => b.score - a.score);
  const things = [];
  for (const one of found) if (things.length < 16 && !things.some((t) => overlap(t.box, one.box) > 0.55)) things.push(one);
  return things;
}

if (process.argv.includes('--download')) {
  await (ready ??= load());
  process.exit(0);
} else if (process.send) {
  process.on('disconnect', () => process.exit(0));
  process.on('message', async ({ id, jpeg }) => {
    try { process.send({ id, things: await look(jpeg) }); }
    catch (error) { process.send({ id, error: String(error?.message ?? error) }); }
  });
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { readFile } = await import('node:fs/promises');
  for (const file of process.argv.slice(2)) console.log(file, JSON.stringify(await look(await readFile(file))));
  process.exit(0);
}
