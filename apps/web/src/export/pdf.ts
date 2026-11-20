/**
 * A minimal one-page PDF that shows one raster image over the whole page. Pure: it takes bytes and
 * returns bytes, with no DOM and no dependency. PDF 1.4, one uncompressed content stream, a
 * cross-reference table with exact byte offsets.
 */

export interface PdfImage {
  /** Image pixels: a whole JPEG file for DCTDecode, or zlib-compressed 8-bit RGB rows for FlateDecode. */
  data: Uint8Array;
  filter: 'DCTDecode' | 'FlateDecode';
  width: number;
  height: number;
}

export interface PdfPage {
  /** Page size in points (1/72 inch). */
  width: number;
  height: number;
  /** Document title, written into the Info dictionary. */
  title?: string;
  /** Creation time, written into the Info dictionary. */
  date?: Date;
}

const ascii = (s: string): Uint8Array => {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
};

/** A PDF text string as UTF-16BE hex with a byte-order mark, so any name survives. */
export function pdfTextString(s: string): string {
  let hex = 'FEFF';
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0');
  return `<${hex.toUpperCase()}>`;
}

const two = (n: number) => String(n).padStart(2, '0');

/** A PDF date, `D:YYYYMMDDHHmmSSZ`, in UTC. */
export function pdfDate(d: Date): string {
  return `D:${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}${two(d.getUTCHours())}${two(d.getUTCMinutes())}${two(d.getUTCSeconds())}Z`;
}

/** Numbers as PDF writes them: at most three decimals, no exponent. */
const num = (n: number) => String(Math.round(n * 1000) / 1000);

/** Builds the PDF file. The image is stretched to the whole page. */
export function buildImagePdf(image: PdfImage, page: PdfPage): Uint8Array {
  const parts: Uint8Array[] = [];
  let length = 0;
  const offsets: number[] = [];
  const push = (b: Uint8Array) => {
    parts.push(b);
    length += b.length;
  };
  const text = (s: string) => push(ascii(s));
  const object = (n: number, body: string, stream?: Uint8Array) => {
    offsets[n] = length;
    text(`${n} 0 obj\n${body}\n`);
    if (stream) {
      text('stream\n');
      push(stream);
      text('\nendstream\n');
    }
    text('endobj\n');
  };

  const content = ascii(`q\n${num(page.width)} 0 0 ${num(page.height)} 0 0 cm\n/Im0 Do\nQ\n`);
  const info: string[] = ['/Producer (RightRoom-3D)'];
  if (page.title !== undefined) info.push(`/Title ${pdfTextString(page.title)}`);
  if (page.date) info.push(`/CreationDate (${pdfDate(page.date)})`);

  // header, with a comment of high bytes so tools treat the file as binary
  text('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(page.width)} ${num(page.height)}] ` +
      '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>',
  );
  object(
    4,
    `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${image.filter} /Length ${image.data.length} >>`,
    image.data,
  );
  object(5, `<< /Length ${content.length} >>`, content);
  object(6, `<< ${info.join(' ')} >>`);

  const xref = length;
  const count = offsets.length;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  text(table);
  text(`trailer\n<< /Size ${count} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Packs RGBA pixels (as canvas `getImageData` gives them) into RGB rows, dropping alpha. */
export function rgbaToRgb(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const n = rgba.length / 4;
  const out = new Uint8Array(n * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    out[j] = rgba[i]!;
    out[j + 1] = rgba[i + 1]!;
    out[j + 2] = rgba[i + 2]!;
  }
  return out;
}
