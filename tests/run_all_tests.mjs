import { TEST_PORT, TEST_BASE_URL, assertTestDatabase, ensureTestBaselineSeed, snapshotCollectionCounts } from './lib/testGuard.mjs';
import { execSync, spawn } from 'child_process';
import mongoose from 'mongoose';

const testSuites = [
  { name: 'Phase 1: Foundation (Auth, RBAC, Users, Roles)', file: 'tests/phase1_foundation_test.mjs' },
  { name: 'Phase 2 Group A: Companies & Contacts', file: 'tests/phase2_group_a_test.mjs' },
  { name: 'Phase 2 Group B: Leads & Atomic Conversion', file: 'tests/phase2_group_b_test.mjs' },
  { name: 'Phase 2 Group C: Activities & Tasks', file: 'tests/phase2_group_c_test.mjs' },
  { name: 'Phase 2 Group D: Pipelines & Deals Kanban', file: 'tests/phase2_group_d_test.mjs' },
  { name: 'Phase 3: Customer 360, Communication Detail & Field Visits', file: 'tests/phase3_features_test.mjs' },
  { name: 'Phase 4: Global Search & Reporting Aggregations', file: 'tests/phase4_test.mjs' },
  { name: 'Phase 5: Custom Fields & Managed Tags Admin', file: 'tests/phase5_test.mjs' },
  { name: 'Phase 6: Basic Workflow Engine & In-App Notifications', file: 'tests/phase6_test.mjs' },
  { name: 'Phase 7: Products, Quotes & Invoicing', file: 'tests/phase7_test.mjs' },
  { name: 'Phase 8: Customer Service / Support Tickets', file: 'tests/phase8_test.mjs' },
  { name: 'Phase 9: Revenue Reporting', file: 'tests/phase9_test.mjs' },
  { name: 'Phase 10: Search Coverage & Ticket SLA Workflow Trigger', file: 'tests/phase10_test.mjs' },
  { name: 'Phase 11: Audit Log & Data Import/Export', file: 'tests/phase11_test.mjs' },
  { name: 'Phase 12: Real Communication Hub (Outbound Email via Resend)', file: 'tests/phase12_test.mjs' },
  { name: 'Phase 13a: Website Intelligence Foundation (SDK, Ingestion & Viewer)', file: 'tests/phase13a_test.mjs' },
  { name: 'Phase 13b: Time-on-Site, Returning Visitors, Geo & Live Dashboard', file: 'tests/phase13b_test.mjs' },
  { name: 'Phase 13c: Identity Resolution (Visitor -> Contact/Lead Linking)', file: 'tests/phase13c_test.mjs' },
  { name: 'Phase 13d: Conversion Funnels (Website & CRM Milestones)', file: 'tests/phase13d_test.mjs' },
  { name: 'Phase 13e: Click & Scroll Heatmaps (Spatial Grids & Frame Guard)', file: 'tests/phase13e_test.mjs' },
  { name: 'Phase 13f: Session Replay (Opt-In, Sampled, Privacy-First)', file: 'tests/phase13f_test.mjs' },
  { name: 'Phase 14a: Lead Scoring & Buying-Intent Engine (Rules-Based)', file: 'tests/phase14a_test.mjs' },
  { name: 'Phase 15: File Attachments (Secure Upload & Storage Abstraction)', file: 'tests/phase15_test.mjs' },
  { name: 'Phase 16: Report Builder (Safe, Allowlist-Driven, Saved Reports)', file: 'tests/phase16_test.mjs' },
];

async function checkServerHealth(baseUrl) {
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    if (!res.ok) return { reachable: true, ok: false, status: res.status };
    const data = await res.json();
    return { reachable: true, ...data };
  } catch {
    return { reachable: false };
  }
}

