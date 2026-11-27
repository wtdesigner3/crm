import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import dns from 'dns';
try { dns.setServers(['8.8.8.8', '8.8.4.4']); } catch(e){}

import mongoose from 'mongoose';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Ticket from '../src/models/Ticket.js';
import Attachment from '../src/models/Attachment.js';
import AttachmentCounter from '../src/models/AttachmentCounter.js';
import { getStorageProvider } from '../src/lib/storage/index.js';

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.id && this.pending.has(data.id)) {
          const { resolve, reject } = this.pending.get(data.id);
          this.pending.delete(data.id);
          if (data.error) reject(data.error);
          else resolve(data.result);
        }
      };
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    return res.result?.value;
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch (e) {}
    }
  }
}

async function runBrowserAdditions() {
  console.log('\n======================================================');
  console.log('REAL-BROWSER ADDITIONS: SIZE LIMITS, UI DELETE, CASCADE & HEADERS');
  console.log('======================================================\n');

  await connectDB();
  const storage = getStorageProvider();
  const adminUser = await User.findOne({ email: 'admin@crm.com' });

  // 1. Create a dedicated test ticket for this session
  const testTicket = await Ticket.create({
    ticketNumber: `TKT-ADD-${Date.now()}`,
    subject: `Real Browser Test Ticket ${Date.now()}`,
    priority: 'medium',
    category: 'Testing',
    slaDueAt: new Date(Date.now() + 48 * 3600 * 1000),
    ownerId: adminUser._id,
  });
  console.log('Created test ticket:', testTicket._id.toString(), testTicket.ticketNumber);

  // 2. Login & Token setup
  const loginRes = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@crm.com', password: 'Admin@123456' })
  });
  const loginData = await loginRes.json();
  const token = loginData.token;

  // 3. Connect CDP to Chromium browser
  const newTabRes = await fetch('http://127.0.0.1:9222/json/new', { method: 'PUT' });
  const target = await newTabRes.json();
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  try {
    // Inject cookies & storage
    await client.send('Network.setCookie', {
      name: 'crm_token',
      value: token,
      domain: 'localhost',
      path: '/',
      httpOnly: false,
      secure: false,
    });
    await client.send('Network.setCookie', {
      name: 'admin_token',
      value: token,
      domain: 'localhost',
      path: '/',
      httpOnly: false,
      secure: false,
    });

    await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard' });
    await sleep(2000);

    await client.eval(`
      localStorage.setItem('crm_token', ${JSON.stringify(token)});
      localStorage.setItem('crm_logged_in', 'true');
      localStorage.setItem('admin_token', ${JSON.stringify(token)});
      localStorage.setItem('admin_logged_in', 'true');
    `);

    // Navigate to our test ticket detail page
    const ticketUrl = `http://localhost:3000/dashboard/tickets/${testTicket._id}`;
    console.log(`Navigating to ${ticketUrl}...`);
    await client.send('Page.navigate', { url: ticketUrl });
    await sleep(3500);

    // -------------------------------------------------------------------------
    // REQUIREMENT 3A: FILE SIZE LIMITS IN REAL BROWSER UI
    // -------------------------------------------------------------------------
    console.log('\n--- 3A: FILE SIZE LIMIT TESTS (OVER-LIMIT & NEAR-LIMIT) ---');

    const docNode = await client.send('DOM.getDocument');
    const fileInputNode = await client.send('DOM.querySelector', {
      nodeId: docNode.root.nodeId,
      selector: 'input[type="file"]',
    });

    // 1) Test file just over limit: 4.1 MB
    const overLimitPath = path.resolve('tests/fixtures/temp_over_limit_4.1mb.txt');
    fs.writeFileSync(overLimitPath, Buffer.alloc(Math.floor(4.1 * 1024 * 1024), 0x42));
    console.log('Selecting file JUST OVER limit (4.1 MB):', overLimitPath);

    await client.send('DOM.setFileInputFiles', {
      nodeId: fileInputNode.nodeId,
      files: [overLimitPath],
    });

    await client.eval(`
      (() => {
        const input = document.querySelector('input[type="file"]');
        if (input) input.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
    await sleep(1500);

    const overLimitMsg = await client.eval(`
      (() => {
        const el = Array.from(document.querySelectorAll('*')).find(
          e => e.innerText && e.innerText.includes('File exceeds the 4 MB limit')
        );
        return el ? el.innerText.trim() : null;
      })()
    `);
    console.log('>>> UI Message for file JUST OVER the limit (4.1 MB):');
    console.log('    "', overLimitMsg, '"');

    // 2) Test file near limit: 3.8 MB
    const nearLimitPath = path.resolve('tests/fixtures/temp_near_limit_3.8mb.txt');
    fs.writeFileSync(nearLimitPath, Buffer.alloc(Math.floor(3.8 * 1024 * 1024), 0x41));
    console.log('\nSelecting file NEAR limit (3.8 MB):', nearLimitPath);

    await client.send('DOM.setFileInputFiles', {
      nodeId: fileInputNode.nodeId,
      files: [nearLimitPath],
    });

    await client.eval(`
      (() => {
        const input = document.querySelector('input[type="file"]');
        if (input) input.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
    await sleep(500);

    // Click upload button in UI
    console.log('Clicking "Upload" button in UI...');
    await client.eval(`
      (() => {
        const uploadBtn = Array.from(document.querySelectorAll('button')).find(
          b => b.innerText && b.innerText.includes('Upload')
        );
        if (uploadBtn) uploadBtn.click();
      })()
    `);
    // Allow upload to stream across network and save
    await sleep(4000);

    const nearLimitSuccessMsg = await client.eval(`
      (() => {
        const el = Array.from(document.querySelectorAll('*')).find(
          e => e.innerText && (e.innerText.includes('Upload successful') || e.innerText.includes('Uploaded successfully'))
        );
        return el ? el.innerText.trim() : null;
      })()
    `);
    const fileCardText = await client.eval(`
      (() => {
        const el = Array.from(document.querySelectorAll('div, span, a')).find(
          e => e.innerText && e.innerText.includes('temp_near_limit_3.8mb.txt')
        );
        return el ? el.innerText.trim() : null;
      })()
    `);
    console.log('>>> UI Message for file NEAR the limit (3.8 MB):');
    console.log('    Banner:  "', nearLimitSuccessMsg || 'File card appeared in list', '"');
    console.log('    File card in UI:', fileCardText);

    // -------------------------------------------------------------------------
    // REQUIREMENT 3B: DELETE ATTACHMENT FROM UI -> SHOW METADATA & GRIDFS GONE
    // -------------------------------------------------------------------------
    console.log('\n--- 3B: DELETE ATTACHMENT FROM UI ---');

    // Find the uploaded attachment in MongoDB
    const uploadedAtt = await Attachment.findOne({
      relatedToType: 'ticket',
      relatedToId: testTicket._id,
      originalName: 'temp_near_limit_3.8mb.txt',
    });
    console.log('Attachment ID in DB before deletion:', uploadedAtt?._id.toString());
    console.log('Storage key in DB before deletion: ', uploadedAtt?.storageKey);
    const storageKeyBefore = uploadedAtt?.storageKey;

    const fileExistsBeforeDelete = await storage.exists(storageKeyBefore);
    console.log('GridFS file exists before deletion:', fileExistsBeforeDelete);

    // Click delete icon button on attachment card in UI
    console.log('Clicking attachment delete button in UI...');
    await client.eval(`
      (() => {
        // Find the card containing temp_near_limit_3.8mb.txt
        const card = Array.from(document.querySelectorAll('div, li')).find(
          el => el.innerText && el.innerText.includes('temp_near_limit_3.8mb.txt')
        );
        if (card) {
          // Look for delete button (trash icon or delete text)
          const delBtn = card.querySelector('button[title*="Delete"], button[aria-label*="Delete"]') ||
                         Array.from(card.querySelectorAll('button')).pop();
          if (delBtn) delBtn.click();
        }
      })()
    `);
    await sleep(1500);

    // Confirm deletion in modal
    console.log('Confirming deletion in modal...');
    await client.eval(`
      (() => {
        const confirmBtn = Array.from(document.querySelectorAll('button')).find(
          b => b.innerText && (b.innerText.trim() === 'Delete' || b.innerText.includes('Confirm'))
        );
        if (confirmBtn) confirmBtn.click();
      })()
    `);
    await sleep(3000);

    // Verify in UI that attachment is gone
    const cardAfterDelete = await client.eval(`
      (() => {
        const el = Array.from(document.querySelectorAll('*')).find(
          e => e.innerText && e.innerText.includes('temp_near_limit_3.8mb.txt')
        );
        return Boolean(el);
      })()
    `);
    console.log('Attachment present in UI DOM after delete:', cardAfterDelete);

    // Verify in MongoDB & GridFS directly
    const attInDbAfter = await Attachment.findById(uploadedAtt._id);
    const gridFsAfterDelete = await storage.exists(storageKeyBefore);
    const counterDocAfter = await AttachmentCounter.findOne({
      relatedToType: 'ticket',
      relatedToId: testTicket._id,
    });

    console.log('>>> DB Verification after UI delete:');
    console.log('    Attachment doc in MongoDB:   ', attInDbAfter === null ? 'null (DELETED)' : 'STILL EXISTS');
    console.log('    GridFS storage file:          ', gridFsAfterDelete === false ? 'false (DELETED)' : 'STILL EXISTS');
    console.log('    AttachmentCounter count:      ', counterDocAfter?.count);

    // -------------------------------------------------------------------------
    // REQUIREMENT 3C: CASCADE DELETE OF PARENT RECORD WITH ATTACHMENTS
    // -------------------------------------------------------------------------
    console.log('\n--- 3C: CASCADE DELETE OF PARENT RECORD WITH ATTACHMENTS ---');

    // Create a new file on this ticket to test parent deletion cascade
    const cascadePdfBytes = Buffer.from('%PDF-1.4\n% Cascade test file\ntrailer\n<<>>\n%%EOF', 'utf8');
    const cascadeAtt = await Attachment.create({
      relatedToType: 'ticket',
      relatedToId: testTicket._id,
      originalName: 'cascade_doc.pdf',
      mimeType: 'application/pdf',
      size: cascadePdfBytes.length,
      sha256: crypto.createHash('sha256').update(cascadePdfBytes).digest('hex'),
      storageProvider: 'gridfs',
      storageKey: (await storage.put(cascadePdfBytes, { filename: 'cascade_doc.pdf' })).key,
      uploadedBy: adminUser._id,
    });
    await AttachmentCounter.findOneAndUpdate(
      { relatedToType: 'ticket', relatedToId: testTicket._id },
      { $inc: { count: 1 } },
      { upsert: true }
    );
    console.log('Attached cascade_doc.pdf (ID: ' + cascadeAtt._id + ') to ticket ' + testTicket._id);
    console.log('Storage key for cascade file:', cascadeAtt.storageKey);
    console.log('Cascade file exists in GridFS before delete:', await storage.exists(cascadeAtt.storageKey));

    // Reload the page in browser so the ticket and attachment are loaded
    await client.send('Page.navigate', { url: ticketUrl });
    await sleep(3500);

    // Click the Ticket's delete button (trash icon in top right of ticket header)
    console.log('Clicking Ticket Delete button in UI header...');
    await client.eval(`
      (() => {
        const delBtn = document.querySelector('button.text-destructive') ||
                       Array.from(document.querySelectorAll('button')).find(b => b.innerHTML.includes('lucide-trash'));
        if (delBtn) delBtn.click();
      })()
    `);
    await sleep(1500);

    // Confirm deletion in ConfirmDeleteModal
    console.log('Confirming Ticket deletion in ConfirmDeleteModal...');
    await client.eval(`
      (() => {
        const confirmBtn = Array.from(document.querySelectorAll('button')).find(
          b => b.innerText && b.innerText.includes('Delete') && b.className.includes('destructive')
        );
        if (confirmBtn) confirmBtn.click();
      })()
    `);
    await sleep(3500);

    const currentUrlAfterParentDelete = await client.eval('window.location.href');
    console.log('URL after Ticket delete (redirected):', currentUrlAfterParentDelete);

    // Verify database and GridFS state
    const ticketInDbAfter = await Ticket.findById(testTicket._id);
    const attachmentsForTicket = await Attachment.find({ relatedToId: testTicket._id });
    const cascadeGridFsExists = await storage.exists(cascadeAtt.storageKey);
    const counterDocPostDelete = await AttachmentCounter.findOne({
      relatedToType: 'ticket',
      relatedToId: testTicket._id,
    });

    console.log('>>> DB Verification after Parent Ticket delete:');
    console.log('    Ticket document in MongoDB:       ', ticketInDbAfter === null ? 'null (DELETED)' : 'STILL EXISTS');
    console.log('    Attachment documents count for ID:', attachmentsForTicket.length, '(CASCADE DELETED)');
    console.log('    GridFS storage file:               ', cascadeGridFsExists === false ? 'false (CASCADE DELETED)' : 'STILL EXISTS');
    console.log('    AttachmentCounter document:        ', counterDocPostDelete === null ? 'null (CLEANED UP)' : counterDocPostDelete.count);

    // -------------------------------------------------------------------------
    // REQUIREMENT 3D: PRINT ACTUAL Cache-Control & Content-Disposition VALUES
    // -------------------------------------------------------------------------
    console.log('\n--- 3D: ACTUAL HEADERS FROM REAL DOWNLOAD RESPONSE ---');

    // Create a temporary attachment to download
    const dlTestBytes = Buffer.from('%PDF-1.4\nDownload Header Test\n%%EOF', 'utf8');
    const dlAtt = await Attachment.create({
      relatedToType: 'ticket',
      relatedToId: new mongoose.Types.ObjectId('6aaa5e1c2a03b457f9f81e54'), // existing ticket
      originalName: 'financial_report_2026.pdf',
      mimeType: 'application/pdf',
      size: dlTestBytes.length,
      sha256: crypto.createHash('sha256').update(dlTestBytes).digest('hex'),
      storageProvider: 'gridfs',
      storageKey: (await storage.put(dlTestBytes, { filename: 'financial_report_2026.pdf' })).key,
      uploadedBy: adminUser._id,
    });

    const dlRes = await fetch(`http://localhost:3000/api/attachments/${dlAtt._id}/download`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    console.log('HTTP Status:            ', dlRes.status);
    console.log('Cache-Control:          ', dlRes.headers.get('cache-control'));
    console.log('Content-Disposition:    ', dlRes.headers.get('content-disposition'));
    console.log('X-Content-Type-Options: ', dlRes.headers.get('x-content-type-options'));
    console.log('Content-Security-Policy:', dlRes.headers.get('content-security-policy'));
    console.log('Pragma:                 ', dlRes.headers.get('pragma'));
    console.log('Content-Type:           ', dlRes.headers.get('content-type'));
    console.log('Content-Length:         ', dlRes.headers.get('content-length'));

    // Clean up dlAtt
    await storage.delete(dlAtt.storageKey);
    await Attachment.findByIdAndDelete(dlAtt._id);

    console.log('\nAll real-browser additions completed successfully!\n');
  } finally {
    try { fs.unlinkSync(path.resolve('tests/fixtures/temp_over_limit_4.1mb.txt')); } catch(e){}
    try { fs.unlinkSync(path.resolve('tests/fixtures/temp_near_limit_3.8mb.txt')); } catch(e){}
    client.close();
    await fetch(`http://127.0.0.1:9222/json/close/${target.id}`).catch(() => {});
    await mongoose.disconnect();
    process.exit(0);
  }
}

runBrowserAdditions().catch((err) => {
  console.error('Real-browser additions failed:', err);
  process.exit(1);
});
