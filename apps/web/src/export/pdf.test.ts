import { unzlibSync, zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildImagePdf, pdfDate, pdfTextString, rgbaToRgb } from './pdf';

const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

/** Reads the cross-reference table through `startxref` and checks every offset. */
function parse(bytes: Uint8Array) {
  const text = latin1(bytes);
  const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
  expect(text.slice(start, start + 4)).toBe('xref');
  const head = /^xref\n0 (\d+)\n/.exec(text.slice(start))!;
  const count = Number(head[1]);
  const rows = text
    .slice(start + head[0].length)
    .split('\n')
    .slice(0, count);
  expect(rows[0]).toBe('0000000000 65535 f ');
  const offsets = rows.slice(1).map((r) => {
    expect(r).toMatch(/^\d{10} 00000 n $/);
    return Number(r.slice(0, 10));
  });
  offsets.forEach((o, i) =>
    expect(text.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`),
  );
  const trailer = /trailer\n<< ([^>]*) >>/.exec(text)![1]!;
  return { text, count, offsets, trailer };
}

describe('one-page image PDF', () => {
  const rgb = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]);
  const pdf = buildImagePdf(
    { data: zlibSync(rgb), filter: 'FlateDecode', width: 2, height: 2 },
    {
      width: 842,
      height: 595,
      title: 'Wohnung (Süd)',
      date: new Date(Date.UTC(2026, 10, 20, 9, 5, 7)),
    },
  );

  it('starts with the header and a binary comment, and ends with %%EOF', () => {
    expect(latin1(pdf.slice(0, 9))).toBe('%PDF-1.4\n');
    expect(pdf[9]).toBe(0x25);
    expect(pdf[10]! & 0x80).toBe(0x80);
    expect(latin1(pdf).endsWith('%%EOF\n')).toBe(true);
  });

  it('has a cross-reference table whose offsets point at each object', () => {
    const { count, trailer } = parse(pdf);
    expect(count).toBe(7);
    expect(trailer).toContain('/Size 7');
    expect(trailer).toContain('/Root 1 0 R');
    expect(trailer).toContain('/Info 6 0 R');
  });

  it('sizes the page in points and draws the image over all of it', () => {
    const { text } = parse(pdf);
    expect(text).toContain('/MediaBox [0 0 842 595]');
    expect(text).toContain('842 0 0 595 0 0 cm\n/Im0 Do');
    expect(text).toContain(
      '/Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode',
    );
  });

  it('stores the image stream with its exact length, and it inflates back to the pixels', () => {
    const { text } = parse(pdf);
    const m = /\/Length (\d+) >>\nstream\n/.exec(text)!;
    const at = m.index + m[0].length;
    const len = Number(m[1]);
    expect(text.slice(at + len, at + len + 10)).toBe('\nendstream');
    expect(Array.from(unzlibSync(pdf.slice(at, at + len)))).toEqual(Array.from(rgb));
  });

  it('writes the title as UTF-16 and the date in UTC', () => {
    expect(pdfTextString('Süd')).toBe('<FEFF005300FC0064>');
    expect(pdfDate(new Date(Date.UTC(2026, 10, 20, 9, 5, 7)))).toBe('D:20261120090507Z');
    const { text } = parse(pdf);
    expect(text).toContain(`/Title ${pdfTextString('Wohnung (Süd)')}`);
    expect(text).toContain('/CreationDate (D:20261120090507Z)');
  });

  it('embeds a JPEG as DCTDecode', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const out = buildImagePdf(
      { data: jpeg, filter: 'DCTDecode', width: 10, height: 20 },
      { width: 595, height: 842 },
    );
    const { text } = parse(out);
    expect(text).toContain('/Filter /DCTDecode /Length 4');
    expect(text).toContain('/MediaBox [0 0 595 842]');
    expect(text).not.toContain('/Title');
  });

  it('drops alpha from RGBA pixels', () => {
    expect(Array.from(rgbaToRgb(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 0])))).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
  });
});
