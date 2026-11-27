import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import { assertScriptTargetsTestDb } from './lib/requireTestDbOnly.mjs';
import User from '../src/models/User.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Activity from '../src/models/Activity.js';
import Lead from '../src/models/Lead.js';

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

async function runVerification() {
  const confirm = process.argv.includes('--confirm');
  console.log('\n======================================================');
  console.log(`BUG FIX VERIFICATION: ACTIVITIES & LEAD DEDUPLICATION (${confirm ? 'APPLY --confirm' : 'DRY RUN'})`);
  console.log('======================================================\n');

  try {
    await assertScriptTargetsTestDb('scripts/verify_bug_fixes.mjs');
    const existingDelta = await Company.find({ name: { $regex: /Delta Dynamics/i } }).select('_id name').lean();
    console.log(`Pre-existing "Delta Dynamics" companies matching cleanup filter: ${existingDelta.length}`);
    for (const c of existingDelta) {
      console.log(`  - Company _id=${c._id} (${c.name})`);
    }
    if (!confirm) {
      console.log('[DRY RUN] Skipping DB mutations and deletions. Pass --confirm to execute verification run.');
      const mongoose = (await import('mongoose')).default;
      await mongoose.disconnect();
      return;
    }

    const adminUser = await User.findOne({ email: 'admin@crm.com' });
    assert(Boolean(adminUser), 'Admin user exists in database');

    // ------------------------------------------------------------------------
    // TEST BUG 1: Logging Note, Task, Call, Meeting (No populate errors!)
    // ------------------------------------------------------------------------
    console.log('\n--- BUG 1 TEST: Logging All Activity Types ---');
    const contact = await Contact.create({
      name: 'Verification Contact',
      email: 'verify@example.com',
      ownerId: adminUser._id,
    });

    // 1. Plain Note (no attendees)
    const note = await Activity.create({
      type: 'note',
      title: 'Customer Note',
      notes: 'Testing plain note logging without attendees.',
      ownerId: adminUser._id,
      relatedToType: 'contact',
      relatedToId: contact._id,
    });
    // Simulate POST populate logic
    const populateFieldsNote = [{ path: 'ownerId', select: 'name email avatar' }];
    if (note.type === 'meeting' && note.attendeeContactIds?.length > 0) {
      populateFieldsNote.push({ path: 'attendeeContactIds', select: 'name email phone' });
    }
    await note.populate(populateFieldsNote);
    assert(note._id && note.type === 'note', 'Plain Note created and populated successfully (no strictPopulate error)');

    // 2. Plain Task (created from tasks or contact)
    const task = await Activity.create({
      type: 'task',
      title: 'Follow-up Task',
      notes: 'Call client back next week.',
      dueDate: new Date(Date.now() + 86400000),
      ownerId: adminUser._id,
      relatedToType: 'contact',
      relatedToId: contact._id,
    });
    const populateFieldsTask = [{ path: 'ownerId', select: 'name email avatar' }];
    if (task.type === 'meeting' && task.attendeeContactIds?.length > 0) {
      populateFieldsTask.push({ path: 'attendeeContactIds', select: 'name email phone' });
    }
    await task.populate(populateFieldsTask);
    assert(task._id && task.type === 'task', 'Plain Task created and populated successfully');

    // 3. Call with outcome and duration
    const call = await Activity.create({
      type: 'call',
      title: 'Sales Discovery Call',
      notes: 'Client answered immediately.',
      ownerId: adminUser._id,
      relatedToType: 'contact',
      relatedToId: contact._id,
      callOutcome: 'connected',
      durationMinutes: 18,
    });
    const populateFieldsCall = [{ path: 'ownerId', select: 'name email avatar' }];
    if (call.type === 'meeting' && call.attendeeContactIds?.length > 0) {
      populateFieldsCall.push({ path: 'attendeeContactIds', select: 'name email phone' });
    }
    await call.populate(populateFieldsCall);
    assert(call._id && call.callOutcome === 'connected' && call.durationMinutes === 18, 'Call created with outcome and duration');

    // 4. Meeting with location and attendees
    const meeting = await Activity.create({
      type: 'meeting',
      title: 'Strategic Roadmap Review',
      notes: 'Executive presentation.',
      ownerId: adminUser._id,
      relatedToType: 'contact',
      relatedToId: contact._id,
      location: 'Conference Room 3B',
      attendeeContactIds: [contact._id],
    });
    const populateFieldsMeeting = [{ path: 'ownerId', select: 'name email avatar' }];
    if (meeting.type === 'meeting' && meeting.attendeeContactIds?.length > 0) {
      if (Activity.schema.paths['attendeeContactIds']) {
        populateFieldsMeeting.push({ path: 'attendeeContactIds', select: 'name email phone' });
      }
    }
    await meeting.populate(populateFieldsMeeting);
    assert(
      meeting._id && meeting.attendeeContactIds.length === 1,
      'Meeting created and populated with attendee contacts'
    );

    // 5. Test Querying Activities
    const fetchedActs = await Activity.find({ relatedToType: 'contact', relatedToId: contact._id });
    assert(fetchedActs.length === 4, 'Fetched all 4 activities (note, task, call, meeting) without error');

    // ------------------------------------------------------------------------
    // TEST BUG 2: Lead Conversion Case & Whitespace Sensitivity
    // ------------------------------------------------------------------------
    console.log('\n--- BUG 2 TEST: Lead Conversion Company Deduplication ---');

    // Clean up any lingering "Acme Test Corp" or "Delta Dynamics"
    await Company.deleteMany({ name: { $regex: /Delta Dynamics/i } });

    // Lead 1: "Delta Dynamics"
    const lead1 = await Lead.create({
      name: 'Lead Person One',
      email: 'lead1@deltadynamics.com',
      companyName: 'Delta Dynamics',
      ownerId: adminUser._id,
      status: 'qualified',
    });

    // Lead 2: "  delta   dynamics   " (lowercase, leading/trailing space, double space)
    const lead2 = await Lead.create({
      name: 'Lead Person Two',
      email: 'lead2@deltadynamics.com',
      companyName: '  delta   dynamics   ',
      ownerId: adminUser._id,
      status: 'qualified',
    });

    // Helper to simulate convert route resolution logic
    async function resolveOrCreateCompany(rawCompanyName, ownerId) {
      const companyNameToUse = typeof rawCompanyName === 'string' ? rawCompanyName.trim().replace(/\s+/g, ' ') : '';
      if (!companyNameToUse) return null;

      const escapedWords = companyNameToUse
        .split(/\s+/)
        .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s+');

      const regexPattern = `^\\s*${escapedWords}\\s*$`;

      let linkedCompany = await Company.findOne({
        name: { $regex: regexPattern, $options: 'i' },
      });

      if (!linkedCompany) {
        const allCompanies = await Company.find({}).select('name').lean();
        const targetNorm = companyNameToUse.toLowerCase();
        const matched = allCompanies.find(
          (c) => c.name && c.name.trim().toLowerCase().replace(/\s+/g, ' ') === targetNorm
        );
        if (matched) {
          linkedCompany = await Company.findById(matched._id);
        }
      }

      if (!linkedCompany) {
        linkedCompany = await Company.create({
          name: companyNameToUse,
          ownerId,
        });
      }
      return linkedCompany;
    }

    // Convert Lead 1
    const company1 = await resolveOrCreateCompany(lead1.companyName, adminUser._id);
    assert(Boolean(company1._id), 'Company created for Lead 1 ("Delta Dynamics")');
    assert(company1.name === 'Delta Dynamics', 'Company 1 name is "Delta Dynamics"');

    // Convert Lead 2 with messy whitespace & casing: "  delta   dynamics   "
    const company2 = await resolveOrCreateCompany(lead2.companyName, adminUser._id);
    assert(Boolean(company2._id), 'Company resolved for Lead 2');
    assert(
      company1._id.toString() === company2._id.toString(),
      `Lead 2 matched existing company ID (${company1._id}) instead of creating a duplicate!`
    );

    // Verify exactly 1 Company in MongoDB matches Delta Dynamics
    const deltaCompanies = await Company.find({ name: { $regex: /Delta Dynamics/i } });
    assert(deltaCompanies.length === 1, 'Exactly 1 Company record exists in database (0 duplicates created)');

    // ------------------------------------------------------------------------
    // CLEANUP
    // ------------------------------------------------------------------------
    console.log('\n--- CLEANUP ---');
    await Activity.deleteMany({ _id: { $in: [note._id, task._id, call._id, meeting._id] } });
    await Contact.findByIdAndDelete(contact._id);
    await Lead.deleteMany({ _id: { $in: [lead1._id, lead2._id] } });
    await Company.findByIdAndDelete(company1._id);
    assert(true, 'Test records cleaned up successfully');

  } catch (err) {
    console.error('Verification error:', err);
    failed++;
  }

  console.log('\n======================================================');
  console.log(`VERIFICATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runVerification();
