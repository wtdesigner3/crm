import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectDB } from '../src/app/lib/config.js';
import Lead from '../src/models/Lead.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import User from '../src/models/User.js';
import { getAllPermissionKeys } from '../src/lib/permissions.js';
import { validateLeadInput } from '../src/lib/validation.js';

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

async function runGroupBTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 2: GROUP B (LEADS & CONVERSION) VERIFICATION');
  console.log('======================================================\n');

  try {
    await connectDB();
    await assertTestDatabase({ baseUrl: TEST_BASE_URL, requireHttpServer: true });

    // 1. Permission Registry
    console.log('--- TEST 1: Leads Permissions Registry ---');
    const allKeys = getAllPermissionKeys();
    assert(allKeys.includes('leads.view'), 'Has leads.view');
    assert(allKeys.includes('leads.create'), 'Has leads.create');
    assert(allKeys.includes('leads.edit'), 'Has leads.edit');
    assert(allKeys.includes('leads.delete'), 'Has leads.delete');
    assert(allKeys.includes('leads.convert'), 'Has leads.convert');

    // 2. Input Validation
    console.log('\n--- TEST 2: Lead Input Validation ---');
    assert(!validateLeadInput({ name: '' }).isValid, 'Rejects empty lead name');
    assert(validateLeadInput({ name: 'Valid Lead', email: 'lead@test.com' }).isValid, 'Accepts valid lead');

    // 3. Lead Creation & Status
    console.log('\n--- TEST 3: Lead Creation & Statuses ---');
    const adminUser = await User.findOne({ email: 'admin@crm.com' });
    const lead = await Lead.create({
      name: 'Dwight Schrute',
      email: 'dwight@beets.com',
      phone: '+1 555 444 3322',
      companyName: 'Schrute Farms',
      source: 'website',
      status: 'qualified',
      notes: 'Interested in bulk paper and agritourism solutions.',
      ownerId: adminUser?._id,
    });

    assert(Boolean(lead._id), 'Lead created in MongoDB with ObjectId');
    assert(lead.status === 'qualified', 'Lead status saved as plain string qualified');

    // 4. Lead Conversion Logic (Tests Real Live HTTP Endpoint)
    console.log('\n--- TEST 4: Lead Atomic Conversion via Live HTTP API ---');

    const adminToken = jwt.sign(
      { id: adminUser._id.toString(), userId: adminUser._id.toString(), email: adminUser.email, role: 'admin' },
      process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
      { expiresIn: '1h' }
    );

    const authHeaders = {
      'Content-Type': 'application/json',
      Cookie: `crm_token=${adminToken}`,
    };

    // Convert Lead 1 via Real API
    const res1 = await fetch(`${TEST_BASE_URL}/api/leads/${lead._id.toString()}/convert`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ createDeal: true, dealTitle: `${lead.name} Deal`, dealValue: 15000 }),
    });
    const data1 = await res1.json();
    assert(res1.status === 200, 'Lead 1 successfully converted via HTTP API');
    assert(Boolean(data1.company?._id), 'Company resolved / created for lead conversion');
    assert(Boolean(data1.contact?._id), 'Contact created from lead');
    assert(data1.contact.companyId === data1.company._id, 'Contact linked to Company');
    assert(Boolean(data1.deal?._id), 'Deal created with link to Contact and Company');

    // Create Lead 2 with messy name: "  schrute   farms.  "
    const lead2 = await Lead.create({
      name: 'Mose Schrute',
      email: 'mose@schrute.local',
      companyName: '  schrute   farms.  ',
      source: 'referral',
      status: 'qualified',
      ownerId: adminUser?._id,
    });

    // Convert Lead 2 via Real API
    const res2 = await fetch(`${TEST_BASE_URL}/api/leads/${lead2._id.toString()}/convert`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ createDeal: false }),
    });
    const data2 = await res2.json();
    assert(res2.status === 200, 'Lead 2 successfully converted via HTTP API');
    assert(Boolean(data2.company?._id), 'Case, whitespace, and punctuation varied name matched existing company');
    assert(data2.company._id === data1.company._id, 'Matched exact same company without creating duplicate');
    assert(data2.contact.companyId === data1.company._id, 'Lead 2 contact linked to same canonical Company');

    // Verify raw MongoDB document counts
    const schruteCompanies = await Company.find({ name: /schrute/i });
    assert(schruteCompanies.length === 1, 'Exactly 1 Company document exists in MongoDB (0 duplicates)');

    // Verify Lead status updates in database
    const updatedLead1 = await Lead.findById(lead._id);
    const updatedLead2 = await Lead.findById(lead2._id);
    assert(updatedLead1.status === 'converted', 'Lead 1 status updated to converted');
    assert(updatedLead2.status === 'converted', 'Lead 2 status updated to converted');
    assert(Boolean(updatedLead1.convertedContactId), 'Lead 1 links convertedContactId');
    assert(Boolean(updatedLead1.convertedDealId), 'Lead 1 links convertedDealId');

    // 5. Cleanup Test Records
    console.log('\n--- TEST 5: Cleanup ---');
    await Lead.findByIdAndDelete(lead._id);
    await Lead.findByIdAndDelete(lead2._id);
    await Contact.findByIdAndDelete(data1.contact._id);
    await Contact.findByIdAndDelete(data2.contact._id);
    await Company.findByIdAndDelete(data1.company._id);
    if (data1.deal?._id) await Deal.findByIdAndDelete(data1.deal._id);
    assert(true, 'Test records cleaned up');

  } catch (err) {
    console.error('Test error:', err);
    failed++;
  }

  console.log('\n======================================================');
  console.log(`GROUP B TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runGroupBTests();
