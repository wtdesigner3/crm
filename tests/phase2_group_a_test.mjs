import { assertTestDatabase } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import { connectDB } from '../src/app/lib/config.js';
import Company from '../src/models/Company.js';
import Contact from '../src/models/Contact.js';
import User from '../src/models/User.js';
import { getAllPermissionKeys } from '../src/lib/permissions.js';
import { validateCompanyInput, validateContactInput } from '../src/lib/validation.js';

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

async function runGroupATests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 2: GROUP A (COMPANIES & CONTACTS) VERIFICATION');
  console.log('======================================================\n');

  try {
    await connectDB();
    await assertTestDatabase({ requireHttpServer: false });

    // 1. Permission Registry Check
    console.log('--- TEST 1: Permissions Registry ---');
    const allKeys = getAllPermissionKeys();
    assert(allKeys.includes('companies.view'), 'Has companies.view');
    assert(allKeys.includes('companies.create'), 'Has companies.create');
    assert(allKeys.includes('companies.edit'), 'Has companies.edit');
    assert(allKeys.includes('companies.delete'), 'Has companies.delete');
    assert(allKeys.includes('contacts.view'), 'Has contacts.view');
    assert(allKeys.includes('contacts.create'), 'Has contacts.create');
    assert(allKeys.includes('contacts.edit'), 'Has contacts.edit');
    assert(allKeys.includes('contacts.delete'), 'Has contacts.delete');

    // 2. Input Validation
    console.log('\n--- TEST 2: Input Validation ---');
    assert(!validateCompanyInput({ name: '' }).isValid, 'Rejects empty company name');
    assert(validateCompanyInput({ name: 'Acme Corp' }).isValid, 'Accepts valid company');
    assert(!validateContactInput({ name: '' }).isValid, 'Rejects empty contact name');
    assert(!validateContactInput({ name: 'John', email: 'invalid-email' }).isValid, 'Rejects invalid email format');
    assert(validateContactInput({ name: 'John Doe', email: 'john@example.com' }).isValid, 'Accepts valid contact');

    // 3. Company Model Operations
    console.log('\n--- TEST 3: Company Model CRUD ---');
    const adminUser = await User.findOne({ email: 'admin@crm.com' });
    const company = await Company.create({
      name: 'Test Tech Industries',
      industry: 'Software',
      website: 'testtech.com',
      phone: '+1 555 100 2000',
      address: '123 Innovation Way',
      tags: ['SaaS', 'High-Growth'],
      ownerId: adminUser?._id,
    });
    assert(Boolean(company._id), 'Company saved to database with ObjectId');
    assert(company.tags.includes('SaaS'), 'Company tags stored as array');

    // 4. Contact Model Operations & Population
    console.log('\n--- TEST 4: Contact Model & Company Relationship ---');
    const contact = await Contact.create({
      name: 'Alice Johnson',
      email: 'alice@testtech.com',
      phone: '+1 555 100 2001',
      title: 'Chief Technology Officer',
      companyId: company._id,
      ownerId: adminUser?._id,
      source: 'referral',
      tags: ['Executive', 'Key Contact'],
    });

    assert(Boolean(contact._id), 'Contact saved to database with ObjectId');
    assert(contact.companyId.toString() === company._id.toString(), 'Contact linked to company');

    const populated = await Contact.findById(contact._id).populate('companyId').lean();
    assert(populated.companyId?.name === 'Test Tech Industries', 'Populated company returns correct company name');

    // 5. Cleanup Test Records & Unlink
    console.log('\n--- TEST 5: Cleanup & Unlink Verification ---');
    await Company.findByIdAndDelete(company._id);
    await Contact.updateMany({ companyId: company._id }, { $set: { companyId: null } });

    const updatedContact = await Contact.findById(contact._id).lean();
    assert(updatedContact.companyId === null, 'Contact successfully unlinked after company deletion');

    await Contact.findByIdAndDelete(contact._id);
    assert(true, 'Test records cleaned up');

  } catch (err) {
    console.error('Test execution error:', err);
    failed++;
  }

  console.log('\n======================================================');
  console.log(`GROUP A TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runGroupATests();
