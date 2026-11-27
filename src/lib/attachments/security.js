import crypto from 'crypto';
import yauzl from 'yauzl';
import Contact from '../../models/Contact.js';
import Company from '../../models/Company.js';
import Lead from '../../models/Lead.js';
import Deal from '../../models/Deal.js';
import Ticket from '../../models/Ticket.js';
import Visit from '../../models/Visit.js';
import Quote from '../../models/Quote.js';
import Invoice from '../../models/Invoice.js';

export const MAX_ATTACHMENT_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB default per Vercel serverless envelope limit
export const MAX_ATTACHMENTS_PER_RECORD = 20;

export const PARENT_CONFIG = {
  contact: { view: 'contacts.view', edit: 'contacts.edit', model: Contact, name: 'Contact' },
  company: { view: 'companies.view', edit: 'companies.edit', model: Company, name: 'Company' },
  lead:    { view: 'leads.view',    edit: 'leads.edit',    model: Lead,    name: 'Lead' },
  deal:    { view: 'deals.view',    edit: 'deals.edit',    model: Deal,    name: 'Deal' },
  ticket:  { view: 'tickets.view',  edit: 'tickets.edit',  model: Ticket,  name: 'Ticket' },
  visit:   { view: 'visits.view',   edit: 'visits.edit',   model: Visit,   name: 'Visit' },
  quote:   { view: 'quotes.view',   edit: 'quotes.edit',   model: Quote,   name: 'Quote' },
  invoice: { view: 'invoices.view', edit: 'invoices.edit', model: Invoice, name: 'Invoice' },
};

/**
 * Returns parent authorization configuration and Model.
 */
export function getParentConfig(relatedToType) {
  if (!relatedToType || typeof relatedToType !== 'string') return null;
  return PARENT_CONFIG[relatedToType.toLowerCase()] || null;
}

/**
 * Sanitizes a client filename:
 * - Strips directory traversal sequences (../, ..\, /, \)
 * - Strips control characters
 * - Strips leading dots
 * - Truncates basename to max 100 characters while preserving extension
 */
export function sanitizeFilename(rawName) {
  if (!rawName || typeof rawName !== 'string') {
    return `attachment_${Date.now()}.bin`;
  }

  // Strip path traversal sequences and backslashes
  let clean = rawName.replace(/^.*[\\/]/, '');

  // Strip ASCII control characters and non-printable chars
  clean = clean.replace(/[\x00-\x1f\x7f]/g, '');

  // Strip leading dots to prevent hidden files
  clean = clean.replace(/^\.+/, '');

  // Split basename and extension
  const lastDot = clean.lastIndexOf('.');
  let ext = '';
  let base = clean;
  if (lastDot > 0) {
    base = clean.substring(0, lastDot);
    ext = clean.substring(lastDot).toLowerCase();
  }

  // Cap basename length
  base = base.substring(0, 100).trim();

  if (!base) {
    base = `attachment_${Date.now()}`;
  }

  return `${base}${ext}`;
}

/**
 * Computes SHA-256 hexadecimal checksum of a buffer.
 */
export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Inspects PKZip archive using yauzl by reading ONLY the Central Directory.
 * Never decompresses file entries (zip bomb immunity).
 * Validates entry count <= 1000, rejects encrypted archives, and checks for required Office Open XML paths.
 * 
 * @param {Buffer} buffer
 * @param {'docx'|'xlsx'} expectedType
 * @returns {Promise<{ valid: boolean, error?: string }>}
 */
export async function validateOfficeZip(buffer, expectedType) {
  return new Promise((resolve) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (err, zipfile) => {
      if (err) {
        return resolve({ valid: false, error: 'Malformed or corrupt ZIP archive' });
      }

      // Check entry count cap
      if (zipfile.entryCount > 1000) {
        return resolve({ valid: false, error: 'Archive exceeds 1,000 entries limit' });
      }

      const entryNames = new Set();
      let hasContentTypes = false;
      let hasOfficeDir = false;
      let isEncrypted = false;
      let hasPathTraversal = false;

      zipfile.readEntry();

      zipfile.on('entry', (entry) => {
        if (entry.isEncrypted()) {
          isEncrypted = true;
        }

        if (entry.fileName.includes('..') || entry.fileName.startsWith('/') || entry.fileName.startsWith('\\')) {
          hasPathTraversal = true;
        }

        entryNames.add(entry.fileName);

        if (entry.fileName === '[Content_Types].xml') {
          hasContentTypes = true;
        }

        if (expectedType === 'docx' && (entry.fileName.startsWith('word/') || entry.fileName === 'word')) {
          hasOfficeDir = true;
        } else if (expectedType === 'xlsx' && (entry.fileName.startsWith('xl/') || entry.fileName === 'xl')) {
          hasOfficeDir = true;
        }

        zipfile.readEntry();
      });

      zipfile.on('end', () => {
        if (isEncrypted) {
          return resolve({ valid: false, error: 'Encrypted archives are not permitted' });
        }
        if (hasPathTraversal) {
          return resolve({ valid: false, error: 'Archive contains invalid path traversal entries' });
        }
        if (!hasContentTypes) {
          return resolve({ valid: false, error: 'Archive is missing required [Content_Types].xml structure' });
        }
        if (!hasOfficeDir) {
          return resolve({
            valid: false,
            error: `Archive is missing required ${expectedType === 'docx' ? 'word/' : 'xl/'} directory structure`,
          });
        }
        return resolve({ valid: true });
      });

      zipfile.on('error', (zipErr) => {
        return resolve({ valid: false, error: zipErr.message || 'ZIP processing error' });
      });
    });
  });
}

