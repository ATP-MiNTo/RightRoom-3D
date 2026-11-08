import { canvasToBlob, contextOf, makeCanvas, MAX_PHOTO_SIDE } from './imageCodec';

/** A photo ready to store: the bytes of an image the browser can decode, at most 4096 px. */
export interface PreparedPhoto {
  bytes: ArrayBuffer;
  mime: string;
  width: number;
  height: number;
}

/** A message that can be shown to the person as it is. */
export class PhotoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PhotoError';
  }
}

export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
const SUPPORTED = 'Use a JPG, PNG, WebP or HEIC photo.';

const isHeic = (f: File): boolean => /^image\/hei[cf]$/i.test(f.type) || /\.hei[cf]$/i.test(f.name);
const isWeb = (f: File): boolean =>
  /^image\/(jpeg|png|webp)$/i.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);

/**
 * Turns an uploaded file into a storable photo. HEIC is converted with a decoder that is only
 * imported when a HEIC file arrives. A photo larger than 4096 px on the long side is scaled down
 * and re-encoded; a smaller one is stored as it came. The decoded bitmap is closed straight away.
 * Throws a `PhotoError` with a friendly message for a file that cannot be used.
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (!isHeic(file) && !isWeb(file))
    throw new PhotoError(`“${file.name}” is not a supported photo. ${SUPPORTED}`);
  let blob: Blob = file;
  if (isHeic(file)) {
    try {
      const { default: heic2any } = await import('heic2any');
      const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 });
      blob = Array.isArray(out) ? out[0]! : out;
    } catch {
      throw new PhotoError(
        `“${file.name}” is a HEIC file this browser could not convert. Export it as JPG and try again.`,
      );
    }
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new PhotoError(
      `“${file.name}” could not be read as a photo. It may be damaged. ${SUPPORTED}`,
    );
  }
  try {
    const long = Math.max(bitmap.width, bitmap.height);
    if (long <= MAX_PHOTO_SIDE) {
      return {
        bytes: await blob.arrayBuffer(),
        mime: blob.type || 'image/jpeg',
        width: bitmap.width,
        height: bitmap.height,
      };
    }
    const k = MAX_PHOTO_SIDE / long;
    const width = Math.max(1, Math.round(bitmap.width * k));
    const height = Math.max(1, Math.round(bitmap.height * k));
    const canvas = makeCanvas(width, height);
    const ctx = contextOf(canvas);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    const scaled = await canvasToBlob(canvas, 'image/webp', 0.95);
    return { bytes: await scaled.arrayBuffer(), mime: scaled.type || 'image/webp', width, height };
  } catch (e) {
    if (e instanceof PhotoError) throw e;
    throw new PhotoError(`“${file.name}” could not be prepared. ${SUPPORTED}`);
  } finally {
    bitmap.close();
  }
}
