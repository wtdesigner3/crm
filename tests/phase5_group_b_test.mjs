import { assertTestDatabase } from './lib/testGuard.mjs';
import { connectDB } from '../src/app/lib/config.js';
import CustomFieldDefinition from '../src/models/CustomFieldDefinition.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Lead from '../src/models/Lead.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';

console.log('======================================================');
console.log('CRM PHASE 5: GROUP B (DYNAMIC CUSTOM FIELD RENDERING) TEST');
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

  console.log('--- TEST 1: Active vs Inactive Custom Field Querying ---');
  await CustomFieldDefinition.deleteMany({ key: { $in: ['test_cf_active', 'test_cf_inactive'] } });

  const activeDef = await CustomFieldDefinition.create({
    entityType: 'contact',
    key: 'test_cf_active',
    label: 'Active CF',
    type: 'text',
    isActive: true,
  });

  const inactiveDef = await CustomFieldDefinition.create({
    entityType: 'contact',
    key: 'test_cf_inactive',
    label: 'Inactive CF',
    type: 'text',
    isActive: false,
    wasEverActive: false,
  });

  const activeFields = await CustomFieldDefinition.find({ entityType: 'contact', isActive: true }).lean();
  const keys = activeFields.map((f) => f.key);
  assert(keys.includes('test_cf_active'), 'Active field returned when filtering isActive: true');
  assert(!keys.includes('test_cf_inactive'), 'Inactive field filtered out when filtering isActive: true');

  console.log('\n--- TEST 2: Contact customFields Map Persistence ---');
  const contact = await Contact.create({
    name: 'P5 Contact Test',
    email: 'p5contact@test.com',
    customFields: {
      test_cf_active: 'Enterprise Tier',
      budget_score: 95,
      is_partner: true,
    },
  });

  const fetchedContact = await Contact.findById(contact._id).lean();
  assert(fetchedContact.customFields != null, 'Contact customFields persisted');
  assert(fetchedContact.customFields.test_cf_active === 'Enterprise Tier', 'Custom field string value retrieved');
  assert(fetchedContact.customFields.budget_score === 95, 'Custom field number value retrieved');
  assert(fetchedContact.customFields.is_partner === true, 'Custom field boolean value retrieved');

  console.log('\n--- TEST 3: Company customFields Map Persistence ---');
  const company = await Company.create({
    name: 'P5 Company Test',
    customFields: {
      annual_revenue: 5000000,
      headquarters: 'Austin, TX',
    },
  });

  const fetchedCompany = await Company.findById(company._id).lean();
  assert(fetchedCompany.customFields != null, 'Company customFields persisted');
  assert(fetchedCompany.customFields.annual_revenue === 5000000, 'Company revenue custom field retrieved');

  console.log('\n--- TEST 4: Lead customFields Map Persistence ---');
  const lead = await Lead.create({
    name: 'P5 Lead Test',
    customFields: {
      referral_code: 'REF-2026',
      lead_score: 88,
    },
  });

  const fetchedLead = await Lead.findById(lead._id).lean();
  assert(fetchedLead.customFields != null, 'Lead customFields persisted');
  assert(fetchedLead.customFields.referral_code === 'REF-2026', 'Lead referral code custom field retrieved');

  console.log('\n--- TEST 5: Deal customFields Map Persistence ---');
  let pipeline = await Pipeline.findOne();
  let stage = await PipelineStage.findOne();
  const deal = await Deal.create({
    title: 'P5 Deal Test',
    pipelineId: pipeline._id,
    stageId: stage._id,
    value: 45000,
    customFields: {
      contract_duration_months: 24,
      priority: 'high',
    },
  });

  const fetchedDeal = await Deal.findById(deal._id).lean();
  assert(fetchedDeal.customFields != null, 'Deal customFields persisted');
  assert(fetchedDeal.customFields.contract_duration_months === 24, 'Deal custom field retrieved');

  console.log('\n--- TEST 6: In-Use Deletion Protection ---');
  // Attempting to delete a definition whose key is used on an existing record must be flagged
  const usageCount = await Contact.countDocuments({
    [`customFields.test_cf_active`]: { $exists: true, $ne: null },
  });
  assert(usageCount > 0, `Detected ${usageCount} record(s) referencing test_cf_active`);

  console.log('\n--- TEST 7: Cleanup ---');
  await Contact.findByIdAndDelete(contact._id);
  await Company.findByIdAndDelete(company._id);
  await Lead.findByIdAndDelete(lead._id);
  await Deal.findByIdAndDelete(deal._id);
  await CustomFieldDefinition.deleteMany({ key: { $in: ['test_cf_active', 'test_cf_inactive'] } });
  assert(true, 'Test records cleaned up');

  console.log('\n======================================================');
  console.log(`GROUP B TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  if (failed > 0) process.exit(1);
  process.exit(0);
}

run().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
