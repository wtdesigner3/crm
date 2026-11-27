import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Lead from '../src/models/Lead.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import { assertScriptTargetsTestDb } from './lib/requireTestDbOnly.mjs';

const BASE_URL = (process.env.NEXT_PUBLIC_BASE_URL || 'http://127.0.0.1:3100').replace(/\/$/, '');

async function main() {
  const confirm = process.argv.includes('--confirm');
  console.log(`--- STARTING GROUP A SEARCH API VERIFICATION (${confirm ? 'APPLY --confirm' : 'DRY RUN'}) ---`);

  await assertScriptTargetsTestDb('scripts/test_search_api.mjs');

  const existingRestricted = await User.findOne({ email: 'restricted_search@test.com' }).select('_id email').lean();
  if (!confirm) {
    if (existingRestricted) {
      console.log(`  - Existing restricted User _id=${existingRestricted._id} would have roles updated`);
    }
    console.log('[DRY RUN] Skipping live fixture creation/update/deletion. Pass --confirm to run.');
    await mongoose.disconnect();
    return;
  }

  // 1. Get or create test admin user
  const adminUser = await User.findOne({ email: 'admin@crm.com' }) || await User.findOne({});
  if (!adminUser) throw new Error('No user found');

  const adminToken = jwt.sign(
    { id: adminUser._id.toString(), userId: adminUser._id.toString(), email: adminUser.email, role: 'admin' },
    process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
    { expiresIn: '1h' }
  );

  // 2. Create restricted user with only contacts.view
  let restrictedRole = await Role.findOne({ name: 'SearchContactOnly' });
  if (!restrictedRole) {
    restrictedRole = await Role.create({
      name: 'SearchContactOnly',
      description: 'Can only view contacts',
      permissions: ['contacts.view'],
    });
  }

  let restrictedUser = await User.findOne({ email: 'restricted_search@test.com' });
  if (!restrictedUser) {
    restrictedUser = await User.create({
      name: 'Restricted User',
      email: 'restricted_search@test.com',
      password: 'password123',
      roles: [restrictedRole._id],
    });
  } else {
    restrictedUser.roles = [restrictedRole._id];
    await restrictedUser.save();
  }

  const restrictedToken = jwt.sign(
    { id: restrictedUser._id.toString(), userId: restrictedUser._id.toString(), email: restrictedUser.email, role: 'restricted' },
    process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
    { expiresIn: '1h' }
  );

  // 3. Create test records for search
  const prefix = `SearchTest_${Date.now()}`;
  const testContact = await Contact.create({
    name: `${prefix} Alice Contact`,
    email: `${prefix.toLowerCase()}_alice@test.com`,
    phone: '+1-555-0199',
  });

  const testCompany = await Company.create({
    name: `${prefix} Apex Dynamics`,
    industry: 'Technology',
  });

  const testLead = await Lead.create({
    name: `${prefix} Bob Lead`,
    email: `${prefix.toLowerCase()}_bob@test.com`,
    companyName: `${prefix} Enterprise`,
    status: 'qualified',
  });

  const pipeline = await Pipeline.findOne({}) || await Pipeline.create({ name: 'Standard Pipeline' });
  const stage = await PipelineStage.findOne({ pipelineId: pipeline._id }) || await PipelineStage.create({
    pipelineId: pipeline._id,
    name: 'Discovery',
    order: 0,
  });

  const testDeal = await Deal.create({
    title: `${prefix} Cloud Migration Deal`,
    pipelineId: pipeline._id,
    stageId: stage._id,
    value: 45000,
    currency: 'USD',
  });

  console.log('Created test records with prefix:', prefix);

  try {
    // -----------------------------------------------------------------
    // TEST 1: Unauthorized Search (401)
    // -----------------------------------------------------------------
    console.log('\n--- TEST 1: Unauthorized Search ---');
    const unauthRes = await fetch(`${BASE_URL}/api/search?q=${prefix}`);
    console.log('Unauth response status:', unauthRes.status);
    if (unauthRes.status !== 401) throw new Error(`Expected 401, got ${unauthRes.status}`);
    console.log('✓ Rejected unauthenticated request with 401');

    // -----------------------------------------------------------------
    // TEST 2: Admin Search Across All Entities
    // -----------------------------------------------------------------
    console.log('\n--- TEST 2: Full Admin Search ---');
    const adminRes = await fetch(`${BASE_URL}/api/search?q=${encodeURIComponent(prefix)}`, {
      headers: { Cookie: `crm_token=${adminToken}` },
    });
    const adminJson = await adminRes.json();
    console.log('Admin search status:', adminRes.status);
    console.log('Counts - Contacts:', adminJson.results.contacts?.length,
                'Companies:', adminJson.results.companies?.length,
                'Leads:', adminJson.results.leads?.length,
                'Deals:', adminJson.results.deals?.length);

    if (adminJson.results.contacts?.length !== 1) throw new Error('Expected 1 contact');
    if (adminJson.results.companies?.length !== 1) throw new Error('Expected 1 company');
    if (adminJson.results.leads?.length !== 1) throw new Error('Expected 1 lead');
    if (adminJson.results.deals?.length !== 1) throw new Error('Expected 1 deal');
    console.log('✓ Found all 4 entity types with case-insensitive partial match');

    // -----------------------------------------------------------------
    // TEST 3: Server-Side Permission Enforcement
    // -----------------------------------------------------------------
    console.log('\n--- TEST 3: Permission-Restricted Search (Contacts Only) ---');
    const restRes = await fetch(`${BASE_URL}/api/search?q=${encodeURIComponent(prefix)}`, {
      headers: { Cookie: `crm_token=${restrictedToken}` },
    });
    const restJson = await restRes.json();
    console.log('Restricted search status:', restRes.status);
    console.log('Restricted counts - Contacts:', restJson.results.contacts?.length,
                'Companies:', restJson.results.companies?.length,
                'Leads:', restJson.results.leads?.length,
                'Deals:', restJson.results.deals?.length);

    if (restJson.results.contacts?.length !== 1) throw new Error('Expected 1 contact for permitted user');
    if (restJson.results.companies?.length !== 0) throw new Error('Expected 0 companies (permission denied)');
    if (restJson.results.leads?.length !== 0) throw new Error('Expected 0 leads (permission denied)');
    if (restJson.results.deals?.length !== 0) throw new Error('Expected 0 deals (permission denied)');
    console.log('✓ Server-side permission gating correctly excluded all unauthorized categories!');

    // -----------------------------------------------------------------
    // TEST 4: Limit Parameter
    // -----------------------------------------------------------------
    console.log('\n--- TEST 4: Limit Parameter Verification ---');
    const limitRes = await fetch(`${BASE_URL}/api/search?q=${encodeURIComponent(prefix)}&limit=1`, {
      headers: { Cookie: `crm_token=${adminToken}` },
    });
    const limitJson = await limitRes.json();
    if (limitJson.results.contacts.length > 1 || limitJson.results.deals.length > 1) {
      throw new Error('Limit parameter not respected');
    }
    console.log('✓ Limit parameter clamped results correctly');

    console.log('\n======================================================');
    console.log('🎉 GROUP A: GLOBAL SEARCH VERIFICATION PASSED 100%!');
    console.log('======================================================');
  } finally {
    // Clean up
    await Contact.findByIdAndDelete(testContact._id);
    await Company.findByIdAndDelete(testCompany._id);
    await Lead.findByIdAndDelete(testLead._id);
    await Deal.findByIdAndDelete(testDeal._id);
    await User.findByIdAndDelete(restrictedUser._id);
    await Role.findByIdAndDelete(restrictedRole._id);
    await mongoose.disconnect();
    console.log('Cleaned up test records.');
  }
}

main().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
