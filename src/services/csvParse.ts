// CSV parse/serialize helpers for the data engine (replaces the papaparse
// layer danfojs carried). Deliberately small: RFC-quoted fields, delimiter
// sniffing between , ; and tab, papaparse-parity options used by LoadCsv.

export type CsvParseOptions = {
  /** explicit delimiter; sniffing is skipped when given */
  delimiter?: string;
  /** first line becomes the header (caller decides; parity with header: true) */
  header?: boolean;
};

const DELIMITERS = [",", ";", "\t"];

export function sniffDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  let best = ",";
  let bestCount = -1;
  for (const d of DELIMITERS) {
    let count = 0;
    let quoted = false;
    for (const ch of firstLine) {
      if (ch === '"') quoted = !quoted;
      else if (ch === d && !quoted) count++;
    }
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

/** Parses a CSV/DSV string into an array of row arrays (string cells). */
export function parseCsv(text: string, options: CsvParseOptions = {}): string[][] {
  const delimiter = options.delimiter ?? sniffDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < text.length) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      quoted = true;
      i++;
      continue;
    }
    if (ch === delimiter) {
      endField();
      i++;
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
      i++;
      continue;
    }
    field += ch;
    i++;
  }
  // flush trailing field/row (empty final line does not produce an empty row)
  if (field !== "" || row.length > 0) {
    endRow();
  }
  return rows;
}

/** Serializes a 2D array of cells into a CSV string (RFC quoting). */
export function stringifyCsv(rows: any[][], delimiter: string = ","): string {
  const quoteCell = (cell: any): string => {
    const s = cell === null || cell === undefined ? "" : String(cell);
    if (s.includes('"') || s.includes(delimiter) || s.includes("\n") || s.includes("\r")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  return rows.map((row) => row.map(quoteCell).join(delimiter)).join("\n");
}
