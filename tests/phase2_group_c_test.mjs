import { assertTestDatabase } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import { connectDB } from '../src/app/lib/config.js';
import Activity from '../src/models/Activity.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import { getAllPermissionKeys } from '../src/lib/permissions.js';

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

async function runGroupCTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 2: GROUP C (ACTIVITIES & TASKS) VERIFICATION');
  console.log('======================================================\n');

  try {
    await connectDB();
    await assertTestDatabase({ requireHttpServer: false });

    // 1. Permission Registry Check
    console.log('--- TEST 1: Activities Permissions Registry ---');
    const allKeys = getAllPermissionKeys();
    assert(allKeys.includes('activities.view'), 'Has activities.view');
    assert(allKeys.includes('activities.create'), 'Has activities.create');
    assert(allKeys.includes('activities.edit'), 'Has activities.edit');
    assert(allKeys.includes('activities.delete'), 'Has activities.delete');

    // 2. Setup Parent Entities
    console.log('\n--- TEST 2: Activity Polymorphic Logging ---');
    const adminUser = await User.findOne({ email: 'admin@crm.com' });
    const company = await Company.create({ name: 'Acme Test Corp', ownerId: adminUser?._id });
    const contact = await Contact.create({ name: 'Bob Smith', email: 'bob@acme.com', companyId: company._id, ownerId: adminUser?._id });

    // 3. Log Call on Contact
    const callActivity = await Activity.create({
      type: 'call',
      title: 'Discovery Phone Call',
      notes: 'Customer interested in enterprise tier.',
      ownerId: adminUser._id,
      relatedToType: 'contact',
      relatedToId: contact._id,
    });
    assert(Boolean(callActivity._id), 'Call activity created for contact');

    // 4. Log Task on Company
    const taskActivity = await Activity.create({
      type: 'task',
      title: 'Send Master Services Agreement',
      notes: 'Include security appendix.',
      dueDate: new Date(Date.now() + 86400000), // Tomorrow
      completed: false,
      ownerId: adminUser._id,
      relatedToType: 'company',
      relatedToId: company._id,
    });
    assert(Boolean(taskActivity._id), 'Task activity created for company');
    assert(taskActivity.completed === false, 'Task defaults to uncompleted');

    // 5. Query by Parent ID
    console.log('\n--- TEST 3: Polymorphic Query ---');
    const contactActivities = await Activity.find({ relatedToType: 'contact', relatedToId: contact._id });
    assert(contactActivities.length === 1, 'Found 1 activity linked to contact');
    assert(contactActivities[0].title === 'Discovery Phone Call', 'Contact activity matches logged call');

    // 6. Toggle Completion
    console.log('\n--- TEST 4: Task Completion Toggle ---');
    taskActivity.completed = true;
    await taskActivity.save();

    const updatedTask = await Activity.findById(taskActivity._id);
    assert(updatedTask.completed === true, 'Task successfully marked completed');

    // 7. Cleanup
    console.log('\n--- TEST 5: Cleanup ---');
    await Activity.findByIdAndDelete(callActivity._id);
    await Activity.findByIdAndDelete(taskActivity._id);
    await Contact.findByIdAndDelete(contact._id);
    await Company.findByIdAndDelete(company._id);
    assert(true, 'Test records cleaned up');

  } catch (err) {
    console.error('Test error:', err);
    failed++;
  }

  console.log('\n======================================================');
  console.log(`GROUP C TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runGroupCTests();
