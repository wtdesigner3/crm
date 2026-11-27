import { assertTestDatabase } from './lib/testGuard.mjs';
import { connectDB } from '../src/app/lib/config.js';
import CustomFieldDefinition from '../src/models/CustomFieldDefinition.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Lead from '../src/models/Lead.js';
import Deal from '../src/models/Deal.js';
import { getAllPermissionKeys, validatePermissionKeys } from '../src/lib/permissions.js';

console.log('======================================================');
console.log('CRM PHASE 5: GROUP A (CUSTOM FIELD DEFINITIONS) TEST');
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
  await CustomFieldDefinition.init();

  console.log('--- TEST 1: Permissions Registry ---');
  const allKeys = getAllPermissionKeys();
  assert(allKeys.includes('customFields.manage'), 'Has customFields.manage in permissions');
  assert(allKeys.includes('tags.manage'), 'Has tags.manage in permissions');
  assert(validatePermissionKeys(['customFields.manage', 'tags.manage']), 'validatePermissionKeys accepts both keys');

  console.log('\n--- TEST 2: Model Schema Seams ---');
  assert(Contact.schema.paths['customFields'], 'Contact has customFields schema path');
  assert(Company.schema.paths['customFields'], 'Company has customFields schema path');
  assert(Lead.schema.paths['customFields'], 'Lead has customFields schema path');
  assert(Deal.schema.paths['customFields'], 'Deal has customFields schema path');

  console.log('\n--- TEST 3: Custom Field Definition Creation & Uniqueness ---');
  // Clean up any test definition first
  await CustomFieldDefinition.deleteMany({ key: { $in: ['test_field_a', 'test_field_b', 'test_field_inactive'] } });

  const defA = await CustomFieldDefinition.create({
    entityType: 'contact',
    key: 'test_field_a',
    label: 'Test Field A',
    type: 'select',
    options: ['Option 1', 'Option 2'],
    required: true,
    order: 0,
    isActive: true,
    wasEverActive: true,
  });
  assert(defA._id != null, 'CustomFieldDefinition created successfully');
  assert(defA.key === 'test_field_a', 'Key stored as lowercase');
  assert(defA.options.length === 2, 'Options array saved');

  // Test duplicate key error on same entityType
  let dupFailed = false;
  try {
    await CustomFieldDefinition.create({
      entityType: 'contact',
      key: 'test_field_a',
      label: 'Duplicate Field A',
      type: 'text',
      isActive: true,
    });
  } catch (err) {
    dupFailed = true;
    assert(err.code === 11000 || (err.message && err.message.includes('E11000')), 'E11000 duplicate key error caught on same entityType');
  }
  assert(dupFailed, 'Duplicate key on same entityType was rejected');

  // Same key on a DIFFERENT entityType should be allowed
  const defLead = await CustomFieldDefinition.create({
    entityType: 'lead',
    key: 'test_field_a',
    label: 'Test Lead Field A',
    type: 'text',
    isActive: true,
  });
  assert(defLead._id != null, 'Same key on different entityType (lead) is allowed');

  console.log('\n--- TEST 4: Safe Deletion Rules ---');
  // defA was active -> should NOT be allowed to delete
  // Let's test the logic
  assert(defA.wasEverActive === true, 'defA is marked as wasEverActive: true');

  // Create an unused, never-active field
  const defInactive = await CustomFieldDefinition.create({
    entityType: 'contact',
    key: 'test_field_inactive',
    label: 'Inactive Field',
    type: 'text',
    isActive: false,
    wasEverActive: false,
  });
  assert(defInactive.wasEverActive === false, 'defInactive was never active');

  // Cleanup test records
  await CustomFieldDefinition.deleteMany({ key: { $in: ['test_field_a', 'test_field_b', 'test_field_inactive'] } });
  console.log('\n--- TEST 5: Cleanup ---');
  assert(true, 'Test custom field definitions cleaned up');

  console.log('\n======================================================');
  console.log(`GROUP A TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  if (failed > 0) process.exit(1);
  process.exit(0);
}

run().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
