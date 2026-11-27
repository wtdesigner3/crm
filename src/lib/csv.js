/**
 * RFC 4180 compliant CSV utility functions for CRM data export and import
 */

/**
 * Escapes a single value according to RFC 4180 rules.
 * Wraps values containing commas, quotes, or newlines in double quotes,
 * and escapes internal quotes by doubling them (" -> "").
 *
 * @param {any} value
 * @returns {string}
 */
export function escapeCsvField(value) {
  if (value === null || value === undefined) {
    return '';
  }

  let str = String(value);
  const trimmed = str.trim();

  // Neutralize CSV Formula Injection (DDE / Spreadsheet formula execution)
  // Only neutralize when the cell starts with =, +, -, @, \t, or \r
  // AND is NOT a plain numeric value (e.g. -5, +42, 12.3)
  // AND is NOT an international phone number (e.g. +1 555-0100, +91 9876543210)
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    const isPlainNumber = /^[+-]?\d+(?:\.\d+)?$/.test(trimmed);
    const isPhoneNumber = /^\+[\d\s\-().]{7,}$/.test(trimmed);

    if (!isPlainNumber && !isPhoneNumber) {
      str = `'${str}`;
    }
  }

  // If the string contains comma, double-quote, or newline, it must be quoted
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Converts an array of headers and rows into an RFC 4180 CSV string.
 *
 * @param {string[]} headers - Array of column header names
 * @param {Array<Array<any>>} rows - Array of row arrays
 * @returns {string} - Complete CSV content
 */
export function generateCsv(headers, rows) {
  const headerLine = headers.map(escapeCsvField).join(',');
  const rowLines = rows.map((row) => row.map(escapeCsvField).join(','));
  return [headerLine, ...rowLines].join('\r\n');
}

/**
 * Parses a CSV string into an array of objects or rows according to RFC 4180.
 * Handles quoted fields, escaped quotes (""), and multiline cells.
 *
 * @param {string} csvText - Raw CSV content
 * @returns {{ headers: string[], rows: Array<Record<string, string>> }}
 */
export function parseCsv(csvText) {
  if (!csvText || typeof csvText !== 'string') {
    return { headers: [], rows: [] };
  }

  // Normalize newlines
  const text = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        // Lookahead for escaped quote ("")
        if (i + 1 < text.length && text[i + 1] === '"') {
          currentField += '"';
          i += 2;
          continue;
        } else {
          // Closing quote
          inQuotes = false;
          i++;
          continue;
        }
      } else {
        currentField += char;
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      } else if (char === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
        i++;
        continue;
      } else if (char === '\n') {
        currentRow.push(currentField.trim());
        // Only push non-empty rows
        if (currentRow.some((f) => f.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
        i++;
        continue;
      } else {
        currentField += char;
        i++;
        continue;
      }
    }
  }

  // Push final field/row if any
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((f) => f.length > 0)) {
      rows.push(currentRow);
    }
  }

  if (rows.length === 0) {
    return { headers: [], rows: [] };
  }

  const rawHeaders = rows[0];
  const headers = rawHeaders.map((h) => h.trim());
  const dataRows = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const obj = {};
    for (let h = 0; h < headers.length; h++) {
      const headerKey = headers[h] || `col_${h}`;
      obj[headerKey] = row[h] !== undefined ? row[h] : '';
    }
    dataRows.push(obj);
  }

  return { headers, rows: dataRows };
}
