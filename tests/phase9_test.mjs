import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';
import { connectDB } from '../src/app/lib/config.js';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Product from '../src/models/Product.js';
import Invoice from '../src/models/Invoice.js';
import Payment from '../src/models/Payment.js';
import Counter from '../src/models/Counter.js';
import { getNextSequence } from '../src/lib/sequences.js';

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

async function runTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 9: REVENUE REPORTING VERIFICATION');
  console.log('======================================================\n');

  await connectDB();
  await assertTestDatabase({ baseUrl: TEST_BASE_URL, requireHttpServer: true });
  const preCounterKeys = new Set((await Counter.find({ key: { $in: ['invoice'] } }, { key: 1 }).lean()).map((c) => c.key));

  // Ensure Admin User for Testing
  let adminUser = await User.findOne({ email: 'admin@crm.com' }) || await User.findOne({});
  assert(Boolean(adminUser), 'Admin user exists for tests');

  const adminToken = jwt.sign(
    {
      id: adminUser._id.toString(),
      userId: adminUser._id.toString(),
      email: adminUser.email,
      role: 'admin',
    },
    process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
    { expiresIn: '1h' }
  );

  const adminHeaders = {
    'Content-Type': 'application/json',
    Cookie: `crm_token=${adminToken}`,
  };

  // -------------------------------------------------------------
  // TEST 1: Endpoint Security & Authorization (reports.view)
  // -------------------------------------------------------------
  console.log('\n--- TEST 1: Endpoint Security & Authorization ---');
  // 1a. Unauthorized request
  const unauthRes = await fetch(`${TEST_BASE_URL}/api/reports`);
  assert(unauthRes.status === 401, 'Unauthenticated GET /api/reports returns 401 Unauthorized');

  // 1b. Restricted user without reports.view
  const noReportRole = await Role.create({
    name: `NoReports_${Date.now()}`,
    permissions: ['contacts.view'],
  });
  const noReportUser = await User.create({
    name: 'No Report User',
    email: `noreport_${Date.now()}@test.com`,
    password: 'password123',
    roles: [noReportRole._id],
  });
  const noReportToken = jwt.sign(
    { id: noReportUser._id.toString(), userId: noReportUser._id.toString(), email: noReportUser.email, role: 'custom' },
    process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
    { expiresIn: '1h' }
  );
  const forbidRes = await fetch(`${TEST_BASE_URL}/api/reports`, {
    headers: { Cookie: `crm_token=${noReportToken}` },
  });
  assert(forbidRes.status === 403, 'User without reports.view returns 403 Forbidden');

  // -------------------------------------------------------------
  // SETUP FIXTURES FOR FINANCIAL DATA
  // -------------------------------------------------------------
  console.log('\n--- SETUP: Creating Financial Fixtures ---');
  const testPrefix = `P9_${Date.now()}`;
  const now = new Date();

  // Companies & Contacts
  const companyA = await Company.create({ name: `${testPrefix} Apex Global`, industry: 'Technology' });
  const companyB = await Company.create({ name: `${testPrefix} Beacon Corp`, industry: 'Finance' });
  const contactA = await Contact.create({ name: `${testPrefix} Alice Walker`, email: `${testPrefix.toLowerCase()}_alice@test.com` });
  const contactB = await Contact.create({ name: `${testPrefix} Bob Miller`, email: `${testPrefix.toLowerCase()}_bob@test.com` });

  // Catalog Products
  const prod1 = await Product.create({
    name: `${testPrefix} Cloud Platform Subscription`,
    sku: `${testPrefix}-PROD1`,
    category: 'Software',
    price: 1000,
  });
  const prod2 = await Product.create({
    name: `${testPrefix} Dedicated Support Pack`,
    sku: `${testPrefix}-PROD2`,
    category: 'Support',
    price: 500,
  });

  // Invoice 1: Company A, Issued today, Sent status (Current, not overdue)
  // Line items: 2x Prod1 ($2000), 1x Custom "Migration Service" ($500) -> Total $2500
  // Paid: $1000 -> Remaining $1500
  const invSeq1 = await getNextSequence('invoice', 'INV', 4);
  const inv1 = await Invoice.create({
    invoiceNumber: invSeq1,
    companyId: companyA._id,
    contactId: contactA._id,
    lineItems: [
      { productId: prod1._id, name: prod1.name, quantity: 2, unitPrice: 1000, lineTotal: 2000 },
      { productId: null, name: 'Migration Service', quantity: 1, unitPrice: 500, lineTotal: 500 },
    ],
    subtotal: 2500,
    total: 2500,
    amountPaid: 1000,
    status: 'partially_paid',
    issuedDate: now,
    dueDate: new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000), // Due in 15 days -> "current"
  });

  const pay1 = await Payment.create({
    invoiceId: inv1._id,
    amount: 1000,
    method: 'bank_transfer',
    paidAt: now,
  });

  // Invoice 2: Company B, Issued 20 days ago, Due 10 days ago (1-30 days overdue)
  // Line items: 1x Prod2 ($500), 1x Custom "Migration Service" ($300) -> Total $800
  // Paid: 0 -> Remaining $800
  const invSeq2 = await getNextSequence('invoice', 'INV', 4);
  const inv2 = await Invoice.create({
    invoiceNumber: invSeq2,
    companyId: companyB._id,
    lineItems: [
      { productId: prod2._id, name: prod2.name, quantity: 1, unitPrice: 500, lineTotal: 500 },
      { productId: null, name: 'Migration Service', quantity: 1, unitPrice: 300, lineTotal: 300 },
    ],
    subtotal: 800,
    total: 800,
    amountPaid: 0,
    status: 'sent',
    issuedDate: new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000),
    dueDate: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000), // 10 days overdue -> "1-30"
  });

  // Invoice 3: Contact B (Direct Contact without Company), Issued 50 days ago, Due 40 days ago (31-60 days overdue)
  // Line items: 1x Custom "Consulting Workshop" ($1200) -> Total $1200
  // Paid: $200 -> Remaining $1000
  const invSeq3 = await getNextSequence('invoice', 'INV', 4);
  const inv3 = await Invoice.create({
    invoiceNumber: invSeq3,
    contactId: contactB._id,
    companyId: null,
    lineItems: [
      { productId: null, name: 'Consulting Workshop', quantity: 1, unitPrice: 1200, lineTotal: 1200 },
    ],
    subtotal: 1200,
    total: 1200,
    amountPaid: 200,
    status: 'overdue',
    issuedDate: new Date(now.getTime() - 50 * 24 * 60 * 60 * 1000),
    dueDate: new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000), // 40 days overdue -> "31-60"
  });

  const pay3 = await Payment.create({
    invoiceId: inv3._id,
    amount: 200,
    method: 'cash',
    paidAt: new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000),
  });

  // Invoice 4: Historical invoice outside 90-day range (Issued 100 days ago, Due 75 days overdue -> "61-90")
  // Line items: 1x Prod1 ($1000) -> Total $1000
  // Paid: 0 -> Remaining $1000
  const invSeq4 = await getNextSequence('invoice', 'INV', 4);
  const inv4 = await Invoice.create({
    invoiceNumber: invSeq4,
    companyId: companyA._id,
    lineItems: [
      { productId: prod1._id, name: prod1.name, quantity: 1, unitPrice: 1000, lineTotal: 1000 },
    ],
    subtotal: 1000,
    total: 1000,
    amountPaid: 0,
    status: 'overdue',
    issuedDate: new Date(now.getTime() - 100 * 24 * 60 * 60 * 1000),
    dueDate: new Date(now.getTime() - 75 * 24 * 60 * 60 * 1000), // 75 days overdue -> "61-90"
  });

  // Invoice 5: 100+ days overdue (Issued 120 days ago, Due 95 days overdue -> "90+")
  // Total $600 -> Remaining $600
  const invSeq5 = await getNextSequence('invoice', 'INV', 4);
  const inv5 = await Invoice.create({
    invoiceNumber: invSeq5,
    companyId: companyB._id,
    lineItems: [
      { productId: prod2._id, name: prod2.name, quantity: 1, unitPrice: 600, lineTotal: 600 },
    ],
    subtotal: 600,
    total: 600,
    amountPaid: 0,
    status: 'overdue',
    issuedDate: new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000),
    dueDate: new Date(now.getTime() - 95 * 24 * 60 * 60 * 1000), // 95 days overdue -> "90+"
  });

  // Invoice 6: Voided invoice (Must be strictly excluded everywhere)
  const invSeq6 = await getNextSequence('invoice', 'INV', 4);
  const inv6 = await Invoice.create({
    invoiceNumber: invSeq6,
    companyId: companyA._id,
    total: 9999,
    amountPaid: 0,
    status: 'void',
    issuedDate: now,
    dueDate: new Date(now.getTime() - 50 * 24 * 60 * 60 * 1000),
  });

  // Invoice 7: Fully paid invoice (Must be excluded from AR aging)
  const invSeq7 = await getNextSequence('invoice', 'INV', 4);
  const inv7 = await Invoice.create({
    invoiceNumber: invSeq7,
    companyId: companyA._id,
    total: 500,
    amountPaid: 500,
    status: 'paid',
    issuedDate: now,
    dueDate: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
  });

  // Invoice 8: Invoice with deleted contact (for testing deleted customer handling in Group C)
  const tempContact = await Contact.create({ name: `${testPrefix} Temp To Delete`, email: 'temp@delete.com' });
  const invSeq8 = await getNextSequence('invoice', 'INV', 4);
  const inv8 = await Invoice.create({
    invoiceNumber: invSeq8,
    contactId: tempContact._id,
    companyId: null,
    total: 450,
    amountPaid: 0,
    status: 'sent',
    issuedDate: now,
  });
  // Delete the contact immediately
  await Contact.findByIdAndDelete(tempContact._id);

  console.log('  ✓ Test fixtures created successfully');

  // -------------------------------------------------------------
  // TEST 2: Group A — Revenue Overview & Cash vs. Accrual KPIs
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: Group A — Revenue Overview KPIs ---');
  const res90 = await fetch(`${TEST_BASE_URL}/api/reports?days=90`, { headers: adminHeaders });
  const json90 = await res90.json();
  assert(res90.status === 200, 'GET /api/reports?days=90 returns 200 OK');
  assert(json90.data?.revenue !== undefined, 'Response includes namespaced revenue payload');

  const overview = json90.data.revenue.overview;
  assert(overview !== undefined, 'Revenue payload includes overview object');

  // Total Invoiced (Accrual in 90d): inv1 (2500) + inv2 (800) + inv3 (1200) + inv7 (500) + inv8 (450) = 5450
  // Note: inv4 (1000) and inv5 (600) are outside 90d; inv6 is void.
  assert(overview.totalInvoiced >= 5450, `Accrual Total Invoiced in 90d includes all non-void invoices in range (got ${overview.totalInvoiced})`);
  assert(overview.invoicedCount >= 5, `Accrual Invoiced count reflects issued invoices (got ${overview.invoicedCount})`);

  // Total Collected (Cash in 90d): pay1 (1000) + pay3 (200) = 1200
  assert(overview.totalCollected >= 1200, `Cash Total Collected reflects actual payments received in range (got ${overview.totalCollected})`);
  assert(overview.collectedCount >= 2, `Cash Collected count reflects payments (got ${overview.collectedCount})`);

  // Outstanding Receivables (Point-in-Time, regardless of date range):
  // Active sent/partially_paid/overdue invoices:
  // inv1: 2500 - 1000 = 1500
  // inv2: 800 - 0 = 800
  // inv3: 1200 - 200 = 1000
  // inv4: 1000 - 0 = 1000
  // inv5: 600 - 0 = 600
  // inv8: 450 - 0 = 450
  // Total expected >= 5350 (inv6 void excluded, inv7 paid excluded)
  assert(overview.outstandingReceivables >= 5350, `Point-in-Time Outstanding Receivables reflects all unpaid active balances (got ${overview.outstandingReceivables})`);
  assert(overview.unpaidInvoiceCount >= 6, `Outstanding unpaid invoice count accurately tracked (got ${overview.unpaidInvoiceCount})`);

  // -------------------------------------------------------------
  // TEST 3: Group A — Revenue Over Time Series
  // -------------------------------------------------------------
  console.log('\n--- TEST 3: Group A — Revenue Over Time Series ---');
  const revenueOverTime = json90.data.revenue.revenueOverTime;
  assert(Array.isArray(revenueOverTime), 'revenueOverTime is an array');
  assert(revenueOverTime.length > 0, 'revenueOverTime contains time-bucketed data points');
  const samplePoint = revenueOverTime.find((p) => p.invoiced > 0 || p.collected > 0);
  assert(samplePoint !== undefined, 'Time series contains non-zero invoiced or collected data');
  assert(typeof samplePoint.date === 'string', 'Data point includes date key');
  assert(typeof samplePoint.invoiced === 'number', 'Data point includes invoiced number');
  assert(typeof samplePoint.collected === 'number', 'Data point includes collected number');

  // Verify time grouping switch: <=90 days is daily ('YYYY-MM-DD'), >90 days is monthly ('YYYY-MM')
  const res365 = await fetch(`${TEST_BASE_URL}/api/reports?days=365`, { headers: adminHeaders });
  const json365 = await res365.json();
  assert(json365.data.revenue.timeFormat === '%Y-%m', 'days=365 uses monthly grouping format (%Y-%m)');
  assert(json90.data.revenue.timeFormat === '%Y-%m-%d', 'days=90 uses daily grouping format (%Y-%m-%d)');

  // -------------------------------------------------------------
  // TEST 4: Group B — Accounts Receivable Aging
  // -------------------------------------------------------------
  console.log('\n--- TEST 4: Group B — Accounts Receivable Aging ---');
  const arAging = json90.data.revenue.arAging;
  assert(Boolean(arAging), 'arAging object is present in response');
  assert(Array.isArray(arAging.buckets), 'arAging.buckets is an array');
  assert(arAging.buckets.length === 5, 'arAging.buckets contains exactly 5 standard aging brackets');

  const currentBucket = arAging.buckets.find((b) => b.key === 'current');
  const bucket1_30 = arAging.buckets.find((b) => b.key === '1-30');
  const bucket31_60 = arAging.buckets.find((b) => b.key === '31-60');
  const bucket61_90 = arAging.buckets.find((b) => b.key === '61-90');
  const bucket90Plus = arAging.buckets.find((b) => b.key === '90+');

  assert(Boolean(currentBucket), 'Has Current bracket');
  assert(Boolean(bucket1_30), 'Has 1–30 Days overdue bracket');
  assert(Boolean(bucket31_60), 'Has 31–60 Days overdue bracket');
  assert(Boolean(bucket61_90), 'Has 61–90 Days overdue bracket');
  assert(Boolean(bucket90Plus), 'Has 90+ Days overdue bracket');

  // Verify bucket contents:
  // Current: inv1 ($1500 remaining) + inv8 ($450 remaining) -> >= 1950
  assert(currentBucket.totalValue >= 1950, `Current bracket captures not past due invoices (got $${currentBucket.totalValue})`);
  assert(currentBucket.count >= 2, `Current bracket invoice count >= 2 (got ${currentBucket.count})`);

  // 1-30d overdue: inv2 ($800 remaining, 10 days overdue)
  assert(bucket1_30.totalValue >= 800, `1-30 Days bracket captures inv2 (got $${bucket1_30.totalValue})`);
  assert(bucket1_30.count >= 1, `1-30 Days bracket count >= 1 (got ${bucket1_30.count})`);

  // 31-60d overdue: inv3 ($1000 remaining, 40 days overdue)
  assert(bucket31_60.totalValue >= 1000, `31-60 Days bracket captures inv3 (got $${bucket31_60.totalValue})`);
  assert(bucket31_60.count >= 1, `31-60 Days bracket count >= 1 (got ${bucket31_60.count})`);

  // 61-90d overdue: inv4 ($1000 remaining, 75 days overdue)
  assert(bucket61_90.totalValue >= 1000, `61-90 Days bracket captures inv4 (got $${bucket61_90.totalValue})`);
  assert(bucket61_90.count >= 1, `61-90 Days bracket count >= 1 (got ${bucket61_90.count})`);

  // 90+d overdue: inv5 ($600 remaining, 95 days overdue)
  assert(bucket90Plus.totalValue >= 600, `90+ Days bracket captures inv5 (got $${bucket90Plus.totalValue})`);
  assert(bucket90Plus.count >= 1, `90+ Days bracket count >= 1 (got ${bucket90Plus.count})`);

  // Verify AR Total equals sum of all buckets and matches Group A's outstandingReceivables
  const calculatedSum = arAging.buckets.reduce((sum, b) => sum + b.totalValue, 0);
  assert(Math.abs(arAging.totalOutstanding - calculatedSum) < 0.05, `AR Aging totalOutstanding ($${arAging.totalOutstanding}) equals sum of brackets ($${calculatedSum.toFixed(2)})`);
  assert(Math.abs(arAging.totalOutstanding - overview.outstandingReceivables) < 0.05, `AR Aging total matches Group A Outstanding Receivables exactly ($${arAging.totalOutstanding})`);

  // -------------------------------------------------------------
  // TEST 5: Group C — Revenue by Product / Category
  // -------------------------------------------------------------
  console.log('\n--- TEST 5: Group C — Revenue by Product / Category ---');
  const revenueByProduct = json90.data.revenue.revenueByProduct;
  assert(Array.isArray(revenueByProduct), 'revenueByProduct is an array');
  assert(revenueByProduct.length > 0, 'revenueByProduct contains aggregated items');

  // Catalog item aggregation (Prod 1)
  const prod1Entry = revenueByProduct.find((p) => p.name === prod1.name);
  assert(Boolean(prod1Entry), 'Catalog product found in product revenue breakdown');
  assert(prod1Entry.totalRevenue >= 2000, `Catalog product revenue accurately aggregated (got $${prod1Entry?.totalRevenue})`);
  assert(prod1Entry.quantitySold >= 2, `Catalog product quantity sold accurately tracked (got ${prod1Entry?.quantitySold})`);
  assert(prod1Entry.sku === prod1.sku, `Catalog product SKU included (${prod1Entry?.sku})`);
  assert(prod1Entry.category === 'Software', `Catalog product category included (${prod1Entry?.category})`);
  assert(prod1Entry.isCustom === false, 'Catalog product marked isCustom: false');

  // Custom one-off item aggregation ("Migration Service" on both inv1 and inv2)
  const customMigrationEntry = revenueByProduct.find((p) => p.name === 'Migration Service');
  assert(Boolean(customMigrationEntry), 'Custom non-catalog item aggregated by name');
  assert(customMigrationEntry.totalRevenue >= 800, `Custom item merged revenue from multiple invoices ($500 + $300 = $800, got $${customMigrationEntry?.totalRevenue})`);
  assert(customMigrationEntry.quantitySold >= 2, `Custom item quantity combined across invoices (got ${customMigrationEntry?.quantitySold})`);
  assert(customMigrationEntry.category === 'Custom Items', `Custom item categorized as "Custom Items" (got ${customMigrationEntry?.category})`);
  assert(customMigrationEntry.isCustom === true, 'Custom item marked isCustom: true');

  // Category roll-up
  const revenueByCategory = json90.data.revenue.revenueByCategory;
  assert(Array.isArray(revenueByCategory), 'revenueByCategory is an array');
  assert(revenueByCategory.some((c) => c.category === 'Software'), 'Category breakdown contains Software');
  assert(revenueByCategory.some((c) => c.category === 'Custom Items'), 'Category breakdown contains Custom Items');

  // -------------------------------------------------------------
  // TEST 6: Group C — Top Customers by Revenue & Deleted Records
  // -------------------------------------------------------------
  console.log('\n--- TEST 6: Group C — Top Customers by Revenue ---');
  const topCustomers = json90.data.revenue.topCustomers;
  assert(Array.isArray(topCustomers), 'topCustomers is an array');
  assert(topCustomers.length <= 10, 'topCustomers limited to top 10');

  // Company A ranking
  const compAEntry = topCustomers.find((c) => c.name === companyA.name);
  assert(Boolean(compAEntry), 'Top customers list contains Company A');
  assert(compAEntry.type === 'company', 'Company customer typed as "company"');
  assert(compAEntry.href === `/dashboard/companies/${companyA._id.toString()}`, 'Company customer includes 360 profile link');
  assert(compAEntry.totalInvoiced >= 3000, `Company A invoiced volume reflects non-void invoices (got $${compAEntry?.totalInvoiced})`);

  // Contact B ranking (Direct contact without company)
  const contBEntry = topCustomers.find((c) => c.name === contactB.name);
  assert(Boolean(contBEntry), 'Top customers list contains standalone Contact B');
  assert(contBEntry.type === 'contact', 'Contact customer typed as "contact"');
  assert(contBEntry.href === `/dashboard/contacts/${contactB._id.toString()}`, 'Contact customer includes 360 profile link');

  // Deleted Customer Handling (inv8 had contact that was deleted)
  const deletedCustEntry = topCustomers.find((c) => c.name === '(Deleted customer)');
  assert(Boolean(deletedCustEntry), 'Invoice with deleted contact displays "(Deleted customer)" name');
  assert(deletedCustEntry?.totalInvoiced >= 450, `Deleted customer preserves invoice volume (got $${deletedCustEntry?.totalInvoiced})`);

  // -------------------------------------------------------------
  // TEST 7: Phase 4 Regression Verification (Zero Broken Canned Reports)
  // -------------------------------------------------------------
  console.log('\n--- TEST 7: Phase 4 Regression Verification ---');
  assert(Array.isArray(json90.data.leadsBySource), 'Phase 4 Report 1: leadsBySource is preserved');
  assert(json90.data.leadsByStatus?.funnel !== undefined, 'Phase 4 Report 2: leadsByStatus funnel is preserved');
  assert(Array.isArray(json90.data.dealsByStage), 'Phase 4 Report 3: dealsByStage is preserved');
  assert(typeof json90.data.totalPipelineValue === 'number', 'Phase 4 Report 3: totalPipelineValue is preserved');
  assert(json90.data.winLossRate !== undefined, 'Phase 4 Report 4: winLossRate is preserved');
  assert(Array.isArray(json90.data.activityVolume), 'Phase 4 Report 5: activityVolume is preserved');
  assert(typeof json90.data.totalActivityVolume === 'number', 'Phase 4 Report 5: totalActivityVolume is preserved');

  // -------------------------------------------------------------
  // CLEANUP
  // -------------------------------------------------------------
  console.log('\n--- CLEANUP ---');
  await Invoice.deleteMany({ _id: { $in: [inv1._id, inv2._id, inv3._id, inv4._id, inv5._id, inv6._id, inv7._id, inv8._id] } });
  await Payment.deleteMany({ _id: { $in: [pay1._id, pay3._id] } });
  await Product.deleteMany({ _id: { $in: [prod1._id, prod2._id] } });
  await Company.deleteMany({ _id: { $in: [companyA._id, companyB._id] } });
  await Contact.deleteMany({ _id: { $in: [contactA._id, contactB._id] } });
  await User.findByIdAndDelete(noReportUser._id);
  await Role.findByIdAndDelete(noReportRole._id);
  if (!preCounterKeys.has('invoice')) {
    await Counter.deleteMany({ key: 'invoice' });
  }
  console.log('  ✓ Test fixtures cleaned up successfully');

  await mongoose.disconnect();

  console.log('\n======================================================');
  console.log(`PHASE 9 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Phase 9 test failed with unhandled exception:', err);
  process.exit(1);
});
