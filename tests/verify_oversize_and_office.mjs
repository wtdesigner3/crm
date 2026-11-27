import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import zlib from 'zlib';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Ticket from '../src/models/Ticket.js';
import Attachment from '../src/models/Attachment.js';
import AttachmentCounter from '../src/models/AttachmentCounter.js';
import { getStorageProvider } from '../src/lib/storage/index.js';

function buildZipBuffer(entries = []) {
  const fileRecords = [];
  const centralDirRecords = [];
  let offset = 0;

  for (const entry of entries) {
    const filenameBuf = Buffer.from(entry.name, 'utf8');
    let dataBuf = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content || '', 'utf8');
    const compMethod = entry.compressionMethod ?? 0;
    const uncompressedSize = entry.uncompressedSize ?? dataBuf.length;

    if (compMethod === 8 && !entry.isPrecompressed) {
      dataBuf = zlib.deflateRawSync(dataBuf);
    }
    const compressedSize = dataBuf.length;

    // Local file header (30 bytes + name length)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(compMethod, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(0, 14); // crc32
    localHeader.writeUInt32LE(compressedSize, 18);
    localHeader.writeUInt32LE(uncompressedSize, 22);
    localHeader.writeUInt16LE(filenameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    fileRecords.push(localHeader, filenameBuf, dataBuf);

    // Central directory header (46 bytes + name length)
    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(20, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(0, 8);
    cdHeader.writeUInt16LE(compMethod, 10);
    cdHeader.writeUInt16LE(0, 12);
    cdHeader.writeUInt16LE(0, 14);
    cdHeader.writeUInt32LE(0, 16);
    cdHeader.writeUInt32LE(compressedSize, 20);
    cdHeader.writeUInt32LE(uncompressedSize, 24);
    cdHeader.writeUInt16LE(filenameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30);
    cdHeader.writeUInt16LE(0, 32);
    cdHeader.writeUInt16LE(0, 34);
    cdHeader.writeUInt16LE(0, 36);
    cdHeader.writeUInt32LE(0, 38);
    cdHeader.writeUInt32LE(offset, 42);

    centralDirRecords.push(cdHeader, filenameBuf);
    offset += 30 + filenameBuf.length + dataBuf.length;
  }

  const cdStart = offset;
  const cdBuf = Buffer.concat(centralDirRecords);
  const cdSize = cdBuf.length;

  // End of Central Directory (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(cdStart, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...fileRecords, cdBuf, eocd]);
}

async function runVerification() {
  console.log('\n======================================================');
  console.log('ITEM 2: SERVER-SIDE OVERSIZE CHECK (BYPASS CLIENT CHECK)');
  console.log('ITEM 3: REAL DOCX/XLSX ACCEPTED & PLAIN ZIP REJECTED');
  console.log('======================================================\n');

  await assertTestDatabase({ baseUrl: TEST_BASE_URL, requireHttpServer: true });
  const storage = getStorageProvider();
  const db = mongoose.connection.db;

  const adminUser = await User.findOne({ email: 'admin@crm.com' });
  const loginRes = await fetch(`${TEST_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@crm.com', password: 'Admin@123456' }),
  });
  const { token } = await loginRes.json();

  const testTicket = await Ticket.create({
    ticketNumber: `TKT-SRV-${Date.now()}`,
    subject: `Server-Side Test Ticket ${Date.now()}`,
    priority: 'medium',
    category: 'Verification',
    slaDueAt: new Date(Date.now() + 48 * 3600 * 1000),
    ownerId: adminUser._id,
  });

  // -------------------------------------------------------------------
  // ITEM 2: SERVER-SIDE OVERSIZE CHECK WITH 4.1 MB FILE
  // -------------------------------------------------------------------
  console.log('--- TEST 2: SERVER-SIDE OVERSIZE CHECK (4.1 MB) ---');

  const gridFsBeforeOversize = await db.collection('crm_attachments.files').countDocuments();
  const counterBeforeOversize = await AttachmentCounter.findOne({
    relatedToType: 'ticket',
    relatedToId: testTicket._id,
  }).lean();
  const counterCountBefore = counterBeforeOversize ? counterBeforeOversize.count : 0;

  console.log('State before 4.1 MB upload:');
  console.log('  GridFS files total count:    ', gridFsBeforeOversize);
  console.log('  Ticket AttachmentCounter:    ', counterCountBefore);

  // Generate 4.1 MB in memory (4,299,161 bytes)
  const oversizeBuffer = Buffer.alloc(Math.floor(4.1 * 1024 * 1024), 0x41);
  console.log(`Sending direct HTTP POST with ${oversizeBuffer.length} bytes (4.10 MB) bypassing browser UI...`);

  const formData = new FormData();
  formData.append('relatedToType', 'ticket');
  formData.append('relatedToId', testTicket._id.toString());
  formData.append('file', new Blob([oversizeBuffer], { type: 'text/plain' }), 'bypassed_oversize.txt');

  const oversizeRes = await fetch(`${TEST_BASE_URL}/api/attachments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  const oversizeStatus = oversizeRes.status;
  const oversizeJson = await oversizeRes.json();

  console.log('\nServer Response:');
  console.log('  HTTP Status:                 ', oversizeStatus, '(Expected: 413 Payload Too Large)');
  console.log('  Response Payload:            ', JSON.stringify(oversizeJson));

  const attDocCountAfter = await Attachment.countDocuments({
    relatedToId: testTicket._id,
    originalName: 'bypassed_oversize.txt',
  });
  const gridFsAfterOversize = await db.collection('crm_attachments.files').countDocuments();
  const counterAfterOversize = await AttachmentCounter.findOne({
    relatedToType: 'ticket',
    relatedToId: testTicket._id,
  }).lean();
  const counterCountAfter = counterAfterOversize ? counterAfterOversize.count : 0;

  console.log('\nState after 4.1 MB upload:');
  console.log('  Attachment docs created:     ', attDocCountAfter, '(Expected: 0)');
  console.log('  GridFS files created:        ', gridFsAfterOversize - gridFsBeforeOversize, '(Expected: 0)');
  console.log('  AttachmentCounter count:     ', counterCountAfter, '(Expected: 0 - unchanged)');

  if (oversizeStatus === 413 && attDocCountAfter === 0 && gridFsAfterOversize === gridFsBeforeOversize && counterCountAfter === counterCountBefore) {
    console.log('>>> [PASS] Server-side 413 oversize check succeeded with ZERO side-effects in DB/GridFS/Counter!');
  } else {
    console.error('>>> [FAIL] Oversize check did not meet all criteria');
    process.exit(1);
  }

  // -------------------------------------------------------------------
  // ITEM 3: REAL DOCX/XLSX ACCEPTED & PLAIN ZIP REJECTED
  // -------------------------------------------------------------------
  console.log('\n--- TEST 3A: REAL .DOCX UPLOAD & ACCEPTANCE ---');

  // Build a valid DOCX package in-memory
  const validDocxBuffer = buildZipBuffer([
    {
      name: '[Content_Types].xml',
      content: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    },
    {
      name: '_rels/.rels',
      content: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
    },
    {
      name: 'word/document.xml',
      content: '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Phase 15 Real Document Content</w:t></w:r></w:p></w:body></w:document>',
    },
  ]);

  const docxFormData = new FormData();
  docxFormData.append('relatedToType', 'ticket');
  docxFormData.append('relatedToId', testTicket._id.toString());
  docxFormData.append(
    'file',
    new Blob([validDocxBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    'real_contract.docx'
  );

  const docxRes = await fetch(`${TEST_BASE_URL}/api/attachments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: docxFormData,
  });
  const docxJson = await docxRes.json();

  console.log('Upload Real DOCX Response:');
  console.log('  HTTP Status:                 ', docxRes.status, '(Expected: 201 Created)');
  console.log('  Success:                     ', docxJson.success);
  console.log('  Attachment ID:               ', docxJson.attachment?._id);
  console.log('  Original Name:               ', docxJson.attachment?.originalName);
  console.log('  Detected MIME Type:          ', docxJson.attachment?.mimeType);
  console.log('  Storage Key in GridFS:       ', docxJson.attachment?.storageKey);
  const docxGridFsExists = await storage.exists(docxJson.attachment?.storageKey);
  console.log('  GridFS file exists:          ', docxGridFsExists);

  if (docxRes.status === 201 && docxGridFsExists && docxJson.attachment?.mimeType.includes('wordprocessingml')) {
    console.log('>>> [PASS] Real .docx file accepted, validated, and stored successfully!');
  } else {
    console.error('>>> [FAIL] Real .docx upload failed');
    process.exit(1);
  }

  console.log('\n--- TEST 3B: PLAIN .ZIP RENAMED .DOCX REJECTED ---');

  // Build a generic zip file that does NOT have [Content_Types].xml or Office structure
  const plainZipBuffer = buildZipBuffer([
    {
      name: 'readme.txt',
      content: 'This is just a regular zip file disguised with a .docx extension.',
    },
    {
      name: 'data.json',
      content: '{"key": "value"}',
    },
  ]);

  const fakeDocxFormData = new FormData();
  fakeDocxFormData.append('relatedToType', 'ticket');
  fakeDocxFormData.append('relatedToId', testTicket._id.toString());
  fakeDocxFormData.append(
    'file',
    new Blob([plainZipBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    'plain_archive_renamed.docx'
  );

  const fakeDocxRes = await fetch(`${TEST_BASE_URL}/api/attachments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: fakeDocxFormData,
  });
  const fakeDocxJson = await fakeDocxRes.json();

  console.log('Upload Plain ZIP renamed .docx Response:');
  console.log('  HTTP Status:                 ', fakeDocxRes.status, '(Expected: 400 Bad Request)');
  console.log('  Success:                     ', fakeDocxJson.success);
  console.log('  Rejection Message:           ', fakeDocxJson.message);

  const fakeDocxInDb = await Attachment.findOne({
    relatedToId: testTicket._id,
    originalName: 'plain_archive_renamed.docx',
  });
  console.log('  Attachment doc in DB:        ', fakeDocxInDb ? 'EXISTS (BUG)' : 'null (NONE STORED)');

  if (fakeDocxRes.status === 400 && !fakeDocxInDb) {
    console.log('>>> [PASS] Plain .zip renamed .docx correctly rejected with 400 and zero storage!');
  } else {
    console.error('>>> [FAIL] Plain .zip renamed .docx check failed');
    process.exit(1);
  }

  // Cleanup test ticket & docx attachment
  await storage.delete(docxJson.attachment.storageKey);
  await Attachment.deleteMany({ relatedToId: testTicket._id });
  await AttachmentCounter.deleteMany({ relatedToId: testTicket._id });
  await Ticket.findByIdAndDelete(testTicket._id);
  console.log('\nCleaned up verification test records.');
  await mongoose.disconnect();
  process.exit(0);
}

runVerification().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
