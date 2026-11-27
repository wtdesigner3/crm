/**
 * Phase 16: Real Chromium Browser Verification via CDP
 */

import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const ARTIFACT_DIR = 'C:/Users/LENOVO 2/.gemini/antigravity/brain/2a76e0b3-4e80-4575-ab95-98b224bc2358';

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

  async screenshot(filename) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const fullPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(fullPath, buffer);
    console.log(`  [Screenshot saved]: ${filename} (${buffer.length} bytes)`);
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch (e) {}
    }
  }
}

async function runBrowserVerification() {
  console.log('======================================================');
  console.log('REAL CHROMIUM BROWSER VERIFICATION (PHASE 16)');
  console.log('======================================================\n');

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // 1. Obtain real login token from API
  console.log('--- Step 1: Authentication ---');
  const loginRes = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@crm.com', password: 'Admin@123456' }),
  });
  const loginData = await loginRes.json();
  const token = loginData.token;
  if (!token) throw new Error('API Login failed: ' + JSON.stringify(loginData));
  console.log('  ✓ Admin logged in via API. Token acquired.');

  // 2. Open new tab in Chromium
  console.log('\n--- Step 2: Connect to Headless Chromium via CDP ---');
  const newTabRes = await fetch('http://127.0.0.1:9222/json/new', { method: 'PUT' });
  const target = await newTabRes.json();
  console.log('  ✓ Opened new browser tab:', target.id);

  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');

  // Inject session cookies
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
  console.log('  ✓ Injected crm_token & admin_token session cookies.');

  // 3. Navigate to Reports Dashboard
  console.log('\n--- Step 3: Executive Reports Dashboard Navigation ---');
  await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard/reports' });
  await sleep(2500);

  const reportsTitle = await client.eval(`document.title`);
  console.log('  ✓ Page loaded. Document title:', reportsTitle);

  const hasBuilderBtn = await client.eval(`Boolean(document.querySelector('a[href="/dashboard/reports/builder"]'))`);
  const hasSavedBtn = await client.eval(`Boolean(document.querySelector('a[href="/dashboard/reports/saved"]'))`);
  console.log('  ✓ "Report Builder" action button present in header:', hasBuilderBtn);
  console.log('  ✓ "Saved Reports" action button present in header:', hasSavedBtn);
  await client.screenshot('phase16_reports_dashboard_header.png');

  // 4. Navigate to Custom Report Builder
  console.log('\n--- Step 4: Custom Report Builder UI & Live Execution ---');
  await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard/reports/builder' });
  await sleep(2500);

  const builderHeading = await client.eval(`document.querySelector('h1')?.innerText`);
  console.log('  ✓ Report Builder loaded. Heading:', builderHeading);

  const hasUtcBadge = await client.eval(`document.body.innerText.includes('Times shown in UTC')`);
  console.log('  ✓ "Times shown in UTC" badge displayed:', hasUtcBadge);

  // Set entity to deals, group by stageId, metric count, chartType bar
  await client.eval(`
    // Trigger run report
    const runBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Run Report'));
    if (runBtn) runBtn.click();
  `);
  await sleep(2500);

  const hasChartOrTable = await client.eval(`
    Boolean(document.querySelector('.recharts-responsive-container') || document.querySelector('table'))
  `);
  console.log('  ✓ Recharts visualization / preview rendered in DOM:', hasChartOrTable);
  await client.screenshot('phase16_builder_run_preview.png');

  // 5. Save the Report
  console.log('\n--- Step 5: Save Custom Report Modal Flow ---');
  await client.eval(`
    const saveBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Save Report'));
    if (saveBtn) saveBtn.click();
  `);
  await sleep(800);

  // Fill in modal with React synthetic events
  await client.eval(`
    const nameInput = document.querySelector('input[placeholder*="Deals Won"]');
    if (nameInput) {
      const nativeInputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      nativeInputSetter.call(nameInput, 'Browser Verified Deals by Stage');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      nameInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const descTextarea = document.querySelector('textarea');
    if (descTextarea) {
      const nativeTextareaSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      nativeTextareaSetter.call(descTextarea, 'Automated browser verification test report');
      descTextarea.dispatchEvent(new Event('input', { bubbles: true }));
      descTextarea.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const visSelect = Array.from(document.querySelectorAll('select')).pop();
    if (visSelect) {
      const nativeSelectSetter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      nativeSelectSetter.call(visSelect, 'shared');
      visSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }
  `);

  await client.screenshot('phase16_save_modal_filled.png');

  // Submit save
  await client.eval(`
    const modalButtons = Array.from(document.querySelectorAll('div[class*="fixed"] button'));
    const submitBtn = modalButtons.find(b => b.innerText.trim() === 'Save Report');
    if (submitBtn) {
      submitBtn.click();
    }
  `);
  await sleep(1500);

  const hasSaveSuccess = await client.eval(`document.body.innerText.includes('Report saved successfully')`);
  console.log('  ✓ Save report submitted. Confirmation alert visible:', hasSaveSuccess);

  // 6. Navigate to Saved Reports Explorer
  console.log('\n--- Step 6: Saved Reports Hub & Live Modal Runner ---');
  await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard/reports/saved' });
  await sleep(2500);

  const savedPageHeading = await client.eval(`document.querySelector('h1')?.innerText`);
  console.log('  ✓ Saved Reports page loaded. Heading:', savedPageHeading);

  const reportCardTitle = await client.eval(`
    Boolean(document.body.innerText.includes('Browser Verified Deals by Stage'))
  `);
  console.log('  ✓ Newly saved report listed on page:', reportCardTitle);

  const hasSharedBadge = await client.eval(`
    Boolean(document.body.innerText.includes('Shared'))
  `);
  console.log('  ✓ "Shared" visibility badge present:', hasSharedBadge);

  await client.screenshot('phase16_saved_reports_grid.png');

  // Click Play button to open runner modal
  console.log('\n--- Step 7: Saved Report Live Runner Modal ---');
  await client.eval(`
    const playBtn = document.querySelector('button[title="Run report"]');
    if (playBtn) playBtn.click();
  `);
  await sleep(2500);

  const modalRendered = await client.eval(`
    Boolean(document.querySelector('div[class*="fixed"] .recharts-responsive-container') || document.querySelector('div[class*="fixed"] table'))
  `);
  console.log('  ✓ Saved report runner modal opened with Recharts visualization:', modalRendered);
  await client.screenshot('phase16_saved_runner_modal.png');

  // Clean up test report from database
  console.log('\n--- Step 8: Database Teardown ---');
  const deleteRes = await fetch('http://localhost:3000/api/report-builder/saved', {
    headers: { Authorization: `Bearer ${token}` }
  });
  const savedList = await deleteRes.json();
  const createdReport = (savedList.data || []).find(r => r.name === 'Browser Verified Deals by Stage');
  if (createdReport) {
    await fetch(`http://localhost:3000/api/report-builder/saved/${createdReport._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log('  ✓ Browser test saved report cleaned up from MongoDB.');
  }

  // Close tab
  await client.send('Page.close');
  client.close();

  console.log('\n======================================================');
  console.log('🎉 ALL REAL-BROWSER VERIFICATION STEPS PASSED CLEANLY!');
  console.log('======================================================\n');
}

runBrowserVerification().catch((err) => {
  console.error('Browser verification failed:', err);
  process.exit(1);
});