/**
 * Validates text buffer (CSV and plain text) across the ENTIRE buffer.
 * - Rejects any NUL byte (0x00)
 * - Verifies strict UTF-8 decoding
 * - Scans for document-level HTML/SVG/script injection (defense in depth)
 * 
 * Note: The active-content regexes are defence in depth only; the real boundary
 * is allowlist + nosniff + sandbox CSP + attachment disposition.
 * 
 * @param {Buffer} buffer
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateTextBuffer(buffer) {
  // 1. Entire buffer NUL byte scan
  if (buffer.includes(0x00)) {
    return { valid: false, error: 'File contains binary NUL bytes; not valid text' };
  }

  // 2. Strict UTF-8 decoding of the whole buffer
  let text = '';
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    text = decoder.decode(buffer);
  } catch {
    return { valid: false, error: 'File contains invalid UTF-8 byte sequences' };
  }

  // 3. Document-level active content markup detection (defense in depth)
  // Rejects root HTML/SVG documents or script injection while permitting URLs like "javascript:" in CSV cells
  const forbiddenPatterns = [
    /^\s*<!doctype\s+html/i,
    /^\s*<html[\s>]/i,
    /^\s*<svg[\s>]/i,
    /<\?xml[\s\S]*?<svg/i,
    /<script[\s>]/i,
    /<iframe[\s>]/i,
  ];

  for (const pattern of forbiddenPatterns) {
    if (pattern.test(text)) {
      return { valid: false, error: 'Active content (HTML/SVG/Script) is not permitted' };
    }
  }

  return { valid: true };
}

/**
 * Validates file content bytes against the allowlist and checks for extension alignment.
 * Returns { valid: true, mimeType } or { valid: false, error }.
 * 
 * @param {Buffer} buffer - Complete file bytes in memory
 * @param {string} filename - Original sanitized filename
 * @returns {Promise<{ valid: boolean, mimeType?: string, error?: string }>}
 */
export async function validateFileContent(buffer, filename) {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Uploaded file is empty' };
  }

  if (buffer.length > MAX_ATTACHMENT_SIZE_BYTES) {
    return { valid: false, error: `File exceeds the ${MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024)} MB upload limit` };
  }

  const ext = (filename.slice(filename.lastIndexOf('.')) || '').toLowerCase();

  // 1. PDF: %PDF- (0x25, 0x50, 0x44, 0x46, 0x2D)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    if (ext !== '.pdf') {
      return { valid: false, error: `File extension (${ext}) does not match detected content type (application/pdf)` };
    }
    return { valid: true, mimeType: 'application/pdf' };
  }

  // 2. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    if (ext !== '.png') {
      return { valid: false, error: `File extension (${ext}) does not match detected content type (image/png)` };
    }
    return { valid: true, mimeType: 'image/png' };
  }

  // 3. JPEG: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    if (ext !== '.jpg' && ext !== '.jpeg') {
      return { valid: false, error: `File extension (${ext}) does not match detected content type (image/jpeg)` };
    }
    return { valid: true, mimeType: 'image/jpeg' };
  }

  // 4. WebP: RIFF .... WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 && // RIFF
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50    // WEBP
  ) {
    if (ext !== '.webp') {
      return { valid: false, error: `File extension (${ext}) does not match detected content type (image/webp)` };
    }
    return { valid: true, mimeType: 'image/webp' };
  }

  // 5. DOCX / XLSX: PK header (50 4B 03 04) + Central Directory check
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    if (ext === '.docx') {
      const zipCheck = await validateOfficeZip(buffer, 'docx');
      if (!zipCheck.valid) {
        return { valid: false, error: zipCheck.error || 'Invalid DOCX document archive' };
      }
      return { valid: true, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    } else if (ext === '.xlsx') {
      const zipCheck = await validateOfficeZip(buffer, 'xlsx');
      if (!zipCheck.valid) {
        return { valid: false, error: zipCheck.error || 'Invalid XLSX spreadsheet archive' };
      }
      return { valid: true, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    } else {
      return {
        valid: false,
        error: `Generic or unallowed ZIP archives are not permitted (extension: ${ext || 'none'})`,
      };
    }
  }

  // 6. CSV or Plain Text: Text validation across whole buffer
  if (ext === '.csv' || ext === '.txt') {
    const textCheck = validateTextBuffer(buffer);
    if (!textCheck.valid) {
      return { valid: false, error: textCheck.error };
    }

    if (ext === '.csv') {
      return { valid: true, mimeType: 'text/csv' };
    }
    return { valid: true, mimeType: 'text/plain' };
  }

  // If no allowed rule matched:
  return {
    valid: false,
    error: `File type not allowed or content does not match allowlist (extension: ${ext || 'unknown'})`,
  };
}
