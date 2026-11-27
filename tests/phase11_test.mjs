import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';
import { connectDB } from '../src/app/lib/config.js';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Deal from '../src/models/Deal.js';
import Lead from '../src/models/Lead.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import Workflow from '../src/models/Workflow.js';
import CustomFieldDefinition from '../src/models/CustomFieldDefinition.js';
import Invoice from '../src/models/Invoice.js';
import AuditLog from '../src/models/AuditLog.js';
import { logAudit, computeFieldChanges } from '../src/lib/audit.js';
import { generateCsv, parseCsv, escapeCsvField } from '../src/lib/csv.js';
import { PERMISSION_MODULES } from '../src/lib/permissions.js';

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
  console.log('CRM PHASE 11: AUDIT LOG & DATA IMPORT/EXPORT');
  console.log('======================================================\n');

  await connectDB();
  await assertTestDatabase({ baseUrl: TEST_BASE_URL, requireHttpServer: true });

  // Test setup: Admin user & token
  const adminUser = (await User.findOne({ email: 'admin@crm.com' })) || (await User.findOne({}));
  assert(Boolean(adminUser), 'Admin user exists for Phase 11 testing');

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
    Authorization: `Bearer ${adminToken}`,
  };

  // Restricted user setup (no audit.view, no contacts.create, no export permissions)
  const restrictedRole = await Role.create({
    name: `P11_Restricted_${Date.now()}`,
    description: 'Restricted role for Phase 11 permission gating tests',
    permissions: [],
    isSystem: false,
  });

  const restrictedUser = await User.create({
    name: 'P11 Restricted User',
    email: `restricted_p11_${Date.now()}@crm.com`,
    password: 'dummyPassword123!',
    roles: [restrictedRole._id],
    status: 'active',
  });

  const restrictedToken = jwt.sign(
    {
      id: restrictedUser._id.toString(),
      userId: restrictedUser._id.toString(),
      email: restrictedUser.email,
    },
    process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
    { expiresIn: '1h' }
  );

  const restrictedHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${restrictedToken}`,
  };

  // Base URL for API route calls
  const baseUrl = TEST_BASE_URL;

  // -------------------------------------------------------------
  // GROUP A: AUDIT LOG INFRASTRUCTURE & HELPER
  // -------------------------------------------------------------
  console.log('\n--- GROUP A: AUDIT LOG INFRASTRUCTURE & HELPER ---');

  // A1: Permission registered
  const auditModule = PERMISSION_MODULES.find((m) => m.module === 'audit' || m.id === 'audit');
  assert(Boolean(auditModule), 'audit module exists in PERMISSION_MODULES');
  const auditViewPerm = auditModule?.permissions?.find((p) => p.key === 'audit.view');
  assert(Boolean(auditViewPerm), 'audit.view permission registered in src/lib/permissions.js');

  // A2: AuditLog Model Schema
  assert(Boolean(AuditLog.schema.paths.userId), 'AuditLog schema has userId field');
  assert(Boolean(AuditLog.schema.paths.action), 'AuditLog schema has action field');
  assert(Boolean(AuditLog.schema.paths.entityType), 'AuditLog schema has entityType field');
  assert(Boolean(AuditLog.schema.paths.entityId), 'AuditLog schema has entityId field');
  assert(Boolean(AuditLog.schema.paths.changes), 'AuditLog schema has changes field');
  assert(Boolean(AuditLog.schema.paths.ipAddress), 'AuditLog schema has ipAddress field');
  assert(Boolean(AuditLog.schema.paths.userAgent), 'AuditLog schema has userAgent field');

  // A3: computeFieldChanges diff logic
  const prevDoc = {
    _id: '12345',
    __v: 0,
    password: 'oldPassword!',
    passwordHash: 'hashed123',
    token: 'jwt_old',
    createdAt: new Date(),
    updatedAt: new Date(),
    title: 'Old Title',
    status: 'draft',
    amount: 100,
    isWon: false,
  };

  const nextDoc = {
    _id: '12345',
    __v: 1,
    password: 'newPassword!',
    passwordHash: 'hashed456',
    token: 'jwt_new',
    createdAt: prevDoc.createdAt,
    updatedAt: new Date(),
    title: 'New Title',
    status: 'draft', // unchanged
    amount: 250,
    isWon: true,
  };

  const changes = computeFieldChanges(prevDoc, nextDoc);
  assert(Array.isArray(changes), 'computeFieldChanges returns an array');
  assert(changes.length === 3, `computeFieldChanges identified 3 real changes (got ${changes.length})`);

  const changedFields = changes.map((c) => c.field);
  assert(changedFields.includes('title'), 'Diff contains title change');
  assert(changedFields.includes('amount'), 'Diff contains amount change');
  assert(changedFields.includes('isWon'), 'Diff contains isWon change');
  assert(!changedFields.includes('password'), 'Diff strictly strips password');
  assert(!changedFields.includes('passwordHash'), 'Diff strictly strips passwordHash');
  assert(!changedFields.includes('token'), 'Diff strictly strips token');
  assert(!changedFields.includes('_id'), 'Diff strictly strips _id');
  assert(!changedFields.includes('__v'), 'Diff strictly strips __v');
  assert(!changedFields.includes('updatedAt'), 'Diff strictly strips updatedAt');

  // A4: logAudit writes to DB and handles IP / UserAgent
  const dummyReq = {
    headers: new Headers({
      'x-forwarded-for': '192.168.1.50',
      'user-agent': 'Phase11TestHarness/1.0',
    }),
  };

  const auditWriteResult = await logAudit({
    userId: adminUser._id,
    action: 'create',
    entityType: 'TestEntity',
    entityId: new mongoose.Types.ObjectId(),
    newRecord: { name: 'Initial Created Name' },
    request: dummyReq,
  });

  assert(auditWriteResult.success === true, 'logAudit writes successfully to MongoDB');
  const savedLog = await AuditLog.findById(auditWriteResult.logId);
  assert(Boolean(savedLog), 'Saved audit record retrieved from database');
  assert(savedLog?.action === 'create', 'Saved audit record has correct action');
  assert(savedLog?.entityType === 'TestEntity', 'Saved audit record has correct entityType');
  assert(savedLog?.ipAddress === '192.168.1.50', 'Saved audit record correctly extracted IP address');
  assert(savedLog?.userAgent === 'Phase11TestHarness/1.0', 'Saved audit record correctly extracted User-Agent');

  // A5: logAudit non-blocking guarantee (does not throw on missing args or DB error)
  let threw = false;
  try {
    const invalidResult = await logAudit({});
    assert(invalidResult.success === false, 'logAudit handles missing arguments gracefully');
  } catch (e) {
    threw = true;
  }
  assert(!threw, 'logAudit never throws unhandled errors to the caller');

  // A6: Verify scoped mutation route instrumentations
  // Test User route audit logging
  const testTargetUser = await User.create({
    name: 'Audit Target User',
    email: `target_${Date.now()}@crm.com`,
    password: 'password123',
    status: 'active',
  });

  const userUpdateRes = await fetch(`${baseUrl}/api/user/${testTargetUser._id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ name: 'Audit Target User Updated', status: 'disabled' }),
  });
  assert(userUpdateRes.ok, 'PUT /api/user/[id] succeeds');

  function idQuery(id) {
    if (!id) return id;
    const str = id.toString();
    if (mongoose.Types.ObjectId.isValid(str)) {
      return { $in: [str, new mongoose.Types.ObjectId(str)] };
    }
    return str;
  }

  const userAudit = await AuditLog.findOne({
    entityType: { $regex: /^user$/i },
    entityId: idQuery(testTargetUser._id),
    action: 'update',
  }).sort({ createdAt: -1 });
  assert(Boolean(userAudit), 'PUT /api/user/[id] created an AuditLog record');
  const userAuditFields = userAudit?.changes?.map((c) => c.field) || [];
  assert(userAuditFields.includes('name') || userAuditFields.includes('status'), 'User audit log captured updated fields');

  // Test Role route audit logging
  const roleCreateRes = await fetch(`${baseUrl}/api/roles`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      name: `Audit_Role_${Date.now()}`,
      description: 'Audit test role',
      permissions: ['contacts.view'],
    }),
  });
  assert(roleCreateRes.ok, 'POST /api/roles succeeds');
  const roleCreateJson = await roleCreateRes.json();
  const createdRoleId = roleCreateJson.role?._id || roleCreateJson.data?._id;

  const roleAudit = await AuditLog.findOne({
    entityType: { $regex: /^role$/i },
    entityId: idQuery(createdRoleId),
    action: 'create',
  });
  assert(Boolean(roleAudit), 'POST /api/roles created an AuditLog record');

  // Test Deal route audit logging
  const pipeline = (await Pipeline.findOne()) || (await Pipeline.create({ name: 'Audit Test Pipeline' }));
  const stage = (await PipelineStage.findOne()) || (await PipelineStage.create({ name: 'Audit Test Stage', pipelineId: pipeline._id, order: 1 }));

  const testDeal = await Deal.create({
    title: 'Audit Test Deal',
    value: 5000,
    pipelineId: pipeline._id,
    stageId: stage._id,
  });

  const dealUpdateRes = await fetch(`${baseUrl}/api/deals/${testDeal._id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ title: 'Audit Test Deal (Updated)', value: 7500 }),
  });
  assert(dealUpdateRes.ok, 'PUT /api/deals/[id] succeeds');

  const dealAudit = await AuditLog.findOne({
    entityType: { $regex: /^deal$/i },
    entityId: idQuery(testDeal._id),
    action: 'update',
  }).sort({ createdAt: -1 });
  assert(Boolean(dealAudit), 'PUT /api/deals/[id] created an AuditLog record');
  const dealDiffFields = dealAudit?.changes?.map((c) => c.field) || [];
  assert(dealDiffFields.includes('title') && dealDiffFields.includes('value'), 'Deal audit log captured title and value diffs');

  // Test Custom Field route audit logging
  const cfCreateRes = await fetch(`${baseUrl}/api/custom-fields`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      entityType: 'contact',
      key: `audit_cf_${Date.now()}`,
      label: 'Audit Test Field',
      type: 'text',
    }),
  });
  assert(cfCreateRes.ok, 'POST /api/custom-fields succeeds');
  const cfJson = await cfCreateRes.json();
  const cfId = cfJson.customField?._id;

  const cfAudit = await AuditLog.findOne({
    entityType: { $regex: /^(custom_field|customfield)$/i },
    entityId: idQuery(cfId),
    action: 'create',
  });
  assert(Boolean(cfAudit), 'POST /api/custom-fields created an AuditLog record');

  // -------------------------------------------------------------
  // GROUP B: AUDIT LOG VIEWER API
  // -------------------------------------------------------------
  console.log('\n--- GROUP B: AUDIT LOG VIEWER API ---');

  // B1: Security guards
  const unauthRes = await fetch(`${baseUrl}/api/audit-logs`);
  assert(unauthRes.status === 401, 'GET /api/audit-logs returns 401 for unauthenticated request');

  const forbiddenRes = await fetch(`${baseUrl}/api/audit-logs`, {
    headers: restrictedHeaders,
  });
  assert(forbiddenRes.status === 403, 'GET /api/audit-logs returns 403 for user lacking audit.view permission');

  // B2: Paginated response
  const auditListRes = await fetch(`${baseUrl}/api/audit-logs?page=1&limit=10`, {
    headers: adminHeaders,
  });
  assert(auditListRes.ok, 'GET /api/audit-logs succeeds for admin user');
  const auditListJson = await auditListRes.json();
  assert(auditListJson.success === true, 'GET /api/audit-logs returns success: true');
  assert(Array.isArray(auditListJson.data), 'GET /api/audit-logs returns data array');
  assert(Boolean(auditListJson.pagination), 'GET /api/audit-logs returns pagination object');
  assert(auditListJson.pagination.page === 1, 'Pagination page is 1');
  assert(auditListJson.pagination.limit === 10, 'Pagination limit is 10');
  assert(typeof auditListJson.pagination.total === 'number', 'Pagination total is numeric');

  // B3: Filters
  const filterByEntityRes = await fetch(`${baseUrl}/api/audit-logs?entityType=Deal`, {
    headers: adminHeaders,
  });
  const entityFiltered = await filterByEntityRes.json();
  const allDeals = entityFiltered.data.every((l) => l.entityType.toLowerCase() === 'deal');
  assert(allDeals && entityFiltered.data.length > 0, 'GET /api/audit-logs filters correctly by entityType');

  const filterByActionRes = await fetch(`${baseUrl}/api/audit-logs?action=create`, {
    headers: adminHeaders,
  });
  const actionFiltered = await filterByActionRes.json();
  const allCreates = actionFiltered.data.every((l) => l.action === 'create');
  assert(allCreates && actionFiltered.data.length > 0, 'GET /api/audit-logs filters correctly by action');

  // B4: Actor population
  const populatedRecord = auditListJson.data.find((l) => l.userId && typeof l.userId === 'object');
  assert(Boolean(populatedRecord?.userId?.name || populatedRecord?.userId?.email), 'Audit log entry populates actor name/email');

  // -------------------------------------------------------------
  // GROUP C: CSV EXPORT ENDPOINTS & RFC 4180
  // -------------------------------------------------------------
  console.log('\n--- GROUP C: CSV EXPORT ENDPOINTS ---');

  // Create seeded entities with special characters for RFC 4180 testing
  const seededCompany = await Company.create({
    name: 'Acme, "Corporation" & Sons\nGlobal',
    industry: 'Industrial, Heavy',
    phone: '+1 555-0199',
    ownerId: adminUser._id,
  });

  const seededContact = await Contact.create({
    name: 'Jane "Ace" Doe, Jr.',
    email: `jane_${Date.now()}@acme.com`,
    phone: '+1 555-0100',
    title: 'VP, Operations',
    companyId: seededCompany._id,
    stage: 'lead',
    ownerId: adminUser._id,
  });

  const seededLead = await Lead.create({
    name: 'Bob "The Prospect" Stone, III',
    email: `bob_${Date.now()}@prospects.io`,
    phone: '+1 555-0122',
    companyName: 'Stone & Co, LLC',
    status: 'new',
    source: 'inbound, web',
    score: 85,
    ownerId: adminUser._id,
  });

  const seededDeal = await Deal.create({
    title: 'Enterprise License, Tier "A"\nSpecial',
    value: 125000,
    currency: 'USD',
    pipelineId: pipeline._id,
    stageId: stage._id,
    contactId: seededContact._id,
    companyId: seededCompany._id,
    ownerId: adminUser._id,
  });

  // C1: Contacts Export
  const contactsExportRes = await fetch(`${baseUrl}/api/contacts/export`, {
    headers: adminHeaders,
  });
  assert(contactsExportRes.ok, 'GET /api/contacts/export succeeds');
  assert(contactsExportRes.headers.get('content-type')?.includes('text/csv'), 'Contacts export returns text/csv content type');
  const contactsCsv = await contactsExportRes.text();
  const parsedContacts = parseCsv(contactsCsv);
  assert(parsedContacts.headers.includes('Name') && parsedContacts.headers.includes('Email') && parsedContacts.headers.includes('Company'), 'Contacts CSV has correct header columns');
  const matchingContactRow = parsedContacts.rows.find((r) => r.Name.includes('Jane "Ace" Doe'));
  assert(Boolean(matchingContactRow), 'Contacts CSV correctly escaped and preserved Jane "Ace" Doe, Jr.');

  // C2: Companies Export
  const companiesExportRes = await fetch(`${baseUrl}/api/companies/export`, {
    headers: adminHeaders,
  });
  assert(companiesExportRes.ok, 'GET /api/companies/export succeeds');
  const companiesCsv = await companiesExportRes.text();
  const parsedCompanies = parseCsv(companiesCsv);
  assert(parsedCompanies.headers.includes('Name') && parsedCompanies.headers.includes('Domain') && parsedCompanies.headers.includes('Industry'), 'Companies CSV has correct header columns');
  const matchingCompanyRow = parsedCompanies.rows.find((r) => r.Name.includes('Acme, "Corporation"'));
  assert(Boolean(matchingCompanyRow), 'Companies CSV preserved complex commas, quotes, and newlines');

  // C3: Leads Export
  const leadsExportRes = await fetch(`${baseUrl}/api/leads/export`, {
    headers: adminHeaders,
  });
  assert(leadsExportRes.ok, 'GET /api/leads/export succeeds');
  const leadsCsv = await leadsExportRes.text();
  const parsedLeads = parseCsv(leadsCsv);
  assert(parsedLeads.headers.includes('Name') && parsedLeads.headers.includes('Status') && parsedLeads.headers.includes('Score'), 'Leads CSV has correct header columns');

  // C4: Deals Export
  const dealsExportRes = await fetch(`${baseUrl}/api/deals/export`, {
    headers: adminHeaders,
  });
  assert(dealsExportRes.ok, 'GET /api/deals/export succeeds');
  const dealsCsv = await dealsExportRes.text();
  const parsedDeals = parseCsv(dealsCsv);
  assert(parsedDeals.headers.includes('Title') && parsedDeals.headers.includes('Value') && parsedDeals.headers.includes('Pipeline'), 'Deals CSV has correct header columns');

  // C5: Filter awareness on export
  const filteredContactsRes = await fetch(`${baseUrl}/api/contacts/export?search=${encodeURIComponent(seededContact.email)}`, {
    headers: adminHeaders,
  });
  const filteredCsv = await filteredContactsRes.text();
  const parsedFiltered = parseCsv(filteredCsv);
  assert(parsedFiltered.rows.length === 1, `Filter-aware export returns only matching rows (expected 1, got ${parsedFiltered.rows.length})`);

  // -------------------------------------------------------------
  // GROUP D: CSV IMPORT ENDPOINTS (CONTACTS & LEADS)
  // -------------------------------------------------------------
  console.log('\n--- GROUP D: CSV IMPORT ENDPOINTS ---');

  // D1: Security check on import
  const unauthImportRes = await fetch(`${baseUrl}/api/contacts/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows: [] }),
  });
  assert(unauthImportRes.status === 401, 'POST /api/contacts/import requires authentication (401)');

  const forbiddenImportRes = await fetch(`${baseUrl}/api/contacts/import`, {
    method: 'POST',
    headers: restrictedHeaders,
    body: JSON.stringify({ rows: [{ Name: 'Test' }] }),
  });
  assert(forbiddenImportRes.status === 403, 'POST /api/contacts/import requires contacts.create (403)');

  // D2: Contacts Import - Valid, Missing Name, Invalid Email, In-batch Dup, DB Dup, Company Auto-linking
  const existingDbEmail = `existing_db_${Date.now()}@crm.com`;
  await Contact.create({
    name: 'Existing DB Contact',
    email: existingDbEmail.toLowerCase(),
  });

  const freshEmail1 = `fresh_import_1_${Date.now()}@crm.com`;
  const freshEmail2 = `fresh_import_2_${Date.now()}@crm.com`;
  const autoCompName = `AutoCreated Corp ${Date.now()}`;

  const contactsBatch = [
    { Name: 'Valid Contact One', Email: freshEmail1, Phone: '555-0101', Company: autoCompName, Title: 'Engineer' },
    { Name: '', Email: 'missing_name@crm.com' }, // Error: Missing required Name
    { Name: 'Invalid Email Guy', Email: 'not-an-email-address' }, // Error: Invalid email format
    { Name: 'Duplicate In Batch First', Email: freshEmail2 }, // Valid
    { Name: 'Duplicate In Batch Second', Email: freshEmail2.toUpperCase() }, // Error: Duplicate in batch
    { Name: 'Duplicate DB Guy', Email: existingDbEmail.toUpperCase() }, // Error: Duplicate in DB (case-insensitive)
  ];

  const contactImportRes = await fetch(`${baseUrl}/api/contacts/import`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ rows: contactsBatch }),
  });
  assert(contactImportRes.ok, 'POST /api/contacts/import succeeds');
  const contactImportJson = await contactImportRes.json();
  assert(contactImportJson.success === true, 'Contact import response indicates success: true');
  assert(contactImportJson.summary?.total === 6, 'Total batch count is 6');
  assert(contactImportJson.summary?.imported === 2, `Imported count is 2 (got ${contactImportJson.summary?.imported})`);
  assert(contactImportJson.summary?.failed === 4, `Failed count is 4 (got ${contactImportJson.summary?.failed})`);

  const reasons = contactImportJson.errors.map((e) => e.reason);
  assert(reasons.some((r) => r.includes('Missing required field: Name')), 'Error logged for missing Name');
  assert(reasons.some((r) => r.includes('Invalid email format')), 'Error logged for invalid email format');
  assert(reasons.some((r) => r.includes('already present in import file')), 'Error logged for duplicate in batch');
  assert(reasons.some((r) => r.includes('already exists in database')), 'Error logged for duplicate in database (case-insensitive)');

  // Verify auto-linked company
  const createdComp = await Company.findOne({ name: autoCompName });
  assert(Boolean(createdComp), 'Company was auto-created during contact import');
  const importedContact = await Contact.findOne({ email: freshEmail1.toLowerCase() });
  assert(importedContact?.companyId?.toString() === createdComp?._id?.toString(), 'Imported contact was linked to the auto-created company');

  // D3: Leads Import - Valid, Missing Name, Deduplication
  const existingLeadEmail = `existing_lead_${Date.now()}@crm.com`;
  await Lead.create({
    name: 'Existing DB Lead',
    email: existingLeadEmail.toLowerCase(),
  });

  const freshLeadEmail = `fresh_lead_${Date.now()}@crm.com`;

  const leadsBatch = [
    { Name: 'Valid Lead Alpha', Email: freshLeadEmail, Phone: '555-0999', Company: 'Alpha Ltd', Status: 'qualified' },
    { Name: '', Email: 'empty_lead@test.com' }, // Error: Missing Name
    { Name: 'Lead With Existing DB Email', Email: existingLeadEmail.toUpperCase() }, // Error: Duplicate DB email
  ];

  const leadImportRes = await fetch(`${baseUrl}/api/leads/import`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ rows: leadsBatch }),
  });
  assert(leadImportRes.ok, 'POST /api/leads/import succeeds');
  const leadImportJson = await leadImportRes.json();
  assert(leadImportJson.summary?.total === 3, 'Leads total count is 3');
  assert(leadImportJson.summary?.imported === 1, `Leads imported count is 1 (got ${leadImportJson.summary?.imported})`);
  assert(leadImportJson.summary?.failed === 2, `Leads failed count is 2 (got ${leadImportJson.summary?.failed})`);

  // Cleanup temporary test users, roles, deals, contacts, companies, leads
  if (testDeal?._id) await Deal.deleteOne({ _id: testDeal._id });
  if (seededDeal?._id) await Deal.deleteOne({ _id: seededDeal._id });
  if (seededContact?._id) await Contact.deleteOne({ _id: seededContact._id });
  if (seededCompany?._id) await Company.deleteOne({ _id: seededCompany._id });
  if (seededLead?._id) await Lead.deleteOne({ _id: seededLead._id });
  await Contact.deleteMany({
    email: { $in: [existingDbEmail.toLowerCase(), freshEmail1.toLowerCase(), freshEmail2.toLowerCase()] },
  });
  await Company.deleteMany({ name: autoCompName });
  await Lead.deleteMany({
    email: { $in: [existingLeadEmail.toLowerCase(), freshLeadEmail.toLowerCase()] },
  });
  const createdAuditIds = [
    auditWriteResult?.logId,
    userAudit?._id,
    roleAudit?._id,
    dealAudit?._id,
    cfAudit?._id,
  ].filter(Boolean);
  if (createdAuditIds.length > 0) {
    await AuditLog.deleteMany({ _id: { $in: createdAuditIds } });
  }
  await User.deleteMany({ _id: { $in: [restrictedUser._id, testTargetUser._id] } });
  await Role.deleteOne({ _id: restrictedRole._id });
  if (createdRoleId) await Role.deleteOne({ _id: createdRoleId });
  if (cfId) await CustomFieldDefinition.deleteOne({ _id: cfId });

  console.log('\n------------------------------------------------------');
  console.log(`Phase 11 Test Summary: ${passed} passed, ${failed} failed`);
  console.log('------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Unhandled Phase 11 test error:', err);
  process.exit(1);
});
