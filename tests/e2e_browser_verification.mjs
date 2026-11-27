import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

async function testHttpFlow() {
  console.log('--- Step 6 HTTP & Cryptographic E2E Verification ---');
  
  // 1. Login as admin
  const loginRes = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@crm.com', password: 'Admin@123456' })
  });
  const cookie = loginRes.headers.get('set-cookie');
  console.log('Login status:', loginRes.status, 'Cookie obtained:', Boolean(cookie));

  const ticketId = '6aaa5e1c2a03b457f9f81e54';
  const dealId = '6aa79f663ee20d5c862d23f6';

  // 2. Attempt fake PDF upload (should be rejected with 400)
  const fakePdfBytes = fs.readFileSync('tests/fixtures/fake_doc.pdf');
  const fakeFormData = new FormData();
  fakeFormData.append('relatedToType', 'ticket');
  fakeFormData.append('relatedToId', ticketId);
  fakeFormData.append('file', new Blob([fakePdfBytes], { type: 'application/pdf' }), 'fake_doc.pdf');

  const fakeUploadRes = await fetch('http://localhost:3000/api/attachments', {
    method: 'POST',
    headers: { Cookie: cookie },
    body: fakeFormData
  });
  const fakeUploadJson = await fakeUploadRes.json();
  console.log('Fake PDF upload status:', fakeUploadRes.status, 'Message:', fakeUploadJson.message);

  // 3. Upload real PDF
  const realPdfBytes = fs.readFileSync('tests/fixtures/real_doc.pdf');
  const realPdfSha = crypto.createHash('sha256').update(realPdfBytes).digest('hex');
  const realPdfFormData = new FormData();
  realPdfFormData.append('relatedToType', 'ticket');
  realPdfFormData.append('relatedToId', ticketId);
  realPdfFormData.append('file', new Blob([realPdfBytes], { type: 'application/pdf' }), 'real_doc.pdf');

  const realPdfUploadRes = await fetch('http://localhost:3000/api/attachments', {
    method: 'POST',
    headers: { Cookie: cookie },
    body: realPdfFormData
  });
  const realPdfUploadJson = await realPdfUploadRes.json();
  const pdfAttachmentId = realPdfUploadJson.attachment?._id;
  console.log('Real PDF upload status:', realPdfUploadRes.status, 'Attachment ID:', pdfAttachmentId);

  // 4. Upload real PNG to Deal
  const realPngBytes = fs.readFileSync('tests/fixtures/real_image.png');
  const realPngSha = crypto.createHash('sha256').update(realPngBytes).digest('hex');
  const realPngFormData = new FormData();
  realPngFormData.append('relatedToType', 'deal');
  realPngFormData.append('relatedToId', dealId);
  realPngFormData.append('file', new Blob([realPngBytes], { type: 'image/png' }), 'real_image.png');

  const realPngUploadRes = await fetch('http://localhost:3000/api/attachments', {
    method: 'POST',
    headers: { Cookie: cookie },
    body: realPngFormData
  });
  const realPngUploadJson = await realPngUploadRes.json();
  const pngAttachmentId = realPngUploadJson.attachment?._id;
  console.log('Real PNG upload status:', realPngUploadRes.status, 'Attachment ID:', pngAttachmentId);

  // 5. Download both and verify SHA-256 match and security headers
  const downloadPdfRes = await fetch(`http://localhost:3000/api/attachments/${pdfAttachmentId}/download`, {
    headers: { Cookie: cookie }
  });
  const downloadedPdfBuf = Buffer.from(await downloadPdfRes.arrayBuffer());
  const downloadedPdfSha = crypto.createHash('sha256').update(downloadedPdfBuf).digest('hex');
  console.log('Downloaded PDF status:', downloadPdfRes.status);
  console.log('Original PDF SHA-256:  ', realPdfSha);
  console.log('Downloaded PDF SHA-256:', downloadedPdfSha);
  console.log('PDF SHA-256 Match:     ', realPdfSha === downloadedPdfSha);
  console.log('PDF Headers:');
  console.log('  content-disposition:   ', downloadPdfRes.headers.get('content-disposition'));
  console.log('  x-content-type-options:', downloadPdfRes.headers.get('x-content-type-options'));
  console.log('  content-security-policy:', downloadPdfRes.headers.get('content-security-policy'));
  console.log('  cache-control:         ', downloadPdfRes.headers.get('cache-control'));
  console.log('  pragma:                ', downloadPdfRes.headers.get('pragma'));

  const downloadPngRes = await fetch(`http://localhost:3000/api/attachments/${pngAttachmentId}/download`, {
    headers: { Cookie: cookie }
  });
  const downloadedPngBuf = Buffer.from(await downloadPngRes.arrayBuffer());
  const downloadedPngSha = crypto.createHash('sha256').update(downloadedPngBuf).digest('hex');
  console.log('Downloaded PNG status:', downloadPngRes.status);
  console.log('Original PNG SHA-256:  ', realPngSha);
  console.log('Downloaded PNG SHA-256:', downloadedPngSha);
  console.log('PNG SHA-256 Match:     ', realPngSha === downloadedPngSha);

  // 6. Download without auth (unauthenticated check -> 401)
  const unauthRes = await fetch(`http://localhost:3000/api/attachments/${pdfAttachmentId}/download`);
  console.log('Unauthenticated download status (expected 401):', unauthRes.status);

  // 7. Download with restricted user token (has contacts.view only, lacks tickets.view -> 403)
  const restrictedToken = jwt.sign(
    { id: '6aa7c2155af76864ea7982d5', email: 'restricted_1789379093887@test.com' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const forbiddenRes = await fetch(`http://localhost:3000/api/attachments/${pdfAttachmentId}/download`, {
    headers: { Authorization: `Bearer ${restrictedToken}` }
  });
  console.log('Forbidden user download status (expected 403):', forbiddenRes.status);
  const forbiddenJson = await forbiddenRes.json();
  console.log('Forbidden response message:', forbiddenJson.message);

  // 8. Cleanup the test attachments
  await fetch(`http://localhost:3000/api/attachments/${pdfAttachmentId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie }
  });
  await fetch(`http://localhost:3000/api/attachments/${pngAttachmentId}`, {
    method: 'DELETE',
    headers: { Cookie: cookie }
  });
  console.log('Cleaned up test attachments successfully.');
}

testHttpFlow().catch(console.error);
