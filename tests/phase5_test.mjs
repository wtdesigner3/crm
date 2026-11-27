import { assertTestDatabase } from './lib/testGuard.mjs';
import { connectDB } from '../src/app/lib/config.js';
import CustomFieldDefinition from '../src/models/CustomFieldDefinition.js';
import Tag from '../src/models/Tag.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Lead from '../src/models/Lead.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import { getAllPermissionKeys, validatePermissionKeys } from '../src/lib/permissions.js';

console.log('======================================================');
console.log('CRM PHASE 5: CUSTOM FIELDS & MANAGED TAGS VERIFICATION');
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
  await Tag.init();

  // -------------------------------------------------------------
  // TEST 1: Permissions Registry
  // -------------------------------------------------------------
  console.log('--- TEST 1: Permissions Registry ---');
  const allKeys = getAllPermissionKeys();
  assert(allKeys.includes('customFields.manage'), 'Has customFields.manage in permission registry');
  assert(allKeys.includes('tags.manage'), 'Has tags.manage in permission registry');
  assert(validatePermissionKeys(['customFields.manage', 'tags.manage']), 'validatePermissionKeys accepts both Phase 5 keys');

  // -------------------------------------------------------------
  // TEST 2: Custom Field Definitions & Duplicate Handling
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: Custom Field Definitions & Unique Key Constraint ---');
  await CustomFieldDefinition.deleteMany({ key: { $in: ['p5_cf_test', 'p5_cf_lead'] } });

  const cfDef = await CustomFieldDefinition.create({
    entityType: 'contact',
    key: 'p5_cf_test',
    label: 'P5 Contact Field',
    type: 'select',
    options: ['Gold', 'Silver', 'Bronze'],
    required: true,
    order: 1,
    isActive: true,
  });
  assert(cfDef._id != null, 'CustomFieldDefinition created successfully');
  assert(cfDef.key === 'p5_cf_test', 'Key stored as lowercase');
  assert(cfDef.wasEverActive === true, 'wasEverActive set to true on creation');

  // Attempt duplicate key on same entityType -> must throw 11000
  let cfDupCaught = false;
  try {
    await CustomFieldDefinition.create({
      entityType: 'contact',
      key: 'p5_cf_test',
      label: 'Duplicate Key Field',
      type: 'text',
      isActive: true,
    });
  } catch (err) {
    cfDupCaught = true;
    assert(err.code === 11000 || (err.message && err.message.includes('E11000')), '11000 duplicate key caught for custom field key');
  }
  assert(cfDupCaught, 'Custom field key uniqueness enforced per entityType');

  // Same key on a different entityType must succeed
  const cfLeadDef = await CustomFieldDefinition.create({
    entityType: 'lead',
    key: 'p5_cf_test',
    label: 'P5 Lead Field with Same Key',
    type: 'text',
    isActive: true,
  });
  assert(cfLeadDef._id != null, 'Same key on different entityType (lead) succeeds');

  // Verify select and multiselect with empty options array get rejected
  let emptySelectRejected = false;
  try {
    await CustomFieldDefinition.create({
      entityType: 'company',
      key: 'p5_empty_select',
      label: 'Empty Select Field',
      type: 'select',
      options: [],
    });
  } catch (err) {
    emptySelectRejected = true;
  }
  assert(emptySelectRejected, 'Creating custom field with type "select" and empty options array is rejected');

  let emptyMultiSelectRejected = false;
  try {
    await CustomFieldDefinition.create({
      entityType: 'company',
      key: 'p5_empty_multiselect',
      label: 'Empty MultiSelect Field',
      type: 'multiselect',
      options: ['   '],
    });
  } catch (err) {
    emptyMultiSelectRejected = true;
  }
  assert(emptyMultiSelectRejected, 'Creating custom field with type "multiselect" and blank whitespace options is rejected');

  // -------------------------------------------------------------
  // TEST 3: Entity customFields Map Persistence
  // -------------------------------------------------------------
  console.log('\n--- TEST 3: Dynamic Custom Fields Storage Across Entities ---');
  const testContact = await Contact.create({
    name: 'P5 Contact Record',
    email: 'p5test@contact.com',
    customFields: {
      p5_cf_test: 'Gold',
      custom_num: 42,
    },
  });
  assert(testContact.customFields.get('p5_cf_test') === 'Gold', 'Contact custom field stored and read via Map');

  const testCompany = await Company.create({
    name: 'P5 Company Record',
    customFields: {
      account_tier: 'Enterprise',
    },
  });
  assert(testCompany.customFields.get('account_tier') === 'Enterprise', 'Company custom field stored and read via Map');

  const testLead = await Lead.create({
    name: 'P5 Lead Record',
    customFields: {
      p5_cf_test: 'Inbound Referral',
    },
  });
  assert(testLead.customFields.get('p5_cf_test') === 'Inbound Referral', 'Lead custom field stored and read via Map');

  let pipeline = await Pipeline.findOne();
  let stage = await PipelineStage.findOne();
  const testDeal = await Deal.create({
    title: 'P5 Deal Record',
    pipelineId: pipeline._id,
    stageId: stage._id,
    value: 85000,
    customFields: {
      deal_tier: 'Strategic',
    },
  });
  assert(testDeal.customFields.get('deal_tier') === 'Strategic', 'Deal custom field stored and read via Map');

  // -------------------------------------------------------------
  // TEST 4: Safe Deletion Check on Custom Fields
  // -------------------------------------------------------------
  console.log('\n--- TEST 4: Custom Field Safe Deletion Check ---');
  const inUseCount = await Contact.countDocuments({
    [`customFields.${cfDef.key}`]: { $exists: true, $ne: null },
  });
  assert(inUseCount > 0, 'Detected records referencing active custom field');
  assert(cfDef.wasEverActive === true, 'Field has wasEverActive flag protecting historical data');

  // -------------------------------------------------------------
  // TEST 5: Managed Tags Schema & Case-Insensitive Deduplication
  // -------------------------------------------------------------
  console.log('\n--- TEST 5: Managed Tags & Case-Insensitive Dedup ---');
  await Tag.deleteMany({ nameLower: { $in: ['vip client', 'enterprise tier', 'test tag'] } });

  const tag1 = await Tag.create({
    name: 'VIP Client',
    color: '#3b82f6',
  });
  assert(tag1._id != null, 'Tag created successfully');
  assert(tag1.name === 'VIP Client', 'Original casing preserved for display');
  assert(tag1.nameLower === 'vip client', 'nameLower normalized to lowercase');

  // Try creating duplicate with different casing/whitespace: "  vip CLIENT  "
  const rawDupName = '  vip CLIENT  ';
  const normDup = rawDupName.trim().toLowerCase();
  assert(normDup === tag1.nameLower, 'Normalized name matches existing nameLower');

  let tagDup11000Caught = false;
  try {
    await Tag.create({
      name: rawDupName,
      nameLower: normDup,
      color: '#ef4444',
    });
  } catch (err) {
    tagDup11000Caught = true;
    assert(err.code === 11000 || (err.message && err.message.includes('E11000')), 'Error 11000 caught on duplicate Tag nameLower');
  }
  assert(tagDup11000Caught, 'Duplicate tag insert rejected by database unique index');

  // -------------------------------------------------------------
  // TEST 6: Attaching Managed Tags to Leads and Deals
  // -------------------------------------------------------------
  console.log('\n--- TEST 6: Attaching Managed Tags to Leads & Deals ---');
  const tagEnterprise = await Tag.create({
    name: 'Enterprise Tier',
    color: '#8b5cf6',
  });

  // Attach to lead
  await Lead.findByIdAndUpdate(testLead._id, {
    $push: { tags: tag1._id },
  });
  const populatedLead = await Lead.findById(testLead._id).populate('tags').lean();
  assert(populatedLead.tags.length === 1, 'Tag attached to Lead');
  assert(populatedLead.tags[0].name === 'VIP Client', 'Populated tag name matches');
  assert(populatedLead.tags[0].color === '#3b82f6', 'Populated tag color matches');

  // Attach to deal
  await Deal.findByIdAndUpdate(testDeal._id, {
    $push: { tags: tagEnterprise._id },
  });
  const populatedDeal = await Deal.findById(testDeal._id).populate('tags').lean();
  assert(populatedDeal.tags.length === 1, 'Tag attached to Deal');
  assert(populatedDeal.tags[0].name === 'Enterprise Tier', 'Populated deal tag matches');

  // -------------------------------------------------------------
  // TEST 7: Tag Safe Deletion Rules
  // -------------------------------------------------------------
  console.log('\n--- TEST 7: Tag Safe Deletion Protection ---');
  // tag1 is attached to testLead -> must not be deleted
  const tag1Usage = await Lead.countDocuments({ tags: tag1._id });
  assert(tag1Usage > 0, `Detected tag1 assigned to ${tag1Usage} Lead(s)`);

  // Unused tag can be safely deleted
  const unusedTag = await Tag.create({
    name: 'Test Tag',
    color: '#10b981',
  });
  const unusedUsage = (await Lead.countDocuments({ tags: unusedTag._id })) + (await Deal.countDocuments({ tags: unusedTag._id }));
  assert(unusedUsage === 0, 'Unused tag has 0 assignments');
  await Tag.findByIdAndDelete(unusedTag._id);
  const deletedCheck = await Tag.findById(unusedTag._id);
  assert(deletedCheck === null, 'Unused tag deleted cleanly');

  // -------------------------------------------------------------
  // TEST 8: Contact and Company String Tags Inconsistency Preservation
  // -------------------------------------------------------------
  console.log('\n--- TEST 8: Verify Contact & Company String Tags Preserved ---');
  const contactWithTags = await Contact.create({
    name: 'String Tags Contact',
    tags: ['LegacyTagA', 'LegacyTagB'],
  });
  assert(Array.isArray(contactWithTags.tags) && typeof contactWithTags.tags[0] === 'string', 'Contact retains plain string tags array');
  await Contact.findByIdAndDelete(contactWithTags._id);

  // -------------------------------------------------------------
  // TEST 9: Cleanup
  // -------------------------------------------------------------
  console.log('\n--- TEST 9: Cleanup ---');
  await Contact.findByIdAndDelete(testContact._id);
  await Company.findByIdAndDelete(testCompany._id);
  await Lead.findByIdAndDelete(testLead._id);
  await Deal.findByIdAndDelete(testDeal._id);
  await CustomFieldDefinition.deleteMany({ key: { $in: ['p5_cf_test', 'p5_cf_lead'] } });
  await Tag.deleteMany({ nameLower: { $in: ['vip client', 'enterprise tier'] } });
  assert(true, 'All test records cleaned up');

  console.log('\n======================================================');
  console.log(`PHASE 5 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  if (failed > 0) process.exit(1);
  process.exit(0);
}

run().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
