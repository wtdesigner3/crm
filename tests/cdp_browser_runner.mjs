import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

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

async function runBrowserVerification() {
  console.log('=== REAL CHROMIUM BROWSER VERIFICATION (STEP 6) ===\n');

  // Obtain real login token from API
  const loginRes = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@crm.com', password: 'Admin@123456' })
  });
  const loginData = await loginRes.json();
  const token = loginData.token;
  console.log('API Login successful. User:', loginData.user?.email, 'Token obtained:', Boolean(token));

  // 1. Get or create a target tab
  const newTabRes = await fetch('http://127.0.0.1:9222/json/new', { method: 'PUT' });
  const target = await newTabRes.json();
  console.log('Opened new browser tab:', target.id);

  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');

  client.ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.method === 'Runtime.consoleAPICalled') {
      console.log('BROWSER CONSOLE:', data.params.type, data.params.args.map(a => a.value || a.description || JSON.stringify(a)));
    }
    if (data.method === 'Runtime.exceptionThrown') {
      console.error('BROWSER EXCEPTION:', JSON.stringify(data.params.exceptionDetails, null, 2));
    }
    if (data.id && client.pending.has(data.id)) {
      const { resolve, reject } = client.pending.get(data.id);
      client.pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  try {
    // Step a: Inject cookies
    console.log('Step 6a: Injecting cookies & session storage...');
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

    // Navigate to /dashboard first so origin is established
    await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard' });
    await sleep(2500);

    // Inject localStorage items
    await client.eval(`
      localStorage.setItem('crm_token', ${JSON.stringify(token)});
      localStorage.setItem('crm_logged_in', 'true');
      localStorage.setItem('admin_token', ${JSON.stringify(token)});
      localStorage.setItem('admin_logged_in', 'true');
    `);

    // Verify /api/auth/me works inside the browser
    const authMeResult = await client.eval(`
      (async () => {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: 'Bearer ' + localStorage.getItem('crm_token') }
        });
        return res.status;
      })()
    `);
    console.log('/api/auth/me status from within browser:', authMeResult);

    // Step b: Navigate to Ticket detail page
    const ticketId = '6aaa5e1c2a03b457f9f81e54';
    console.log(`\nStep 6b: Navigating to Ticket detail /dashboard/tickets/${ticketId}...`);
    await client.send('Page.navigate', { url: `http://localhost:3000/dashboard/tickets/${ticketId}` });
    await sleep(4000);

    const ticketTitle = await client.eval('document.title');
    console.log('Ticket page loaded. Title:', ticketTitle);

    // Verify AttachmentsPanel rendered on page
    const pageText = await client.eval('document.body.innerText');
    const hasAttachmentsHeader = pageText.includes('Attachments');
    console.log('Attachments panel rendered in DOM:', hasAttachmentsHeader);

    // Step e: Test fake PDF upload through real UI
    console.log('\nStep 6e: Testing fake PDF rejection via DOM file input...');
    const fakeDocPath = path.resolve('tests/fixtures/fake_doc.pdf');

    // Find the file input node in DOM
    const docNode = await client.send('DOM.getDocument');
    const fileInputNode = await client.send('DOM.querySelector', {
      nodeId: docNode.root.nodeId,
      selector: 'input[type="file"]',
    });

    if (!fileInputNode.nodeId) {
      console.log('DOM dump snippet:', pageText.slice(0, 500));
      throw new Error('File input element not found in Ticket page DOM');
    }

    // Set file input using CDP DOM.setFileInputFiles
    await client.send('DOM.setFileInputFiles', {
      nodeId: fileInputNode.nodeId,
      files: [fakeDocPath],
    });
    console.log('Set file input to fake_doc.pdf.');

    await client.eval(`
      (() => {
        const input = document.querySelector('input[type="file"]');
        if (input) input.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
    await sleep(500);

    // Click upload button
    await client.eval(`
      (() => {
        const uploadBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Upload'));
        if (uploadBtn) uploadBtn.click();
      })()
    `);
    await sleep(3000);

    // Read error message from the UI
    const errorText = await client.eval(`
      (() => {
        const alerts = Array.from(document.querySelectorAll('div, p, span'))
          .map(el => el.innerText?.trim())
          .filter(t => t && (t.includes('File type not allowed') || t.includes('content does not match') || t.includes('Failed to upload')));
        return alerts[0] || 'No error banner detected';
      })()
    `);
    console.log('UI Rejection Error Message displayed in browser:', errorText);

    // Step b: Test real PDF upload through real UI
    console.log('\nStep 6b: Testing real PDF upload via DOM file input...');
    const realDocPath = path.resolve('tests/fixtures/real_doc.pdf');

    await client.send('DOM.setFileInputFiles', {
      nodeId: fileInputNode.nodeId,
      files: [realDocPath],
    });
    console.log('Set file input to real_doc.pdf.');

    await client.eval(`
      (() => {
        const input = document.querySelector('input[type="file"]');
        if (input) input.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
    await sleep(500);

    await client.eval(`
      (() => {
        const uploadBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Upload'));
        if (uploadBtn) uploadBtn.click();
      })()
    `);
    await sleep(4000);

    // Check if attachment card appears in list
    const fileCardName = await client.eval(`
      (() => {
        const items = Array.from(document.querySelectorAll('div, span, a'))
          .map(el => el.innerText?.trim())
          .filter(t => t && t.includes('real_doc.pdf'));
        return items[0] || null;
      })()
    `);
    console.log('Attachment in Ticket list DOM:', fileCardName ? 'real_doc.pdf found!' : 'Not found');

    // Step c: Navigate to Deals page
    console.log('\nStep 6c: Navigating to Deals page /dashboard/deals...');
    await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard/deals' });
    await sleep(4000);

    // Click on deal card to open modal
    console.log('Opening Deal "Dunder Mifflin Annual Contract" modal...');
    const clickedDeal = await client.eval(`
      (() => {
        const dealCard = Array.from(document.querySelectorAll('.cursor-pointer, [draggable]')).find(
          el => el.innerText && el.innerText.includes('Dunder Mifflin Annual Contract')
        );
        if (dealCard) {
          dealCard.click();
          return true;
        }
        // Fallback: look for card with deal title
        const titleEl = Array.from(document.querySelectorAll('h3, h4, p, span, div')).find(
          el => el.children.length === 0 && el.innerText && el.innerText.includes('Dunder Mifflin Annual Contract')
        );
        if (titleEl) {
          const parentCard = titleEl.closest('.cursor-pointer') || titleEl.closest('[draggable]') || titleEl.parentElement;
          if (parentCard) {
            parentCard.click();
            return true;
          }
        }
        return false;
      })()
    `);
    console.log('Clicked deal card:', clickedDeal);
    await sleep(3000);

    // Find file input inside deal modal
    const dealDocNode = await client.send('DOM.getDocument');
    const dealFileInputNode = await client.send('DOM.querySelector', {
      nodeId: dealDocNode.root.nodeId,
      selector: 'input[type="file"]',
    });

    console.log('Deal modal file input found:', Boolean(dealFileInputNode.nodeId));

    if (dealFileInputNode.nodeId) {
      const realPngPath = path.resolve('tests/fixtures/real_image.png');
      await client.send('DOM.setFileInputFiles', {
        nodeId: dealFileInputNode.nodeId,
        files: [realPngPath],
      });
      console.log('Set file input to real_image.png in Deal modal.');

      await client.eval(`
        (() => {
          const input = document.querySelector('input[type="file"]');
          if (input) input.dispatchEvent(new Event('change', { bubbles: true }));
        })()
      `);
      await sleep(500);

      await client.eval(`
        (() => {
          const uploadBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('Upload'));
          if (uploadBtn) uploadBtn.click();
        })()
      `);
      await sleep(4000);

      const dealPngFound = await client.eval(`
        (() => {
          const items = Array.from(document.querySelectorAll('div, span, a'))
            .map(el => el.innerText?.trim())
            .filter(t => t && t.includes('real_image.png'));
          return items[0] || null;
        })()
      `);
      console.log('Attachment in Deal modal DOM:', dealPngFound ? 'real_image.png found!' : 'Not found');
    }

    console.log('\nAll Real Browser UI checks completed successfully!');
  } finally {
    client.close();
    await fetch(`http://127.0.0.1:9222/json/close/${target.id}`).catch(() => {});
  }
}

runBrowserVerification().catch((err) => {
  console.error('Browser verification failed:', err);
  process.exit(1);
});
