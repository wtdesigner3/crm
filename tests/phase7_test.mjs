import { assertTestDatabase } from './lib/testGuard.mjs';
import mongoose from 'mongoose';
import { connectDB } from '../src/app/lib/config.js';
import Product from '../src/models/Product.js';
import Counter from '../src/models/Counter.js';
import Quote from '../src/models/Quote.js';
import Invoice from '../src/models/Invoice.js';
import Payment from '../src/models/Payment.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import { getAllPermissionKeys } from '../src/lib/permissions.js';
import { getNextSequence } from '../src/lib/sequences.js';
import { calculateTotals, recomputeInvoicePayments } from '../src/lib/billing.js';

console.log('======================================================');
console.log('CRM PHASE 7: PRODUCTS, QUOTES & INVOICING VERIFICATION');
console.log('======================================================\n');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAILED: ${message}`);
    failed++;
  }
}

async function run() {
  await connectDB();
  await assertTestDatabase({ requireHttpServer: false });
  await Product.init();
  await Counter.init();
  await Quote.init();
  await Invoice.init();
  await Payment.init();
  const preCounterKeys = new Set((await Counter.find({ key: { $in: ['quote', 'invoice'] } }, { key: 1 }).lean()).map((c) => c.key));

  // -------------------------------------------------------------
  // TEST 1: Permissions Registry
  // -------------------------------------------------------------
  console.log('--- TEST 1: Permissions Registry ---');
  const allKeys = getAllPermissionKeys();
  const expectedKeys = [
    'products.view', 'products.create', 'products.edit', 'products.delete',
    'quotes.view', 'quotes.create', 'quotes.edit', 'quotes.delete',
    'invoices.view', 'invoices.create', 'invoices.edit', 'invoices.delete',
    'payments.record',
  ];

  for (const k of expectedKeys) {
    assert(allKeys.includes(k), `Permission registry includes '${k}'`);
  }

  // -------------------------------------------------------------
  // TEST 2: Products Catalog CRUD & Case-Insensitive SKU Uniqueness
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: Products Catalog & SKU Uniqueness ---');
  const p1 = await Product.create({
    name: 'Enterprise Cloud License',
    sku: 'ECL-PRO-1',
    description: 'Annual enterprise subscription',
    price: 1200,
    category: 'Software',
    unit: 'year',
  });
  assert(p1.skuLower === 'ecl-pro-1', 'Product auto-generates lowercase skuLower: ecl-pro-1');
  assert(p1.currency === 'USD', 'Product currency defaults to USD');
  assert(p1.isActive === true, 'Product isActive defaults to true');

  // Attempt duplicate SKU with different casing
  let dupErr = null;
  try {
    await Product.create({
      name: 'Duplicate Product Attempt',
      sku: 'ecl-pro-1',
      price: 500,
    });
  } catch (err) {
    dupErr = err;
  }
  assert(dupErr && dupErr.code === 11000, 'Duplicate case-insensitive SKU "ecl-pro-1" rejected with code 11000');

  // Multiple products without SKU allowed without collision
  const pNoSku1 = await Product.create({ name: 'Custom Labor Hour 1', price: 85 });
  const pNoSku2 = await Product.create({ name: 'Custom Labor Hour 2', price: 95 });
  assert(pNoSku1 && pNoSku2, 'Multiple products without SKU created without collision');

  // -------------------------------------------------------------
  // TEST 3: Concurrency-Safe Sequence Counter
  // -------------------------------------------------------------
  console.log('\n--- TEST 3: Concurrency-Safe Sequence Counter ---');
  const testKey = `phase7_test_${Date.now()}`;
  const count = 10;
  const promises = [];
  for (let i = 0; i < count; i++) {
    promises.push(getNextSequence(testKey, 'TEST', 4));
  }
  const seqResults = await Promise.all(promises);
  const uniqueSeqs = new Set(seqResults);
  assert(uniqueSeqs.size === count, `10 parallel counter requests generated ${count} unique numbers`);
  assert(uniqueSeqs.has('TEST-0001') && uniqueSeqs.has('TEST-0010'), 'Sequences are contiguous from TEST-0001 to TEST-0010');
  await Counter.deleteOne({ key: testKey });

  // -------------------------------------------------------------
  // TEST 4: Server-Side Monetary Calculation & Anti-Tampering
  // -------------------------------------------------------------
  console.log('\n--- TEST 4: Server-Side Monetary Calculation ---');
  const clientSubmittedItems = [
    { name: 'Hardware Server', quantity: 2, unitPrice: 1500, discountPercent: 10, lineTotal: 999999 }, // tampered lineTotal
    { name: 'Setup Fee', quantity: 1, unitPrice: 300, discountPercent: 0, lineTotal: 1 },              // tampered lineTotal
  ];
  const calc = calculateTotals(clientSubmittedItems, 10); // 10% tax

  // Line 1: 2 * 1500 = 3000, discount 10% = 300 -> lineTotal = 2700
  // Line 2: 1 * 300 = 300, discount 0% = 0 -> lineTotal = 300
  // Subtotal = 3000
  // Discount = 300
  // Tax 10% on 3000 = 300
  // Total = 3300
  assert(calc.lineItems[0].lineTotal === 2700, 'Tampered line item total overridden server-side to 2700');
  assert(calc.subtotal === 3000, 'Server calculated subtotal is exactly 3000');
  assert(calc.discountTotal === 300, 'Server calculated discountTotal is exactly 300');
  assert(calc.taxAmount === 300, 'Server calculated taxAmount is exactly 300');
  assert(calc.total === 3300, 'Server calculated total is exactly 3300');

  // -------------------------------------------------------------
  // TEST 5: Quotes Lifecycle & Associations
  // -------------------------------------------------------------
  console.log('\n--- TEST 5: Quotes Lifecycle & Associations ---');
  const testCompany = await Company.create({ name: 'Acme Solutions Corp' });
  const testContact = await Contact.create({ name: 'Jane Doe', companyId: testCompany._id, email: 'jane@acme.com' });
  
  let pipeline = await Pipeline.findOne();
  if (!pipeline) {
    pipeline = await Pipeline.create({ name: 'Standard Sales Pipeline', isDefault: true });
  }
  let stage = await PipelineStage.findOne({ pipelineId: pipeline._id });
  if (!stage) {
    stage = await PipelineStage.create({ name: 'Proposal', pipelineId: pipeline._id, probability: 50, order: 1 });
  }

  const testDeal = await Deal.create({
    title: 'Acme Cloud Migration',
    companyId: testCompany._id,
    contactId: testContact._id,
    pipelineId: pipeline._id,
    stageId: stage._id,
    value: 3300,
  });

  const quoteSeq = await getNextSequence('quote', 'Q', 4);
  const quote = await Quote.create({
    quoteNumber: quoteSeq,
    dealId: testDeal._id,
    contactId: testContact._id,
    companyId: testCompany._id,
    lineItems: calc.lineItems,
    subtotal: calc.subtotal,
    discountTotal: calc.discountTotal,
    taxPercent: calc.taxPercent,
    taxAmount: calc.taxAmount,
    total: calc.total,
    status: 'draft',
    validUntil: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    notes: 'Valid for 14 calendar days',
  });

  assert(quote.quoteNumber.startsWith('Q-'), `Quote number properly formatted: ${quote.quoteNumber}`);
  assert(quote.status === 'draft', 'Quote starts in draft status');
  assert(String(quote.dealId) === String(testDeal._id), 'Quote linked to Deal');

  // Status transition to accepted
  quote.status = 'accepted';
  await quote.save();
  assert(quote.status === 'accepted', 'Quote status updated to accepted');

  // -------------------------------------------------------------
  // TEST 6: Quote-to-Invoice Conversion & Snapshot Immunity
  // -------------------------------------------------------------
  console.log('\n--- TEST 6: Quote-to-Invoice Conversion & Snapshot Immunity ---');
  const invoiceSeq = await getNextSequence('invoice', 'INV', 4);
  
  // Create snapshot copy of line items
  const snapshottedItems = quote.lineItems.map((item) => ({
    productId: item.productId,
    name: item.name,
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    discountPercent: item.discountPercent,
    lineTotal: item.lineTotal,
  }));

  const invoice = await Invoice.create({
    invoiceNumber: invoiceSeq,
    quoteId: quote._id,
    dealId: quote.dealId,
    contactId: quote.contactId,
    companyId: quote.companyId,
    lineItems: snapshottedItems,
    subtotal: quote.subtotal,
    discountTotal: quote.discountTotal,
    taxPercent: quote.taxPercent,
    taxAmount: quote.taxAmount,
    total: quote.total,
    status: 'draft',
  });

  quote.invoiceId = invoice._id;
  quote.invoicedAt = new Date();
  await quote.save();

  assert(invoice.invoiceNumber.startsWith('INV-'), `Invoice number properly formatted: ${invoice.invoiceNumber}`);
  assert(String(invoice.quoteId) === String(quote._id), 'Invoice back-references quoteId');
  assert(String(quote.invoiceId) === String(invoice._id), 'Quote tracks invoiceId');

  // Alter product catalog price to test snapshot immunity
  p1.price = 99999;
  await p1.save();

  const freshInv = await Invoice.findById(invoice._id).lean();
  assert(freshInv.lineItems[0].unitPrice === 1500, 'Historical invoice line item unitPrice untouched (1500) after catalog change');
  assert(freshInv.total === 3300, 'Historical invoice total untouched (3300)');

  // -------------------------------------------------------------
  // TEST 7: Manual Payment Recording & Aggregation Recalculation
  // -------------------------------------------------------------
  console.log('\n--- TEST 7: Manual Payments & Status Progression ---');
  // First payment: 1300 partial
  const pay1 = await Payment.create({
    invoiceId: invoice._id,
    amount: 1300,
    method: 'bank_transfer',
    paidAt: new Date(),
    reference: 'WIRE-ACME-01',
  });
  const invAfterPay1 = await recomputeInvoicePayments(invoice._id);
  assert(invAfterPay1.amountPaid === 1300, 'Invoice amountPaid is 1300');
  assert(invAfterPay1.status === 'partially_paid', 'Invoice status is partially_paid');

  // Second payment: 2000 completing
  const pay2 = await Payment.create({
    invoiceId: invoice._id,
    amount: 2000,
    method: 'cheque',
    paidAt: new Date(),
    reference: 'CHK-7788',
  });
  const invAfterPay2 = await recomputeInvoicePayments(invoice._id);
  assert(invAfterPay2.amountPaid === 3300, 'Invoice amountPaid is 3300 (fully paid)');
  assert(invAfterPay2.status === 'paid', 'Invoice status updated to paid');

  // Test payment deletion & aggregation refresh
  await Payment.findByIdAndDelete(pay2._id);
  const invAfterRevert = await recomputeInvoicePayments(invoice._id);
  assert(invAfterRevert.amountPaid === 1300, 'After deleting pay2, fresh aggregation recalculated amountPaid to 1300');
  assert(invAfterRevert.status === 'partially_paid', 'Invoice status reverted to partially_paid');

  // -------------------------------------------------------------
  // TEST 8: Customer 360 Sales Documents Query
  // -------------------------------------------------------------
  console.log('\n--- TEST 8: Customer 360 Sales Documents Query ---');
  const contactQuotes = await Quote.find({ contactId: testContact._id }).lean();
  const contactInvoices = await Invoice.find({ contactId: testContact._id }).lean();
  const companyInvoices = await Invoice.find({ companyId: testCompany._id }).lean();

  assert(contactQuotes.length >= 1, `Found ${contactQuotes.length} quotes for Contact 360`);
  assert(contactInvoices.length >= 1, `Found ${contactInvoices.length} invoices for Contact 360`);
  assert(companyInvoices.length >= 1, `Found ${companyInvoices.length} invoices for Company 360`);

  // -------------------------------------------------------------
  // TEST 9: Cleanup
  // -------------------------------------------------------------
  console.log('\n--- TEST 9: Cleanup ---');
  await Payment.deleteMany({ invoiceId: invoice._id });
  await Invoice.findByIdAndDelete(invoice._id);
  await Quote.findByIdAndDelete(quote._id);
  await Deal.findByIdAndDelete(testDeal._id);
  await Contact.findByIdAndDelete(testContact._id);
  await Company.findByIdAndDelete(testCompany._id);
  await Product.deleteMany({ _id: { $in: [p1._id, pNoSku1._id, pNoSku2._id] } });
  const createdCounterKeys = ['quote', 'invoice'].filter((k) => !preCounterKeys.has(k));
  if (createdCounterKeys.length > 0) {
    await Counter.deleteMany({ key: { $in: createdCounterKeys } });
  }
  console.log('  ✓ Test fixtures cleaned up successfully');

  await mongoose.disconnect();

  console.log('\n======================================================');
  console.log(`PHASE 7 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Phase 7 Test execution error:', err);
  process.exit(1);
});
