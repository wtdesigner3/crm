/**
 * Phase 16: Real-Browser Numbers Verification
 *
 * Runs Deals grouped by stage with count and sum(value) in the browser,
 * reads the rendered values from the DOM, and compares them side-by-side
 * with direct MongoDB aggregation and the Deals Kanban page stage totals.
 * Then runs a filtered report and compares with a direct MongoDB count.
 */

import dns from 'dns';
dns.setServers(['8.8.8.8', '8.8.4.4']);

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import mongoose from 'mongoose';
import { connectDB } from '../src/app/lib/config.js';
import Deal from '../src/models/Deal.js';
import PipelineStage from '../src/models/PipelineStage.js';
import Pipeline from '../src/models/Pipeline.js';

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

async function runBrowserNumbers() {
  console.log('======================================================');
  console.log('PHASE 16: REAL-BROWSER NUMBERS VERIFICATION');
  console.log('======================================================\n');

  await connectDB();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // 1. Direct MongoDB Aggregation
  console.log('--- Step 1: Direct MongoDB Aggregation ---');
  const defaultPipeline = await Pipeline.findOne({ isDefault: true }).lean();
  const dbStages = await PipelineStage.find({ pipelineId: defaultPipeline._id }).sort({ order: 1 }).lean();

  const mongoStageStats = {};
  for (const s of dbStages) {
    const sId = s._id.toString();
    const count = await Deal.countDocuments({ stageId: s._id });
    const agg = await Deal.aggregate([
      { $match: { stageId: s._id } },
      { $group: { _id: null, totalVal: { $sum: '$value' } } },
    ]);
    const sumVal = agg[0]?.totalVal || 0;
    mongoStageStats[s.name] = { count, sum: sumVal, id: sId };
  }
  console.log('Direct MongoDB stats loaded for', Object.keys(mongoStageStats).length, 'stages.');

  // 2. Obtain real login token from API & open CDP
  console.log('\n--- Step 2: Authentication & CDP Session ---');
  const loginRes = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@crm.com', password: 'Admin@123456' }),
  });
  const loginData = await loginRes.json();
  const token = loginData.token;
  if (!token) throw new Error('API Login failed: ' + JSON.stringify(loginData));

  const newTabRes = await fetch('http://127.0.0.1:9222/json/new', { method: 'PUT' });
  const target = await newTabRes.json();
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');

  await client.send('Network.setCookie', { name: 'crm_token', value: token, domain: 'localhost', path: '/' });
  await client.send('Network.setCookie', { name: 'admin_token', value: token, domain: 'localhost', path: '/' });

  // 3. Read numbers from Deals Kanban Page (/dashboard/deals)
  console.log('\n--- Step 3: Read Numbers from Deals Kanban Page (/dashboard/deals) ---');
  await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard/deals' });
  await sleep(3000);

  const dealsPageColumns = await client.eval(`
    (() => {
      const columns = [];
      const colEls = document.querySelectorAll('div[class*="w-72 shrink-0 rounded-2xl"]');
      colEls.forEach(el => {
        const titleEl = el.querySelector('span.font-bold.text-sm');
        const countEl = el.querySelector('div.text-xs.text-muted-foreground span:first-child');
        const valEl = el.querySelector('div.text-xs.text-muted-foreground span:last-child');
        if (titleEl) {
          const countNum = parseInt((countEl ? countEl.innerText : '0').replace(/[^0-9]/g, ''), 10) || 0;
          const valNum = parseInt((valEl ? valEl.innerText : '0').replace(/[^0-9]/g, ''), 10) || 0;
          columns.push({
            stage: titleEl.innerText.trim(),
            count: countNum,
            sum: valNum,
            countText: countEl ? countEl.innerText.trim() : '0 deals',
            valText: valEl ? valEl.innerText.trim() : '$0'
          });
        }
      });
      return columns;
    })()
  `);
  console.log('Deals Kanban Page read', dealsPageColumns.length, 'columns from DOM:');
  console.table(dealsPageColumns);

  // 4. Custom Report Builder: Deals Grouped by Stage with Count (Table view)
  console.log('\n--- Step 4: Report Builder — Deals Grouped by Stage (Count) ---');
  await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard/reports/builder' });
  await sleep(2500);

  // Switch to table chart type
  await client.eval(`
    const tableBtn = Array.from(document.querySelectorAll('button')).find(b => b.title === 'Table' || b.innerText.includes('Table'));
    if (tableBtn) tableBtn.click();
  `);
  await sleep(500);

  // Click Run Report
  await client.eval(`
    const runBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Run Report'));
    if (runBtn) runBtn.click();
  `);
  await sleep(2500);

  const reportCountRows = await client.eval(`
    (() => {
      const rows = [];
      const trs = document.querySelectorAll('table tbody tr');
      trs.forEach(tr => {
        const tds = tr.querySelectorAll('td');
        if (tds.length >= 2) {
          const valNum = parseInt(tds[1].innerText.replace(/[^0-9]/g, ''), 10) || 0;
          rows.push({
            stage: tds[0].innerText.trim(),
            count: valNum
          });
        }
      });
      return rows;
    })()
  `);
  console.log('Report Builder (Count) read', reportCountRows.length, 'rows from DOM:');
  console.table(reportCountRows);

  // 5. Custom Report Builder: Change Metric to Sum(value) and Run
  console.log('\n--- Step 5: Report Builder — Deals Grouped by Stage (Sum of value) ---');
  await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard/reports/builder' });
  await sleep(2500);

  // Set metric to sum
  await client.eval(`
    const sel = Array.from(document.querySelectorAll('select')).find(s =>
      Array.from(s.options).some(o => o.value === 'sum')
    );
    if (sel) {
      sel.value = 'sum';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  `);
  await sleep(800);

  // Switch to Table chart type
  await client.eval(`
    const tableBtn = Array.from(document.querySelectorAll('button')).find(b => b.title === 'Table' || b.innerText.includes('Table'));
    if (tableBtn) tableBtn.click();
  `);
  await sleep(500);

  // Click Run Report
  await client.eval(`
    const runBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Run Report'));
    if (runBtn) runBtn.click();
  `);
  await sleep(3000);

  const reportSumRows = await client.eval(`
    (() => {
      const rows = [];
      const trs = document.querySelectorAll('table tbody tr');
      trs.forEach(tr => {
        const tds = tr.querySelectorAll('td');
        if (tds.length >= 2) {
          const valNum = parseInt(tds[1].innerText.replace(/[^0-9]/g, ''), 10) || 0;
          rows.push({
            stage: tds[0].innerText.trim(),
            sum: valNum
          });
        }
      });
      return rows;
    })()
  `);
  console.log('Report Builder (Sum) read', reportSumRows.length, 'rows from DOM:');
  console.table(reportSumRows);

  // 6. Side-by-Side Comparison Matrix
  console.log('\n--- Step 6: SIDE-BY-SIDE NUMBERS COMPARISON MATRIX ---');
  const comparison = [];
  for (const s of dbStages) {
    const mongo = mongoStageStats[s.name] || { count: 0, sum: 0 };
    const dealsCol = dealsPageColumns.find(c => c.stage === s.name);
    const repCount = reportCountRows.find(r => r.stage === s.name);
    const repSum = reportSumRows.find(r => r.stage === s.name);

    const rbCount = repCount ? repCount.count : 0;
    const rbSum = repSum ? repSum.sum : 0;
    const dpCount = dealsCol ? dealsCol.count : 0;
    const dpSum = dealsCol ? dealsCol.sum : 0;

    comparison.push({
      'Stage Name': s.name,
      'MongoDB Count': mongo.count,
      'Deals Page Count': dealsCol ? dealsCol.countText : '0 deals',
      'Report Builder Count': rbCount,
      'MongoDB Sum': '$' + mongo.sum.toLocaleString('en-US'),
      'Deals Page Value': dealsCol ? dealsCol.valText : '$0',
      'Report Builder Sum': '$' + rbSum.toLocaleString('en-US'),
      'Count Match': mongo.count === rbCount && mongo.count === dpCount,
      'Sum Match': mongo.sum === rbSum && mongo.sum === dpSum,
    });
  }
  console.table(comparison);

  // 7. Filtered Report Comparison
  console.log('\n--- Step 7: Filtered Report Execution in Browser ---');
  const mongoUsdCount = await Deal.countDocuments({ currency: 'USD' });
  console.log('Direct MongoDB count for currency = "USD":', mongoUsdCount);

  // Re-navigate fresh to Report Builder (defaults to metric: count)
  await client.send('Page.navigate', { url: 'http://localhost:3000/dashboard/reports/builder' });
  await sleep(2500);

  // Click "Add Filter"
  await client.eval(`
    const addFilterBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Add Filter'));
    if (addFilterBtn) addFilterBtn.click();
  `);
  await sleep(500);

  // Set filter field to 'currency'
  await client.eval(`
    const selects = Array.from(document.querySelectorAll('select'));
    const filterFieldSelect = selects.find(s => Array.from(s.options).some(o => o.value === 'currency'));
    if (filterFieldSelect) {
      filterFieldSelect.value = 'currency';
      filterFieldSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }
  `);
  await sleep(500);

  // Set filter value to 'USD'
  await client.eval(`
    const valInput = document.querySelector('div[class*="border border-border rounded-xl p-3"] input') ||
                     Array.from(document.querySelectorAll('input')).find(i => i.placeholder && /Currency|value/i.test(i.placeholder));
    if (valInput) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(valInput, 'USD');
      valInput.dispatchEvent(new Event('input', { bubbles: true }));
      valInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
  `);
  await sleep(500);

  // Switch to Table chart type
  await client.eval(`
    const tableBtn = Array.from(document.querySelectorAll('button')).find(b => b.title === 'Table' || b.innerText.includes('Table'));
    if (tableBtn) tableBtn.click();
  `);
  await sleep(500);

  // Click Run Report
  await client.eval(`
    const runBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Run Report'));
    if (runBtn) runBtn.click();
  `);
  await sleep(2500);

  const kpiValText = await client.eval(`
    (() => {
      const summaryEl = document.querySelector('div.font-semibold.text-foreground');
      return summaryEl ? summaryEl.innerText.trim() : '';
    })()
  `);
  console.log('Report Builder Filtered KPI / Summary rendered in DOM:', kpiValText);
  const browserRenderedNumber = parseInt(kpiValText.replace(/[^0-9]/g, ''), 10);
  console.log('Parsed Browser Number:', browserRenderedNumber, '| Direct MongoDB Count:', mongoUsdCount);
  console.log('Filtered Report Matches Direct MongoDB Count:', browserRenderedNumber === mongoUsdCount);

  // Close tab
  await client.send('Page.close');
  client.close();
  await mongoose.disconnect();

  console.log('\n======================================================');
  console.log('REAL-BROWSER NUMBERS VERIFICATION COMPLETED SUCCESSFULLY!');
  console.log('======================================================\n');
}

runBrowserNumbers().catch((err) => {
  console.error('Numbers verification failed:', err);
  process.exit(1);
});