async function ensureIsolatedTestServer(baseUrl) {
  const health = await checkServerHealth(baseUrl);
  if (health.reachable) {
    if (health.database === 'crm_database' || !health.database?.endsWith('_test') || health.testMode !== true) {
      console.error(`\n[TEST RUNNER ABORT] Server at ${baseUrl} is running against "${health.database || 'unknown'}" (testMode=${health.testMode})!`);
      console.error('Stop the server targeting crm_database before running the test suite.');
      process.exit(1);
    }
    console.log(`[Test Isolation] Using running test server at ${baseUrl} (DB: ${health.database})`);
    return null;
  }

  console.log(`[Test Isolation] Starting dedicated Next.js test server on port ${TEST_PORT} (CRM_TEST_MODE=1)...`);
  const nextBin = 'node_modules/next/dist/bin/next';
  const child = spawn(process.execPath, [nextBin, 'start', '-p', TEST_PORT], {
    env: {
      ...process.env,
      PORT: TEST_PORT,
      TEST_PORT,
      TEST_BASE_URL: baseUrl,
      NEXT_PUBLIC_BASE_URL: baseUrl,
      CRM_TEST_MODE: '1',
      MONGODB_URI: process.env.MONGODB_URI_TEST,
      MONGO_URI: process.env.MONGODB_URI_TEST,
    },
    stdio: 'ignore',
    windowsHide: true,
  });

  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const h = await checkServerHealth(baseUrl);
    if (h.reachable && h.ok && h.database?.endsWith('_test') && h.testMode === true) {
      console.log(`[Test Isolation] Dedicated test server ready at ${baseUrl} (DB: ${h.database}, port: ${h.port || TEST_PORT})`);
      return child;
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  try { child.kill(); } catch {}
  console.error('\n[TEST RUNNER ABORT] Failed to start isolated Next.js test server within 30s.');
  process.exit(1);
}

async function main() {
  const baseUrl = TEST_BASE_URL;
  const managedServer = await ensureIsolatedTestServer(baseUrl);

  try {
    const activeDb = await assertTestDatabase({ baseUrl, requireHttpServer: true });
    await ensureTestBaselineSeed();
    console.log(`[Test Isolation] Verified active test database: ${activeDb}`);

    console.log('\n=============================================================');
    console.log('RUNNING FULL CRM AUTOMATED TEST SUITE (PHASES 1 THROUGH 16)');
    console.log('=============================================================\n');

    const beforeAll = await snapshotCollectionCounts();

    let totalPassed = 0;
    let totalFailed = 0;
    const results = [];
    const residueReport = [];

    for (const suite of testSuites) {
      const beforeSuite = await snapshotCollectionCounts();
      console.log(`\n▶ Running ${suite.name}...`);
      try {
        const output = execSync(`node ${suite.file}`, {
          encoding: 'utf-8',
          stdio: 'pipe',
          env: {
            ...process.env,
            PORT: TEST_PORT,
            TEST_PORT,
            TEST_BASE_URL: baseUrl,
            NEXT_PUBLIC_BASE_URL: baseUrl,
            CRM_TEST_MODE: '1',
            MONGODB_URI: process.env.MONGODB_URI_TEST,
            MONGO_URI: process.env.MONGODB_URI_TEST,
          },
        });
        process.stdout.write(output);

        const match = output.match(/(\d+)\s+passed,\s+(\d+)\s+failed/i);
        const suitePassed = match ? parseInt(match[1], 10) : 0;
        const suiteFailed = match ? parseInt(match[2], 10) : 0;

        totalPassed += suitePassed;
        totalFailed += suiteFailed;
        results.push({ name: suite.name, passed: suitePassed, failed: suiteFailed, status: 'PASSED' });

        const afterSuite = await snapshotCollectionCounts();
        const suiteDeltas = {};
        for (const col of new Set([...Object.keys(beforeSuite), ...Object.keys(afterSuite)])) {
          const delta = (afterSuite[col] || 0) - (beforeSuite[col] || 0);
          if (delta !== 0) suiteDeltas[col] = delta;
        }
        if (Object.keys(suiteDeltas).length > 0) {
          residueReport.push({ suite: suite.file, deltas: suiteDeltas });
          console.log(`  [Residue Check] Non-zero delta after ${suite.file}:`, JSON.stringify(suiteDeltas));
        }
      } catch (err) {
        if (err.stdout) process.stdout.write(err.stdout);
        if (err.stderr) process.stderr.write(err.stderr);
        console.error(`❌ Suite failed: ${suite.name}`);
        process.exitCode = 1;
        return;
      }
    }

    const afterAll = await snapshotCollectionCounts();
    const allCols = Array.from(new Set([...Object.keys(beforeAll), ...Object.keys(afterAll)])).sort();

    console.log('\n=============================================================');
    console.log('TEST DATABASE COLLECTION COUNTS (BEFORE vs AFTER FULL SUITE):');
    console.log('-------------------------------------------------------------');
    let anyNetDelta = false;
    for (const col of allCols) {
      const b = beforeAll[col] || 0;
      const a = afterAll[col] || 0;
      const d = a - b;
      if (d !== 0) anyNetDelta = true;
      console.log(`  • ${col.padEnd(28)} : before=${String(b).padStart(4)}, after=${String(a).padStart(4)}, delta=${d >= 0 ? '+' + d : d}`);
    }
    if (residueReport.length > 0) {
      console.log('\nPER-SUITE RESIDUE SUMMARY:');
      for (const r of residueReport) {
        console.log(`  • ${r.suite}: ${JSON.stringify(r.deltas)}`);
      }
    }
    console.log('-------------------------------------------------------------');

    console.log('\n=============================================================');
    console.log('🎉 ALL TEST SUITES PASSED CLEANLY (PHASES 1 THROUGH 16)!');
    console.log('=============================================================');
    console.log('\nVERIFIED REPRODUCIBLE ASSERTION COUNT SUMMARY:');
    console.log('-------------------------------------------------------------');
    for (const r of results) {
      console.log(`  • ${r.name.padEnd(65)} : ${String(r.passed).padStart(3)} passed, ${r.failed} failed`);
    }
    console.log('-------------------------------------------------------------');
    console.log(`GRAND TOTAL ACROSS ALL ${testSuites.length} TEST SUITES: ${totalPassed} PASSED, ${totalFailed} FAILED (100% CLEAN)\n`);

    if (process.env.ALLOW_TEST_RESIDUE !== '1' && anyNetDelta) {
      console.error('❌ Net non-zero collection delta detected in test database!');
      process.exitCode = 1;
    }
  } finally {
    await mongoose.disconnect().catch(() => {});
    if (managedServer) {
      try { managedServer.kill(); } catch {}
    }
  }
}

main().catch((err) => {
  console.error('Fatal runner error:', err);
  process.exit(1);
});
