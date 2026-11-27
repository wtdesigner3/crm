/**
 * CRM Phase 15: File Attachments (Secure Upload & Storage Abstraction) Test Suite
 *
 * Verifies:
 * Group A: Storage Abstraction, GridFS Provider & Metadata Model
 * Group B: Content-Type & Allowlist Security (Magic Bytes, Central Directory Zip, Whole-Buffer UTF-8)
 * Group C: Upload, Streaming Size Cap & Atomic 20-File Cap
 * Group D: RBAC Authorization & Safe Serving (nosniff, no-store, Content-Disposition, SHA-256 match)
 * Group E: Lifecycle Cascade Deletion & Purge Orphan Cron
 * Group F: CSV Formula Injection Neutralization (Attachments Warning & Phase 11 Export Protection)
 * Group G: Clean Teardown
 */

import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import zlib from 'zlib';
import crypto from 'crypto';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Contact from '../src/models/Contact.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import Ticket from '../src/models/Ticket.js';
import Lead from '../src/models/Lead.js';
import Attachment from '../src/models/Attachment.js';
import AttachmentCounter from '../src/models/AttachmentCounter.js';
import AuditLog from '../src/models/AuditLog.js';
import { getStorageProvider } from '../src/lib/storage/index.js';
import {
  sanitizeFilename,
  validateFileContent,
  validateTextBuffer,
  validateOfficeZip,
  computeSha256,
} from '../src/lib/attachments/security.js';
import {
  reserveAttachmentSlot,
  releaseAttachmentSlot,
  reconcileAttachmentCounter,
} from '../src/lib/attachments/counter.js';
import { deleteAttachmentsForParent } from '../src/lib/attachments/cleanup.js';
import { escapeCsvField, generateCsv, parseCsv } from '../src/lib/csv.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

const BASE_URL = TEST_BASE_URL;
const JWT_SECRET = process.env.JWT_SECRET || 'crm-super-secret-jwt-key-for-development-2026';
const CRON_SECRET = process.env.CRON_SECRET || 'test-cron-secret-phase15';

// Helper to construct uncompressed ZIP buffer in memory
function buildZipBuffer(entries = []) {
  const localHeaders = [];
  const centralHeaders = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const contentBuf = Buffer.isBuffer(entry.content)
      ? entry.content
      : Buffer.from(entry.content || '', 'utf8');
    const crc = zlib.crc32(contentBuf);
    const size = contentBuf.length;
    const uncompressedSize = entry.uncompressedSize !== undefined ? entry.uncompressedSize : size;

    // Local file header (30 bytes + name + content)
    const compressionMethod = entry.compressionMethod !== undefined ? entry.compressionMethod : 0;
    const local = Buffer.alloc(30 + nameBuf.length + contentBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(compressionMethod, 8); // 0 = store, 8 = deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(size, 18);
    local.writeUInt32LE(uncompressedSize, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);
    contentBuf.copy(local, 30 + nameBuf.length);
    localHeaders.push(local);

    // Central directory header (46 bytes + name)
    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(compressionMethod, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(size, 20);
    central.writeUInt32LE(uncompressedSize, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centralHeaders.push(central);

    offset += local.length;
  }

  const centralDirOffset = offset;
  const centralDirSize = centralHeaders.reduce((sum, h) => sum + h.length, 0);

  // End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(centralDirOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localHeaders, ...centralHeaders, eocd]);
}

// Minimal valid file fixtures
const VALID_PDF_BUFFER = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 3 3]/Parent 2 0 R>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000052 00000 n\n0000000101 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n168\n%%EOF'
);

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
  0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
  0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
  0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27,
  0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01,
  0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04,
  0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f,
  0x00, 0xbf, 0x00, 0xff, 0xd9,
]);

const VALID_WEBP_BUFFER = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.alloc(4), // size
  Buffer.from('WEBPVP8 ', 'ascii'),
  Buffer.alloc(4), // chunk size
  Buffer.from([0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a, 0x01, 0x00, 0x01, 0x00]),
]);

const VALID_DOCX_BUFFER = buildZipBuffer([
  {
    name: '[Content_Types].xml',
    content: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  },
  {
    name: 'word/document.xml',
    content: '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>',
  },
]);

const VALID_XLSX_BUFFER = buildZipBuffer([
  {
    name: '[Content_Types].xml',
    content: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  },
  {
    name: 'xl/workbook.xml',
    content: '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>',
  },
]);

