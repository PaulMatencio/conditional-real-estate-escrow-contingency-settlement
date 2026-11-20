/**
 * Transaction-log export as a PDF (A4 landscape, one table), written by hand so the dApp needs no extra dependency and
 * nothing leaves the browser. Text only, standard Helvetica (Latin-1; other characters become "?"). Pure: the caller
 * turns log entries into plain strings.
 */
export interface PdfRow {
  /** One string per column; "\n" starts a new line inside a cell. */
  cells: string[];
  /** Optional full-width line under the row (an error message). */
  note?: string;
}

export interface PdfTable {
  title: string;
  /** Lines under the title (generation time, network, scope). */
  subtitle: string[];
  headers: string[];
  /** Column widths in points; their sum should stay under 770 (A4 landscape minus margins). */
  widths: number[];
  rows: PdfRow[];
}

const PAGE_W = 842;
const PAGE_H = 595;
const MARGIN = 36;
const BODY = 7;
const HEAD = 8;
const LEAD = 9;
/** Average Helvetica glyph width in em, rounded up so wrapped text never leaves its column. */
const EM = 0.56;

const latin1 = (s: string): string =>
  s
    .replace(/[—–]/g, '-')
    .replace(/…/g, '...')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x0a\x20-\x7e\xa0-\xff]/g, '?');
const esc = (s: string): string => latin1(s).replace(/[\\()]/g, (m) => `\\${m}`);

/** Word wrap to a column; a word longer than the column (a hash) is cut. */
export function wrapText(text: string, width: number, size: number): string[] {
  const max = Math.max(4, Math.floor(width / (EM * size)));
  const out: string[] = [];
  for (const para of latin1(text).split('\n')) {
    let line = '';
    for (let word of para.split(' ')) {
      while (word.length > max) {
        if (line) {
          out.push(line);
          line = '';
        }
        out.push(word.slice(0, max));
        word = word.slice(max);
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= max) line += ` ${word}`;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

export function buildTablePdf(table: PdfTable): Uint8Array<ArrayBuffer> {
  const total = table.widths.reduce((a, b) => a + b, 0);
  const xs = table.widths.map((_, i) => MARGIN + table.widths.slice(0, i).reduce((a, b) => a + b, 0));
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = MARGIN;
  const text = (x: number, top: number, s: string, size: number, bold = false) => {
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${(PAGE_H - top).toFixed(1)} Td (${esc(s)}) Tj ET`);
  };
  const rule = (top: number, gray: number) => {
    ops.push(`${gray} G 0.5 w ${MARGIN} ${(PAGE_H - top).toFixed(1)} m ${MARGIN + total} ${(PAGE_H - top).toFixed(1)} l S`);
  };
  const tableHead = () => {
    table.headers.forEach((h, i) => text(xs[i], y + HEAD, h, HEAD, true));
    y += HEAD + 4;
    rule(y, 0);
    y += 3;
  };
  const newPage = (first: boolean) => {
    if (ops.length) pages.push(ops);
    ops = [];
    y = MARGIN;
    if (first) {
      text(MARGIN, y + 14, table.title, 14, true);
      y += 22;
      for (const line of table.subtitle) {
        text(MARGIN, y + HEAD, line, HEAD);
        y += LEAD + 1;
      }
      y += 6;
    }
    tableHead();
  };

  newPage(true);
  for (const row of table.rows) {
    const cols = row.cells.map((c, i) => wrapText(c, table.widths[i] - 6, BODY));
    const note = row.note ? wrapText(`! ${row.note}`, total - 6, BODY) : [];
    const h = Math.max(1, ...cols.map((c) => c.length)) * LEAD + note.length * LEAD + 4;
    if (y + h > PAGE_H - MARGIN - 14) newPage(false);
    cols.forEach((lines, i) => lines.forEach((l, k) => text(xs[i], y + BODY + k * LEAD, l, BODY)));
    const rowLines = Math.max(1, ...cols.map((c) => c.length));
    note.forEach((l, k) => text(xs[0], y + BODY + (rowLines + k) * LEAD, l, BODY));
    y += h;
    rule(y - 2, 0.8);
  }
  pages.push(ops);

  // Footer on every page, now that the page count is known.
  const n = pages.length;
  pages.forEach((p, i) => p.push(`BT /F1 7 Tf ${MARGIN} ${MARGIN - 18} Td (${esc(`Page ${i + 1} / ${n}`)}) Tj ET`));

  const objs: string[] = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${6 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((p, i) => {
    const content = p.join('\n');
    objs[5 + 2 * i] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    objs[6 + 2 * i] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`;
  });

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id++) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  // An ArrayBuffer-backed array (not ArrayBufferLike), so it is a valid Blob part.
  const bytes = new Uint8Array(new ArrayBuffer(out.length));
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