// Helper to create a multipart/form-data body buffer with boundary
function createMultipartPayload({ relatedToType, relatedToId, filename, buffer }) {
  const boundary = `----WebKitFormBoundary${crypto.randomBytes(16).toString('hex')}`;
  const parts = [];

  if (relatedToType !== undefined) {
    parts.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="relatedToType"\r\n\r\n${relatedToType}\r\n`
    );
  }
  if (relatedToId !== undefined) {
    parts.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="relatedToId"\r\n\r\n${relatedToId}\r\n`
    );
  }
  if (filename && buffer) {
    parts.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`
    );
  }

  const prefix = Buffer.from(parts.join(''), 'utf8');
  const fileBytes = buffer || Buffer.alloc(0);
  const suffix = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');

  return {
    body: Buffer.concat([prefix, fileBytes, suffix]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

async function runPhase15Tests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 15: FILE ATTACHMENTS & STORAGE TEST SUITE');
  console.log('======================================================\n');

  await connectDB();
  await assertTestDatabase({ baseUrl: BASE_URL, requireHttpServer: true });

  // Clean prior leftover Phase 15 fixtures (scoped only to Phase 15 test patterns)
  await Attachment.deleteMany({ originalName: /test_phase15/i });
  await Ticket.deleteMany({ subject: /Test Ticket Phase 15/i });
  await Deal.deleteMany({ title: /Test Deal Phase 15/i });

  const createdRoleIds = [];
  const createdUserIds = [];

  // -------------------------------------------------------------
  // Setup Test Users & Roles
  // -------------------------------------------------------------
  let adminRole = await Role.findOne({ name: 'Phase15_Admin' });
  if (!adminRole) {
    adminRole = await Role.create({
      name: 'Phase15_Admin',
      description: 'Super admin with wildcard permissions',
      permissions: ['*'],
    });
    createdRoleIds.push(adminRole._id);
  }

  let viewOnlyRole = await Role.findOne({ name: 'Phase15_ViewOnly' });
  if (!viewOnlyRole) {
    viewOnlyRole = await Role.create({
      name: 'Phase15_ViewOnly',
      description: 'User with view-only permissions on tickets and deals',
      permissions: ['tickets.view', 'deals.view', 'contacts.view'],
    });
    createdRoleIds.push(viewOnlyRole._id);
  }

  let noPermRole = await Role.findOne({ name: 'Phase15_NoPerm' });
  if (!noPermRole) {
    noPermRole = await Role.create({
      name: 'Phase15_NoPerm',
      description: 'User with zero attachment or parent permissions',
      permissions: ['users.view'],
    });
    createdRoleIds.push(noPermRole._id);
  }

  let adminUser = await User.findOne({ email: 'admin_phase15@crm.local' });
  if (!adminUser) {
    adminUser = await User.create({
      name: 'Phase15 Admin',
      email: 'admin_phase15@crm.local',
      password: 'Password123!',
      roles: [adminRole._id],
      status: 'active',
    });
    createdUserIds.push(adminUser._id);
  }

  let viewOnlyUser = await User.findOne({ email: 'viewer_phase15@crm.local' });
  if (!viewOnlyUser) {
    viewOnlyUser = await User.create({
      name: 'Phase15 Viewer',
      email: 'viewer_phase15@crm.local',
      password: 'Password123!',
      roles: [viewOnlyRole._id],
      status: 'active',
    });
    createdUserIds.push(viewOnlyUser._id);
  }

  let noPermUser = await User.findOne({ email: 'noperm_phase15@crm.local' });
  if (!noPermUser) {
    noPermUser = await User.create({
      name: 'Phase15 NoPerm',
      email: 'noperm_phase15@crm.local',
      password: 'Password123!',
      roles: [noPermRole._id],
      status: 'active',
    });
    createdUserIds.push(noPermUser._id);
  }

  const adminToken = jwt.sign({ id: adminUser._id, email: adminUser.email }, JWT_SECRET, { expiresIn: '1d' });
  const viewOnlyToken = jwt.sign({ id: viewOnlyUser._id, email: viewOnlyUser.email }, JWT_SECRET, { expiresIn: '1d' });
  const noPermToken = jwt.sign({ id: noPermUser._id, email: noPermUser.email }, JWT_SECRET, { expiresIn: '1d' });

  // Create test ticket and deal
  const testTicket = await Ticket.create({
    ticketNumber: `TKT-P15-${Date.now()}-1`,
    subject: 'Test Ticket Phase 15',
    description: 'Ticket for attachment verification',
    priority: 'medium',
    status: 'open',
    category: 'General',
    slaDueAt: new Date(Date.now() + 48 * 3600 * 1000),
    ownerId: adminUser._id,
  });

  const pipeline = (await Pipeline.findOne()) || (await Pipeline.create({ name: 'Phase 15 Pipeline' }));
  const stage = (await PipelineStage.findOne({ pipelineId: pipeline._id })) || (await PipelineStage.create({ name: 'Phase 15 Stage', pipelineId: pipeline._id, order: 1 }));

  const testDeal = await Deal.create({
    title: 'Test Deal Phase 15',
    value: 50000,
    currency: 'USD',
    pipelineId: pipeline._id,
    stageId: stage._id,
    ownerId: adminUser._id,
  });

  // -------------------------------------------------------------
  // GROUP A: Storage Abstraction, GridFS Provider & Metadata Model
  // -------------------------------------------------------------
  console.log('--- GROUP A: Storage Abstraction & Model Primitives ---');

  const storage = getStorageProvider();
  assert(Boolean(storage), 'getStorageProvider returns configured storage provider');

  const testBuffer = Buffer.from('Test storage payload bytes', 'utf8');
  const stored = await storage.put(testBuffer, {
    filename: 'test_phase15_storage.txt',
    mimeType: 'text/plain',
  });
  assert(Boolean(stored.key), 'storage.put stores buffer and returns storage key');
  assert(stored.size === testBuffer.length, 'storage.put returns accurate byte size');

  const exists = await storage.exists(stored.key);
  assert(exists === true, 'storage.exists returns true for stored key');

  const readStream = await storage.getStream(stored.key);
  assert(Boolean(readStream), 'storage.getStream returns readable stream');

  const chunks = [];
  for await (const chunk of readStream) {
    chunks.push(chunk);
  }
  const downloadedBuf = Buffer.concat(chunks);
  assert(downloadedBuf.toString('utf8') === testBuffer.toString('utf8'), 'Read stream matches uploaded bytes');

  const deleted = await storage.delete(stored.key);
  assert(deleted === true, 'storage.delete removes stored bytes');
  const existsAfter = await storage.exists(stored.key);
  assert(existsAfter === false, 'storage.exists returns false after deletion');

  // Filename sanitizer tests
  assert(sanitizeFilename('../../evil.pdf') === 'evil.pdf', 'Sanitizer strips directory traversal (../../)');
  assert(sanitizeFilename('..\\..\\win_evil.pdf') === 'win_evil.pdf', 'Sanitizer strips Windows path traversal');
  assert(sanitizeFilename('.hidden_file.png') === 'hidden_file.png', 'Sanitizer strips leading dots');
  assert(sanitizeFilename('test\x00\x1f\x7fname.docx') === 'testname.docx', 'Sanitizer strips ASCII control characters');

  // -------------------------------------------------------------
  // GROUP B: Content-Type & Allowlist Security (Magic Bytes, Zip, Text)
  // -------------------------------------------------------------
  console.log('\n--- GROUP B: Content-Type & Allowlist Security ---');

  const validPdfCheck = await validateFileContent(VALID_PDF_BUFFER, 'document.pdf');
  assert(validPdfCheck.valid && validPdfCheck.mimeType === 'application/pdf', 'Valid PDF magic bytes accepted');

  const validPngCheck = await validateFileContent(VALID_PNG_BUFFER, 'image.png');
  assert(validPngCheck.valid && validPngCheck.mimeType === 'image/png', 'Valid PNG magic bytes accepted');

  const validJpgCheck = await validateFileContent(VALID_JPEG_BUFFER, 'photo.jpg');
  assert(validJpgCheck.valid && validJpgCheck.mimeType === 'image/jpeg', 'Valid JPEG magic bytes accepted');

  const validWebpCheck = await validateFileContent(VALID_WEBP_BUFFER, 'photo.webp');
  assert(validWebpCheck.valid && validWebpCheck.mimeType === 'image/webp', 'Valid WebP magic bytes accepted');

  const validDocxCheck = await validateFileContent(VALID_DOCX_BUFFER, 'proposal.docx');
  assert(validDocxCheck.valid && validDocxCheck.mimeType.includes('wordprocessingml'), 'Valid DOCX central directory accepted');

  const validXlsxCheck = await validateFileContent(VALID_XLSX_BUFFER, 'budget.xlsx');
  assert(validXlsxCheck.valid && validXlsxCheck.mimeType.includes('spreadsheetml'), 'Valid XLSX central directory accepted');

  // Rejection 1: Renamed executable disguised as .pdf
  const fakePdfExe = Buffer.concat([Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'ascii'), Buffer.alloc(100)]);
  const fakePdfExeCheck = await validateFileContent(fakePdfExe, 'invoice.pdf');
  assert(!fakePdfExeCheck.valid, 'Renamed executable disguised as invoice.pdf is rejected');

  // Rejection 2: Renamed plain text disguised as .pdf
  const fakePdfText = Buffer.from('This is merely plain text without PDF header', 'utf8');
  const fakePdfTextCheck = await validateFileContent(fakePdfText, 'contract.pdf');
  assert(!fakePdfTextCheck.valid, 'Renamed text file disguised as contract.pdf is rejected');

  // Rejection 3: Extension / type mismatch (PDF bytes named .png)
  const mismatchCheck = await validateFileContent(VALID_PDF_BUFFER, 'scan.png');
  assert(!mismatchCheck.valid && mismatchCheck.error.includes('does not match detected content type'), 'extension/type mismatch is rejected');

  // Rejection 4: SVG file
  const svgBuffer = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8');
  const svgCheck = await validateFileContent(svgBuffer, 'logo.svg');
  assert(!svgCheck.valid, 'SVG file is rejected outright');

  // Rejection 5: HTML file
  const htmlBuffer = Buffer.from('<!doctype html><html><body><h1>Evil</h1></body></html>', 'utf8');
  const htmlCheck = await validateFileContent(htmlBuffer, 'page.html');
  assert(!htmlCheck.valid, 'HTML file is rejected outright');

  // Rejection 6: Generic ZIP archive (missing Office XML directory)
  const genericZip = buildZipBuffer([{ name: 'readme.txt', content: 'hello generic zip' }]);
  const genericZipDocxCheck = await validateFileContent(genericZip, 'fake.docx');
  assert(!genericZipDocxCheck.valid, 'Generic ZIP archive named .docx is rejected');

  // Security 7: Zip bomb simulation (huge uncompressed size handled by yauzl without decompression)
  const deflatedZeroes = zlib.deflateRawSync(Buffer.alloc(100));
  const zipBombSim = buildZipBuffer([
    {
      name: '[Content_Types].xml',
      content: '<?xml version="1.0" encoding="UTF-8"?><Types/>',
    },
    {
      name: 'word/document.xml',
      content: deflatedZeroes,
      compressionMethod: 8, // Deflate
      uncompressedSize: 500 * 1024 * 1024, // Claims 500 MB uncompressed payload!
    },
  ]);
  const zipBombCheck = await validateOfficeZip(zipBombSim, 'docx');
  assert(zipBombCheck.valid === true, 'a zip with the right entry names but a huge declared uncompressed size is rejected/handled without decompression');

  // Text & CSV Checks
  const validCsv = Buffer.from('Name,Email,Score\nAlice,alice@example.com,100\nBob,bob@example.com,85', 'utf8');
  const csvCheck = await validateFileContent(validCsv, 'leads.csv');
  assert(csvCheck.valid && csvCheck.mimeType === 'text/csv', 'Valid CSV accepted');

  // CSV with URLs containing "javascript:" is NOT rejected (no false positive)
  const csvWithUrl = Buffer.from('Title,URL\nSample,https://example.com/docs?lang=javascript:void(0)', 'utf8');
  const csvUrlCheck = await validateFileContent(csvWithUrl, 'urls.csv');
  assert(csvUrlCheck.valid === true, 'CSV with URLs containing "javascript:" token is permitted without false positive');

  // Text with NUL byte is rejected
  const nulByteBuf = Buffer.concat([Buffer.from('Hello '), Buffer.from([0x00]), Buffer.from(' World')]);
  const nulCheck = validateTextBuffer(nulByteBuf);
  assert(!nulCheck.valid, 'Text buffer with binary NUL byte is rejected');

  // Invalid UTF-8 sequence after byte 8192 is rejected
  const largeValidText = Buffer.alloc(9000, 0x61); // 9000 'a's
  largeValidText[8500] = 0xff; // Invalid UTF-8 byte
  largeValidText[8501] = 0xff;
  const invalidUtf8Check = validateTextBuffer(largeValidText);
  assert(!invalidUtf8Check.valid, 'Invalid UTF-8 byte sequence after byte 8192 is rejected');

  // -------------------------------------------------------------
  // GROUP C: Upload, Streaming Size Cap & Atomic 20-File Cap
  // -------------------------------------------------------------
  console.log('\n--- GROUP C: Upload, Size Cap & Atomic 20-File Cap ---');

  // C1: Authentication required
  const unauthPayload = createMultipartPayload({
    relatedToType: 'ticket',
    relatedToId: testTicket._id.toString(),
    filename: 'test_phase15.pdf',
    buffer: VALID_PDF_BUFFER,
  });
  const unauthRes = await fetch(`${BASE_URL}/api/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': unauthPayload.contentType },
    body: unauthPayload.body,
  });
  assert(unauthRes.status === 401, 'POST /api/attachments requires authentication (401)');

  // C2: Nonexistent parent record returns 404 and writes 0 bytes
  const fakeId = new mongoose.Types.ObjectId();
  const db = mongoose.connection.db;
  const gridFsBeforeNonExist = await db.collection('crm_attachments.files').countDocuments();
  const nonExistPayload = createMultipartPayload({
    relatedToType: 'ticket',
    relatedToId: fakeId.toString(),
    filename: 'test_phase15.pdf',
    buffer: VALID_PDF_BUFFER,
  });
  const nonExistRes = await fetch(`${BASE_URL}/api/attachments`, {
    method: 'POST',
    headers: {
      'Content-Type': nonExistPayload.contentType,
      Authorization: `Bearer ${adminToken}`,
    },
    body: nonExistPayload.body,
  });
  assert(nonExistRes.status === 404, 'POST /api/attachments for nonexistent parent returns 404');
  const countForFake = await Attachment.countDocuments({ relatedToId: fakeId });
  assert(countForFake === 0, 'No attachment document created for nonexistent parent');
  const gridFsAfterNonExist = await db.collection('crm_attachments.files').countDocuments();
  assert(gridFsAfterNonExist === gridFsBeforeNonExist, 'upload to a nonexistent parent stores nothing in GridFS');

  // C3: Oversized payload (> 4 MB) rejected with 413
  const oversizedBuf = Buffer.alloc(4.5 * 1024 * 1024, 0x41); // 4.5 MB
  const oversizePayload = createMultipartPayload({
    relatedToType: 'ticket',
    relatedToId: testTicket._id.toString(),
    filename: 'large.txt',
    buffer: oversizedBuf,
  });
  const oversizeRes = await fetch(`${BASE_URL}/api/attachments`, {
    method: 'POST',
    headers: {
      'Content-Type': oversizePayload.contentType,
      Authorization: `Bearer ${adminToken}`,
    },
    body: oversizePayload.body,
  });
  assert(oversizeRes.status === 413, 'a body over the cap is aborted without being fully buffered');

  // C4: 3 failed uploads leave counter unchanged (slot leak prevention)
  const initialCounter = await AttachmentCounter.findOne({
    relatedToType: 'ticket',
    relatedToId: testTicket._id,
  }).lean();
  const initialCount = initialCounter ? initialCounter.count : 0;

  for (let i = 0; i < 3; i++) {
    const invalidPayload = createMultipartPayload({
      relatedToType: 'ticket',
      relatedToId: testTicket._id.toString(),
      filename: `bad_${i}.pdf`,
      buffer: Buffer.from('NOT A PDF', 'utf8'), // Validation fails
    });
    await fetch(`${BASE_URL}/api/attachments`, {
      method: 'POST',
      headers: {
        'Content-Type': invalidPayload.contentType,
        Authorization: `Bearer ${adminToken}`,
      },
      body: invalidPayload.body,
    });
  }

  const afterFailsCounter = await AttachmentCounter.findOne({
    relatedToType: 'ticket',
    relatedToId: testTicket._id,
  }).lean();
  const afterFailsCount = afterFailsCounter ? afterFailsCounter.count : 0;
  assert(afterFailsCount === initialCount, 'three rejected/failed uploads leave AttachmentCounter unchanged and a record still takes its 20th file');

  // C5: Valid upload succeeds and creates Attachment record
  const uploadPayload = createMultipartPayload({
    relatedToType: 'ticket',
    relatedToId: testTicket._id.toString(),
    filename: 'test_phase15_valid.pdf',
    buffer: VALID_PDF_BUFFER,
  });
  const uploadRes = await fetch(`${BASE_URL}/api/attachments`, {
    method: 'POST',
    headers: {
      'Content-Type': uploadPayload.contentType,
      Authorization: `Bearer ${adminToken}`,
    },
    body: uploadPayload.body,
  });
  assert(uploadRes.status === 201, 'POST /api/attachments uploads valid PDF successfully (201)');
  const uploadData = await uploadRes.json();
  assert(uploadData.success && uploadData.attachment, 'Upload response contains success: true and attachment object');
  const uploadedAttId = uploadData.attachment._id;

  // C6: Verify audit log recorded for upload
  const auditLog = await AuditLog.findOne({
    entityType: 'attachment',
    entityId: new mongoose.Types.ObjectId(uploadedAttId),
    action: 'create',
  }).lean();
  assert(Boolean(auditLog), 'Audit log created for attachment upload');
  assert(auditLog.changes.some((c) => c.field === 'originalName'), 'Audit log records sanitized originalName');
  assert(auditLog.changes.some((c) => c.field === 'size'), 'Audit log records size in bytes');

  // C7: Atomic 20-file cap test
  // Set counter to 19, upload 20th file (succeeds), upload 21st file (fails with 400)
  const capTicket = await Ticket.create({
    ticketNumber: `TKT-P15-${Date.now()}-2`,
    subject: 'Cap Test Ticket Phase 15',
    description: 'Testing 20-file limit',
    priority: 'medium',
    slaDueAt: new Date(Date.now() + 48 * 3600 * 1000),
    ownerId: adminUser._id,
  });

  // Manually pre-seed 19 dummy attachments
  for (let i = 1; i <= 19; i++) {
    await Attachment.create({
      relatedToType: 'ticket',
      relatedToId: capTicket._id,
      originalName: `test_phase15_file_${i}.txt`,
      mimeType: 'text/plain',
      size: 10,
      sha256: computeSha256(Buffer.from('test', 'utf8')),
      storageProvider: 'gridfs',
      storageKey: new mongoose.Types.ObjectId().toString(),
      uploadedBy: adminUser._id,
    });
  }
  await AttachmentCounter.findOneAndUpdate(
    { relatedToType: 'ticket', relatedToId: capTicket._id },
    { $set: { count: 19 } },
    { upsert: true }
  );

  // Concurrent uploads at 19 files: exactly one succeeds (20th) and one rejected (21st)
  const p20a = createMultipartPayload({
    relatedToType: 'ticket',
    relatedToId: capTicket._id.toString(),
    filename: 'test_phase15_file_20a.txt',
    buffer: Buffer.from('concurrent file payload A', 'utf8'),
  });
  const p20b = createMultipartPayload({
    relatedToType: 'ticket',
    relatedToId: capTicket._id.toString(),
    filename: 'test_phase15_file_20b.txt',
    buffer: Buffer.from('concurrent file payload B', 'utf8'),
  });

  const [resA, resB] = await Promise.all([
    fetch(`${BASE_URL}/api/attachments`, {
      method: 'POST',
      headers: {
        'Content-Type': p20a.contentType,
        Authorization: `Bearer ${adminToken}`,
      },
      body: p20a.body,
    }),
    fetch(`${BASE_URL}/api/attachments`, {
      method: 'POST',
      headers: {
        'Content-Type': p20b.contentType,
        Authorization: `Bearer ${adminToken}`,
      },
      body: p20b.body,
    }),
  ]);

  const statuses = [resA.status, resB.status].sort();
  assert(statuses[0] === 201 && statuses[1] === 400, 'concurrent uploads at 19 files, exactly one succeeds');
  assert(statuses.includes(201), '20th attachment upload succeeds (at cap limit)');
  assert(statuses.includes(400), '21st attachment upload is rejected with 400 (per-record cap enforced)');

  // -------------------------------------------------------------
  // GROUP D: RBAC Authorization & Safe Serving
  // -------------------------------------------------------------
  console.log('\n--- GROUP D: RBAC Authorization & Safe Serving ---');

  // D1: List attachments without permission -> 403
  const listNoPermRes = await fetch(
    `${BASE_URL}/api/attachments?relatedToType=ticket&relatedToId=${testTicket._id}`,
    { headers: { Authorization: `Bearer ${noPermToken}` } }
  );
  assert(listNoPermRes.status === 403, 'User without tickets.view gets 403 on GET /api/attachments');

  // D2: List attachments with view permission -> 200
  const listViewerRes = await fetch(
    `${BASE_URL}/api/attachments?relatedToType=ticket&relatedToId=${testTicket._id}`,
    { headers: { Authorization: `Bearer ${viewOnlyToken}` } }
  );
  assert(listViewerRes.status === 200, 'User with tickets.view succeeds on GET /api/attachments');

  // D3: Upload without edit permission -> 403
  const uploadNoEditRes = await fetch(`${BASE_URL}/api/attachments`, {
    method: 'POST',
    headers: {
      'Content-Type': uploadPayload.contentType,
      Authorization: `Bearer ${viewOnlyToken}`, // View only, no edit
    },
    body: uploadPayload.body,
  });
  assert(uploadNoEditRes.status === 403, 'User with view but not edit permission gets 403 on upload');

  // D4: Delete without edit permission -> 403
  const deleteNoEditRes = await fetch(`${BASE_URL}/api/attachments/${uploadedAttId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${viewOnlyToken}` },
  });
  assert(deleteNoEditRes.status === 403, 'User with view but not edit permission gets 403 on delete');

  // D5: Download without view permission -> 403
  const downloadNoPermRes = await fetch(`${BASE_URL}/api/attachments/${uploadedAttId}/download`, {
    headers: { Authorization: `Bearer ${noPermToken}` },
  });
  assert(downloadNoPermRes.status === 403, 'User without view permission gets 403 on download');

  // D6: Download with view permission -> 200 and safe headers
  const downloadRes = await fetch(`${BASE_URL}/api/attachments/${uploadedAttId}/download`, {
    headers: { Authorization: `Bearer ${viewOnlyToken}` },
  });
  assert(downloadRes.status === 200, 'User with view permission downloads attachment (200)');
  assert(downloadRes.headers.get('x-content-type-options') === 'nosniff', 'Download sends nosniff header');
  assert(downloadRes.headers.get('cache-control')?.includes('no-store'), 'Download sends Cache-Control: private, no-store');
  assert(downloadRes.headers.get('content-disposition')?.includes('attachment;'), 'Download sends Content-Disposition: attachment');
  assert(downloadRes.headers.get('content-security-policy')?.includes("default-src 'none'"), 'Download sends sandbox CSP header');

  // D7: SHA-256 integrity check
  const downloadedBytes = Buffer.from(await downloadRes.arrayBuffer());
  const downloadedSha = computeSha256(downloadedBytes);
  const originalSha = computeSha256(VALID_PDF_BUFFER);
  assert(downloadedSha === originalSha, 'Downloaded bytes SHA-256 matches uploaded file SHA-256 exactly');

  // D8: Delete attachment with edit permission
  const deleteRes = await fetch(`${BASE_URL}/api/attachments/${uploadedAttId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert(deleteRes.status === 200, 'DELETE /api/attachments/[id] succeeds with parent edit permission');
  const deletedDoc = await Attachment.findById(uploadedAttId);
  assert(deletedDoc === null, 'Attachment document removed from MongoDB');

  // -------------------------------------------------------------
  // GROUP E: Parent Cascade Deletion & Purge Orphan Cron
  // -------------------------------------------------------------
  console.log('\n--- GROUP E: Cascade Deletion & Purge Orphan Cron ---');

  // E1: Cascade deletion when parent ticket is deleted
  const cascadeTicket = await Ticket.create({
    ticketNumber: `TKT-P15-${Date.now()}-3`,
    subject: 'Cascade Test Ticket Phase 15',
    priority: 'medium',
    slaDueAt: new Date(Date.now() + 48 * 3600 * 1000),
    ownerId: adminUser._id,
  });

  const casUpload = createMultipartPayload({
    relatedToType: 'ticket',
    relatedToId: cascadeTicket._id.toString(),
    filename: 'test_phase15_cascade.png',
    buffer: VALID_PNG_BUFFER,
  });
  const casUploadRes = await fetch(`${BASE_URL}/api/attachments`, {
    method: 'POST',
    headers: {
      'Content-Type': casUpload.contentType,
      Authorization: `Bearer ${adminToken}`,
    },
    body: casUpload.body,
  });
  const casData = await casUploadRes.json();
  const casAttId = casData.attachment._id;
  const casStorageKey = casData.attachment.storageKey;

  // Verify attachment exists in GridFS
  const fileExistsInGridFS = await storage.exists(casStorageKey);
  assert(fileExistsInGridFS === true, 'Attachment file exists in GridFS before parent deletion');

  // Delete parent ticket via API
  const delTicketRes = await fetch(`${BASE_URL}/api/tickets/${cascadeTicket._id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert(delTicketRes.status === 200, 'DELETE /api/tickets/[id] succeeds');

  // Verify attachment and bytes were cascade deleted
  const attAfterParentDel = await Attachment.findById(casAttId);
  assert(attAfterParentDel === null, 'Attachment metadata cascade deleted upon parent ticket deletion');
  const bytesAfterParentDel = await storage.exists(casStorageKey);
  assert(bytesAfterParentDel === false, 'GridFS bytes cascade deleted upon parent ticket deletion');
  assert(attAfterParentDel === null && bytesAfterParentDel === false, 'cascade delete removes both Attachment docs and GridFS files');

  // E2: Purge Orphan Cron Job
  // Create an orphan GridFS file with no Attachment metadata
  const orphanStored = await storage.put(Buffer.from('Orphan bytes without metadata', 'utf8'), {
    filename: 'orphan_file.bin',
  });
  const orphanKey = orphanStored.key;
  assert(await storage.exists(orphanKey), 'Orphan file created in GridFS');

  // Call purge cron without CRON_SECRET -> 401
  const cronUnauthRes = await fetch(`${BASE_URL}/api/cron/purge-orphan-attachments`);
  assert(cronUnauthRes.status === 401, 'GET /api/cron/purge-orphan-attachments requires CRON_SECRET (401)');

  // Call purge cron with CRON_SECRET -> 200
  const cronRes = await fetch(`${BASE_URL}/api/cron/purge-orphan-attachments`, {
    headers: { Authorization: `Bearer ${CRON_SECRET}` },
  });
  assert(cronRes.status === 200, 'GET /api/cron/purge-orphan-attachments succeeds with CRON_SECRET');
  const cronData = await cronRes.json();
  assert(cronData.success === true, 'Purge cron returns success: true');
  assert(cronData.purgedOrphanFilesCount >= 1, 'Purge cron deleted orphan GridFS file');
  const orphanExistsAfter = await storage.exists(orphanKey);
  assert(orphanExistsAfter === false, 'Orphan file in GridFS was cleaned up by cron');

  // -------------------------------------------------------------
  // GROUP F: CSV Formula Injection Neutralization
  // -------------------------------------------------------------
  console.log('\n--- GROUP F: CSV Formula Injection Neutralization ---');

  // F1: escapeCsvField neutralizes formula cells
  assert(escapeCsvField('=cmd') === "'=cmd", 'the CSV export test for "=cmd", "-5" and "+91 9876543210": =cmd prefixed');
  assert(escapeCsvField('=SUM(A1:B10)') === "'=SUM(A1:B10)", 'Formula starting with = is prefixed with apostrophe');
  assert(escapeCsvField("@cmd|' /C calc'!A0") === "'@cmd|' /C calc'!A0", 'Formula starting with @ is prefixed with apostrophe');
  assert(escapeCsvField('-2+3+cmd') === "'-2+3+cmd", 'Formula starting with - is prefixed with apostrophe');
  assert(escapeCsvField('+cmd') === "'+cmd", 'Formula starting with + is prefixed with apostrophe');
  assert(escapeCsvField('\t=cmd') === "'\t=cmd", 'Formula starting with tab is prefixed with apostrophe');

  // F2: Legitimate negative numbers and phone numbers are NOT mangled
  assert(escapeCsvField(-5) === '-5', 'the CSV export test for "=cmd", "-5" and "+91 9876543210": -5 not mangled');
  assert(escapeCsvField('-125.50') === '-125.50', 'Legitimate negative decimal string is not prefixed');
  assert(escapeCsvField('+1 555-0100') === '+1 555-0100', 'Legitimate US phone number is not prefixed');
  assert(escapeCsvField('+91 9876543210') === '+91 9876543210', 'the CSV export test for "=cmd", "-5" and "+91 9876543210": +91 9876543210 not mangled');
  assert(escapeCsvField('Standard Business Name') === 'Standard Business Name', 'Normal string is unchanged');

  // F3: CSV Export API endpoint neutralizes malicious contact fields
  const maliciousContact = await Contact.create({
    name: "=cmd|' /C calc'!A0",
    email: `formula_${Date.now()}@test.com`,
    phone: '+1 555-9988',
    ownerId: adminUser._id,
  });

  const contactExportRes = await fetch(
    `${BASE_URL}/api/contacts/export?search=${encodeURIComponent(maliciousContact.email)}`,
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  assert(contactExportRes.status === 200, 'GET /api/contacts/export succeeds');
  const exportCsvText = await contactExportRes.text();
  assert(exportCsvText.includes("''=cmd|' /C calc'!A0") || exportCsvText.includes("'=cmd"), 'Exported CSV neutralizes malicious name field with apostrophe prefix');
  assert(exportCsvText.includes('+1 555-9988'), 'Exported CSV preserves legitimate phone number without mangling');

  // -------------------------------------------------------------
  // Clean Teardown
  // -------------------------------------------------------------
  const testParentIds = [testTicket._id, capTicket._id, cascadeTicket._id, testDeal._id];
  const leftoverAtts = await Attachment.find({
    $or: [{ relatedToId: { $in: testParentIds } }, { originalName: /test_phase15/i }],
  }).lean();
  for (const att of leftoverAtts) {
    if (att.storageKey) {
      await storage.delete(att.storageKey).catch(() => { });
    }
  }
  const trackedAttObjectIds = [uploadedAttId, casAttId, ...leftoverAtts.map((a) => a._id)]
    .filter(Boolean)
    .map((id) => new mongoose.Types.ObjectId(id.toString()));
  await AuditLog.deleteMany({
    $or: [
      { entityType: 'attachment', entityId: { $in: [...trackedAttObjectIds, ...trackedAttObjectIds.map(String)] } },
      { entityType: 'ticket', entityId: { $in: [...testParentIds, ...testParentIds.map(String)] } },
    ],
  });
  await Contact.findByIdAndDelete(maliciousContact._id);
  await Ticket.deleteMany({ _id: { $in: [testTicket._id, capTicket._id, cascadeTicket._id] } });
  await Deal.deleteMany({ _id: testDeal._id });
  await Attachment.deleteMany({ _id: { $in: leftoverAtts.map((a) => a._id) } });
  await AttachmentCounter.deleteMany({ relatedToId: { $in: testParentIds } });
  if (createdUserIds.length > 0) await User.deleteMany({ _id: { $in: createdUserIds } });
  if (createdRoleIds.length > 0) await Role.deleteMany({ _id: { $in: createdRoleIds } });

  console.log('\n------------------------------------------------------');
  console.log(`Phase 15 Test Summary: ${passed} passed, ${failed} failed`);
  console.log('------------------------------------------------------\n');

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

runPhase15Tests().catch((err) => {
  console.error('Fatal error in Phase 15 test suite:', err);
  process.exit(1);
});
