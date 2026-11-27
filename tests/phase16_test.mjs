/**
 * CRM Phase 16: Report Builder (Safe, Allowlist-Driven, Saved Reports) Test Suite
 *
 * Verifies:
 * Group A: Registry & Permission Filtering
 * Group B: Schema & Strict Input Validation (Deep injection, ObjectIds, scalar types, filter cap)
 * Group C: Aggregation Pipeline Compiler & Hand-Countable Calculations
 * Group D: Mixed Currency Detection & Safety
 * Group E: Saved Reports CRUD, Access Control & Privacy
 * Group F: Formula Injection Neutralization in CSV Export
 * Group G: Rate Limiting & Clean Teardown
 */

import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Contact from '../src/models/Contact.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import Ticket from '../src/models/Ticket.js';
import Activity from '../src/models/Activity.js';
import SavedReport from '../src/models/SavedReport.js';
import AuditLog from '../src/models/AuditLog.js';
import { getFilteredRegistry, REPORT_ENTITIES, OPERATORS_BY_TYPE } from '../src/lib/reportBuilder/registry.js';
import { validateReportDefinition } from '../src/lib/reportBuilder/validator.js';
import { executeReport, resolveDateRange } from '../src/lib/reportBuilder/compiler.js';
import { checkReportRateLimit } from '../src/lib/reportBuilder/rateLimiter.js';
import { escapeCsvField, generateCsv } from '../src/lib/csv.js';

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

const BASE_URL = TEST_BASE_URL;
const JWT_SECRET = process.env.JWT_SECRET || 'crm-super-secret-jwt-key-for-development-2026';

// Tracking artifacts for cleanup
const cleanupIds = {
  users: [],
  roles: [],
  contacts: [],
  deals: [],
  activities: [],
  tickets: [],
  pipelines: [],
  pipelineStages: [],
  savedReports: [],
  auditLogs: [],
};

async function runPhase16Tests() {
  console.log('======================================================');
  console.log('CRM PHASE 16: CUSTOM REPORT BUILDER TEST SUITE');
  console.log('======================================================\n');

  await connectDB();
  await assertTestDatabase({ baseUrl: BASE_URL, requireHttpServer: true });

  // -----------------------------------------------------------------
  // SETUP: Test Users, Roles, Tokens & Hand-Countable Fixtures
  // -----------------------------------------------------------------
  console.log('--- SETUP: Users, Roles, Permissions & Fixtures ---');

  // 1. Admin Role & User
  const adminRole = await Role.findOneAndUpdate(
    { name: 'Phase16 Admin Role' },
    { name: 'Phase16 Admin Role', permissions: ['*'], isSystem: false },
    { upsert: true, new: true }
  );
  cleanupIds.roles.push(adminRole._id);

  const adminUser = await User.findOneAndUpdate(
    { email: 'phase16_admin@test.com' },
    {
      name: 'Phase 16 Admin',
      email: 'phase16_admin@test.com',
      password: 'hashed_password',
      roles: [adminRole._id],
      status: 'active',
    },
    { upsert: true, new: true }
  );
  cleanupIds.users.push(adminUser._id);
  const adminToken = jwt.sign({ id: adminUser._id, email: adminUser.email }, JWT_SECRET, { expiresIn: '1h' });

  // 2. Deals-Only Role & User (Has deals.view and reports.view, but NOT contacts.view)
  const dealsOnlyRole = await Role.findOneAndUpdate(
    { name: 'Phase16 Deals Only Role' },
    { name: 'Phase16 Deals Only Role', permissions: ['deals.view', 'reports.view', 'reports.build'], isSystem: false },
    { upsert: true, new: true }
  );
  cleanupIds.roles.push(dealsOnlyRole._id);

  const dealsOnlyUser = await User.findOneAndUpdate(
    { email: 'phase16_dealsonly@test.com' },
    {
      name: 'Phase 16 Deals Only',
      email: 'phase16_dealsonly@test.com',
      password: 'hashed_password',
      roles: [dealsOnlyRole._id],
      status: 'active',
    },
    { upsert: true, new: true }
  );
  cleanupIds.users.push(dealsOnlyUser._id);
  const dealsOnlyToken = jwt.sign({ id: dealsOnlyUser._id, email: dealsOnlyUser.email }, JWT_SECRET, { expiresIn: '1h' });

  // 3. User with No Reports Permission
  const noReportRole = await Role.findOneAndUpdate(
    { name: 'Phase16 No Report Role' },
    { name: 'Phase16 No Report Role', permissions: ['contacts.view'], isSystem: false },
    { upsert: true, new: true }
  );
  cleanupIds.roles.push(noReportRole._id);

  const noReportUser = await User.findOneAndUpdate(
    { email: 'phase16_noreport@test.com' },
    {
      name: 'Phase 16 No Report',
      email: 'phase16_noreport@test.com',
      password: 'hashed_password',
      roles: [noReportRole._id],
      status: 'active',
    },
    { upsert: true, new: true }
  );
  cleanupIds.users.push(noReportUser._id);
  const noReportToken = jwt.sign({ id: noReportUser._id, email: noReportUser.email }, JWT_SECRET, { expiresIn: '1h' });

  // 3b. Other Reporter User (Has reports.view and reports.build, but is NOT creator of private report)
  const otherReporterRole = await Role.findOneAndUpdate(
    { name: 'Phase16 Other Reporter Role' },
    { name: 'Phase16 Other Reporter Role', permissions: ['reports.view', 'reports.build', 'deals.view'], isSystem: false },
    { upsert: true, new: true }
  );
  cleanupIds.roles.push(otherReporterRole._id);

  const otherReporterUser = await User.findOneAndUpdate(
    { email: 'phase16_otherreporter@test.com' },
    {
      name: 'Phase 16 Other Reporter',
      email: 'phase16_otherreporter@test.com',
      password: 'hashed_password',
      roles: [otherReporterRole._id],
      status: 'active',
    },
    { upsert: true, new: true }
  );
  cleanupIds.users.push(otherReporterUser._id);
  const otherReporterToken = jwt.sign({ id: otherReporterUser._id, email: otherReporterUser.email }, JWT_SECRET, { expiresIn: '1h' });

  // 3c. User with Reports permission but WITHOUT deals.view
  const noDealsRole = await Role.findOneAndUpdate(
    { name: 'Phase16 No Deals Role' },
    { name: 'Phase16 No Deals Role', permissions: ['reports.view', 'reports.build', 'contacts.view'], isSystem: false },
    { upsert: true, new: true }
  );
  cleanupIds.roles.push(noDealsRole._id);

  const noDealsUser = await User.findOneAndUpdate(
    { email: 'phase16_nodeals@test.com' },
    {
      name: 'Phase 16 No Deals',
      email: 'phase16_nodeals@test.com',
      password: 'hashed_password',
      roles: [noDealsRole._id],
      status: 'active',
    },
    { upsert: true, new: true }
  );
  cleanupIds.users.push(noDealsUser._id);
  const noDealsToken = jwt.sign({ id: noDealsUser._id, email: noDealsUser.email }, JWT_SECRET, { expiresIn: '1h' });

  // 4. Seed Pipelines & Stages
  const testPipeline = await Pipeline.create({ name: 'Phase16 Pipeline', isDefault: false });
  cleanupIds.pipelines.push(testPipeline._id);

  const stageWon = await PipelineStage.create({
    pipelineId: testPipeline._id,
    name: 'Stage Alpha',
    order: 1,
    probability: 100,
    isWon: true,
  });
  cleanupIds.pipelineStages.push(stageWon._id);

  const stageLost = await PipelineStage.create({
    pipelineId: testPipeline._id,
    name: 'Stage Beta',
    order: 2,
    probability: 0,
    isLost: true,
  });
  cleanupIds.pipelineStages.push(stageLost._id);

  // 5. Seed Contact
  const testContact = await Contact.create({
    name: 'Sarah Connor',
    email: 'sarah.connor@cyberdyne.com',
    source: 'inbound',
  });
  cleanupIds.contacts.push(testContact._id);

  // 6. Seed Hand-Countable Deals
  // Stage Alpha: Deal 1 ($1,000, USD), Deal 2 ($2,000, USD)
  // Stage Beta: Deal 3 ($3,000, USD), Deal 4 ($4,000, EUR) -> Mixed Currency Fixture
  const deal1 = await Deal.create({
    title: 'Deal 1 Alpha',
    value: 1000,
    currency: 'USD',
    pipelineId: testPipeline._id,
    stageId: stageWon._id,
    contactId: testContact._id,
    ownerId: adminUser._id,
    createdAt: new Date('2026-05-10T12:00:00Z'),
  });
  cleanupIds.deals.push(deal1._id);

  const deal2 = await Deal.create({
    title: 'Deal 2 Alpha',
    value: 2000,
    currency: 'USD',
    pipelineId: testPipeline._id,
    stageId: stageWon._id,
    contactId: testContact._id,
    ownerId: adminUser._id,
    createdAt: new Date('2026-05-15T12:00:00Z'),
  });
  cleanupIds.deals.push(deal2._id);

  const deal3 = await Deal.create({
    title: 'Deal 3 Beta',
    value: 3000,
    currency: 'USD',
    pipelineId: testPipeline._id,
    stageId: stageLost._id,
    contactId: testContact._id,
    ownerId: adminUser._id,
    createdAt: new Date('2026-06-01T12:00:00Z'),
  });
  cleanupIds.deals.push(deal3._id);

  const deal4 = await Deal.create({
    title: 'Deal 4 Beta Euro',
    value: 4000,
    currency: 'EUR',
    pipelineId: testPipeline._id,
    stageId: stageLost._id,
    contactId: testContact._id,
    ownerId: adminUser._id,
    createdAt: new Date('2026-06-10T12:00:00Z'),
  });
  cleanupIds.deals.push(deal4._id);

  assert(true, 'Test users, roles, pipeline, stages, and 4 deals seeded cleanly');

  // -----------------------------------------------------------------
  // GROUP A: Registry & Permission Filtering
  // -----------------------------------------------------------------
  console.log('\n--- GROUP A: Registry & Permission Filtering ---');

  // A1: Registry exports all 8 entities
  const allEntities = Object.keys(REPORT_ENTITIES);
  assert(
    allEntities.length === 8 &&
    ['contacts', 'companies', 'leads', 'deals', 'tickets', 'quotes', 'invoices', 'activities'].every((e) =>
      allEntities.includes(e)
    ),
    'Registry registers all 8 entities: contacts, companies, leads, deals, tickets, quotes, invoices, activities'
  );

  // A2: Wildcard caller gets all entities and all fields
  const adminRegistry = getFilteredRegistry(['*']);
  assert(Object.keys(adminRegistry.entities).length === 8, 'Wildcard admin receives all 8 entities');
  assert(
    adminRegistry.entities.deals.fields.contactId !== undefined,
    'Admin registry includes reference field contactId on deals'
  );

  // A3: Scoped caller gets only permitted entities and permitted reference joins
  const dealsOnlyRegistry = getFilteredRegistry(['deals.view', 'reports.view']);
  assert(
    Object.keys(dealsOnlyRegistry.entities).length === 1 && dealsOnlyRegistry.entities.deals !== undefined,
    'Caller with only deals.view gets deals entity and no other entities'
  );
  assert(
    dealsOnlyRegistry.entities.deals.fields.contactId === undefined,
    'Caller lacking contacts.view has contactId reference field stripped from deals registry'
  );
  assert(
    dealsOnlyRegistry.entities.deals.fields.stageId !== undefined,
    'Caller with deals.view has stageId reference field preserved'
  );
  assert(
    Object.isFrozen(OPERATORS_BY_TYPE) && Object.values(OPERATORS_BY_TYPE).every((ops) => Object.isFrozen(ops)),
    'Final operator table OPERATORS_BY_TYPE is frozen across all field types'
  );
  assert(
    Array.isArray(adminRegistry.entities.activities?.datePresets) &&
      !adminRegistry.entities.activities.datePresets.includes('this_year') &&
      !adminRegistry.entities.activities.datePresets.includes('last_year') &&
      !adminRegistry.entities.activities.datePresets.includes('all_time') &&
      adminRegistry.entities.deals.datePresets.includes('this_year') &&
      adminRegistry.entities.deals.datePresets.includes('last_year'),
    'Registry hides leap-sensitive and unbounded presets (this_year, last_year, all_time) for activities while retaining them for deals'
  );

  const regHttpRes = await fetch(`${BASE_URL}/api/report-builder/registry`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const regHttpJson = await regHttpRes.json();
  const actHttpPresets = regHttpJson?.data?.entities?.activities?.datePresets || [];
  assert(
    regHttpRes.status === 200 &&
      !actHttpPresets.includes('this_year') &&
      !actHttpPresets.includes('last_year') &&
      !actHttpPresets.includes('all_time'),
    'GET /api/report-builder/registry hides this_year, last_year, and all_time presets for activities'
  );

  // -----------------------------------------------------------------
  // GROUP B: Schema & Strict Input Validation
  // -----------------------------------------------------------------
  console.log('\n--- GROUP B: Schema & Strict Input Validation ---');

  // B1: Deep injection rejection ($ or .)
  const mongoInj1 = validateReportDefinition({ entity: 'deals', metric: { aggregation: 'count' }, $where: 'sleep(5000)' }, ['*']);
  assert(!mongoInj1.valid && mongoInj1.status === 400, 'Rejects query with $ prefixed key ($where)');

  const mongoInj2 = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'title', operator: 'equals', value: { '$gt': '' } }] },
    ['*']
  );
  assert(!mongoInj2.valid && mongoInj2.status === 400, 'Rejects query with nested $ operator object in filter value');

  // B2: Unknown property rejection
  const unkProp = validateReportDefinition({ entity: 'deals', metric: { aggregation: 'count' }, customHack: true }, ['*']);
  assert(!unkProp.valid && unkProp.error.includes('Unknown report definition property'), 'unknown property rejected');

  // B3: Caller missing entity permission
  const noPermEntity = validateReportDefinition({ entity: 'tickets', metric: { aggregation: 'count' } }, ['deals.view']);
  assert(!noPermEntity.valid && noPermEntity.status === 403, 'Refuses query with 403 when caller lacks entity permission');

  // B4: Reference join permission leak
  const refLeakFilter = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'contactId', operator: 'equals', value: testContact._id.toString() }] },
    ['deals.view'] // Lacks contacts.view
  );
  assert(!refLeakFilter.valid && refLeakFilter.status === 403, 'Refuses filter by contactId with 403 when caller lacks contacts.view');

  const refLeakGroup = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, groupBy: { field: 'contactId' } },
    ['deals.view'] // Lacks contacts.view
  );
  assert(!refLeakGroup.valid && refLeakGroup.status === 403, 'Refuses group by contactId with 403 when caller lacks contacts.view');

  // B5: Date range exclusivity (cannot have both preset and custom dates)
  const dateExcl = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, dateRange: { preset: 'last_30_days', startDate: '2026-01-01', endDate: '2026-02-01' } },
    ['*']
  );
  assert(!dateExcl.valid && dateExcl.status === 400, 'Rejects dateRange specifying both preset and custom dates');

  // B6: Activities date range checks (default + actual span measured in days)
  const actOmitted = validateReportDefinition(
    { entity: 'activities', metric: { aggregation: 'count' } },
    ['*']
  );
  assert(
    actOmitted.valid && actOmitted.sanitizedDefinition.dateRange?.preset === 'last_90_days',
    'omitted dateRange for activities defaults cleanly to last_90_days'
  );

  const actAllTime = validateReportDefinition(
    { entity: 'activities', metric: { aggregation: 'count' }, dateRange: { preset: 'all_time' } },
    ['*']
  );
  assert(
    !actAllTime.valid && actAllTime.status === 400 && actAllTime.error.includes('cannot exceed 365 days'),
    'activities dateRange with all_time preset rejected with 400 (unbounded span)'
  );

  // Measure span in non-leap year 2026 -> last_year (2025) has 365 days (accepted)
  const actLastYearNonLeap = validateReportDefinition(
    { entity: 'activities', metric: { aggregation: 'count' }, dateRange: { preset: 'last_year' } },
    ['*'],
    { now: new Date('2026-06-01T00:00:00Z') }
  );
  assert(
    actLastYearNonLeap.valid && actLastYearNonLeap.sanitizedDefinition.dateRange?.preset === 'last_year',
    'activities dateRange with last_year preset accepted in non-leap year (365-day span <= 365)'
  );

  // Measure span in 2025 -> last_year (2024 leap year) has 366 days (rejected by span, not preset name)
  const actLastYearLeap = validateReportDefinition(
    { entity: 'activities', metric: { aggregation: 'count' }, dateRange: { preset: 'last_year' } },
    ['*'],
    { now: new Date('2025-06-01T00:00:00Z') }
  );
  assert(
    !actLastYearLeap.valid && actLastYearLeap.status === 400 && actLastYearLeap.error.includes('cannot exceed 365 days'),
    'activities dateRange with last_year preset rejected with 400 in leap year (366-day span > 365)'
  );

  // Measure span for this_year on Dec 31 of leap year 2024 -> 366 days (rejected by span)
  const actThisYearLeap = validateReportDefinition(
    { entity: 'activities', metric: { aggregation: 'count' }, dateRange: { preset: 'this_year' } },
    ['*'],
    { now: new Date('2024-12-31T12:00:00Z') }
  );
  assert(
    !actThisYearLeap.valid && actThisYearLeap.status === 400 && actThisYearLeap.error.includes('cannot exceed 365 days'),
    'activities dateRange with this_year preset rejected with 400 on 366-day leap year (actual span > 365)'
  );

  const actExceed = validateReportDefinition(
    { entity: 'activities', metric: { aggregation: 'count' }, dateRange: { startDate: '2024-01-01', endDate: '2026-01-01' } },
    ['*']
  );
  assert(!actExceed.valid && actExceed.status === 400 && actExceed.error.includes('cannot exceed 365 days'), 'activities custom date range exceeding 365 days rejected with 400');

  // B6b: Removed operator rejected with 400 (e.g. "in" on string field)
  const removedOpVal = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'title', operator: 'in', value: ['Deal 1'] }] },
    ['*']
  );
  assert(!removedOpVal.valid && removedOpVal.status === 400, 'removed operator "in" on string field rejected with 400 by validator');

  const removedOpHttpRes = await fetch(`${BASE_URL}/api/report-builder/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      definition: { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'title', operator: 'in', value: ['Deal 1'] }] },
    }),
  });
  assert(removedOpHttpRes.status === 400, 'removed operator "in" on string field returns HTTP 400 via POST /api/report-builder/run');

  // B7: Filter count cap (max 10)
  const excessFilters = Array.from({ length: 11 }, () => ({ field: 'title', operator: 'equals', value: 'Test' }));
  const filterCap = validateReportDefinition({ entity: 'deals', metric: { aggregation: 'count' }, filters: excessFilters }, ['*']);
  assert(!filterCap.valid && filterCap.status === 400 && filterCap.error.includes('Maximum 10 filters'), 'more than 10 filters rejected');

  // B8: "in" array over 20 items rejected
  const inOver20 = validateReportDefinition(
    {
      entity: 'deals',
      metric: { aggregation: 'count' },
      filters: [
        {
          field: 'stageId',
          operator: 'in',
          value: Array.from({ length: 21 }, () => new mongoose.Types.ObjectId().toString()),
        },
      ],
    },
    ['*']
  );
  assert(
    !inOver20.valid && inOver20.status === 400 && inOver20.error.includes('exceeds maximum of 20 elements'),
    '"in" array over 20 items rejected'
  );

  // B9: Array or object where a scalar is expected rejected (split assertions)
  const objVal = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'title', operator: 'equals', value: { hack: 1 } }] },
    ['*']
  );
  assert(!objVal.valid && objVal.status === 400, 'object where a scalar is expected rejected with 400');

  const arrVal = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'title', operator: 'equals', value: ['array_where_scalar'] }] },
    ['*']
  );
  assert(!arrVal.valid && arrVal.status === 400, 'array where a scalar is expected rejected with 400');

  const nanVal = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'value', operator: 'equals', value: 'not-a-number' }] },
    ['*']
  );
  assert(!nanVal.valid && nanVal.status === 400, 'Rejects non-numeric string for numeric field');

  const boolNumVal = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'value', operator: 'equals', value: true }] },
    ['*']
  );
  assert(!boolNumVal.valid && boolNumVal.status === 400, 'Rejects boolean value for numeric field');

  const badObjId = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'contactId', operator: 'equals', value: '123-bad-id' }] },
    ['*']
  );
  assert(!badObjId.valid && badObjId.status === 400, 'Rejects malformed ObjectId with 400 (never 500)');

  // B10: Field removed from registry fails with clear 400
  const removedFieldVal = validateReportDefinition(
    { entity: 'deals', metric: { aggregation: 'count' }, filters: [{ field: 'removedOldField', operator: 'equals', value: 'xyz' }] },
    ['*']
  );
  assert(
    !removedFieldVal.valid && removedFieldVal.status === 400 && removedFieldVal.error.includes('not found in entity'),
    'a saved report referencing a field removed from the registry fails with a clear 400'
  );

  // B11: Ad-hoc and Shared report RBAC gates for user lacking deals.view
  const adHocRes = await fetch(`${BASE_URL}/api/report-builder/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${noDealsToken}` },
    body: JSON.stringify({ definition: { entity: 'deals', metric: { aggregation: 'count' } } }),
  });
  assert(adHocRes.status === 403, 'user without deals.view receives 403 executing ad-hoc deals report via /run endpoint');

  const sharedDealsRep = await SavedReport.create({
    name: 'Shared Deals For Authz Test',
    entity: 'deals',
    definition: { entity: 'deals', metric: { aggregation: 'count' } },
    visibility: 'shared',
    createdBy: adminUser._id,
  });
  cleanupIds.savedReports.push(sharedDealsRep._id);

  const sharedRunRes = await fetch(`${BASE_URL}/api/report-builder/saved/${sharedDealsRep._id}/run`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${noDealsToken}` },
  });
  assert(sharedRunRes.status === 403, 'user without deals.view receives 403 running shared deals report via /run endpoint');

  // B12: Rejection of reference join through ad-hoc /run when user lacks reference target view permission
  const contactGroupViaRunRes = await fetch(`${BASE_URL}/api/report-builder/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dealsOnlyToken}` },
    body: JSON.stringify({ definition: { entity: 'deals', groupBy: { field: 'contactId' }, metric: { aggregation: 'count' } } }),
  });
  assert(
    contactGroupViaRunRes.status === 403,
    'a user with deals.view but not contacts.view is rejected (not just hidden) when grouping deals by contactId through /run'
  );

  // -----------------------------------------------------------------
  // GROUP C: Query Compiler & Hand-Countable Calculations
  // -----------------------------------------------------------------
  console.log('\n--- GROUP C: Aggregation Pipeline Compiler & Hand-Countable Calculations ---');

  // C1: Hand-countable Count aggregation grouped by Stage
  // Expect 2 in Stage Alpha, 2 in Stage Beta
  const countRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'pipelineId', operator: 'equals', value: testPipeline._id.toString() }],
    groupBy: { field: 'stageId' },
    metric: { aggregation: 'count' },
    chartType: 'bar',
  });
  assert(countRun.data.length === 2, 'Group by stage returns 2 bucket rows');
  const alphaRow = countRun.data.find((r) => r.label === 'Stage Alpha');
  const betaRow = countRun.data.find((r) => r.label === 'Stage Beta');
  assert(alphaRow && alphaRow.value === 2, 'Stage Alpha count is exactly 2');
  assert(betaRow && betaRow.value === 2, 'Stage Beta count is exactly 2');
  assert(countRun.summary.total === 4, 'Total deal count summary is 4');

  // C2: Hand-countable Sum aggregation on Deal value grouped by Stage
  // Stage Alpha deals: $1,000 + $2,000 = $3,000
  // Stage Beta deals: $3,000 + $4,000 = $7,000
  const sumRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'pipelineId', operator: 'equals', value: testPipeline._id.toString() }],
    groupBy: { field: 'stageId' },
    metric: { aggregation: 'sum', field: 'value' },
    chartType: 'bar',
  });
  const alphaSumRow = sumRun.data.find((r) => r.label === 'Stage Alpha');
  const betaSumRow = sumRun.data.find((r) => r.label === 'Stage Beta');
  assert(alphaSumRow && alphaSumRow.value === 3000, 'Stage Alpha sum value is exactly 3000');
  assert(betaSumRow && betaSumRow.value === 7000, 'Stage Beta sum value is exactly 7000');

  // C3: Hand-countable Avg, Min, Max aggregations
  const avgRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'stageId', operator: 'equals', value: stageWon._id.toString() }],
    groupBy: { field: 'stageId' },
    metric: { aggregation: 'avg', field: 'value' },
    chartType: 'bar',
  });
  assert(avgRun.data[0]?.value === 1500, 'Stage Alpha average value is exactly 1500 ((1000 + 2000)/2)');

  const minRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'stageId', operator: 'equals', value: stageWon._id.toString() }],
    groupBy: { field: 'stageId' },
    metric: { aggregation: 'min', field: 'value' },
    chartType: 'bar',
  });
  assert(minRun.data[0]?.value === 1000, 'Stage Alpha min value is exactly 1000');

  const maxRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'stageId', operator: 'equals', value: stageWon._id.toString() }],
    groupBy: { field: 'stageId' },
    metric: { aggregation: 'max', field: 'value' },
    chartType: 'bar',
  });
  assert(maxRun.data[0]?.value === 2000, 'Stage Alpha max value is exactly 2000');

  // C4: Un-grouped / KPI aggregation
  const kpiRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'pipelineId', operator: 'equals', value: testPipeline._id.toString() }],
    groupBy: null,
    metric: { aggregation: 'count' },
    chartType: 'kpi',
  });
  assert(kpiRun.summary.total === 4, 'Un-grouped KPI report returns total count = 4');
  assert(kpiRun.data.length === 1 && kpiRun.data[0].key === 'Total', 'Un-grouped KPI data has single Total item');

  // C5: Post-group reference lookups label formatting
  // Real reference labels matched
  assert(alphaRow.label === 'Stage Alpha', 'Reference lookup resolved ObjectId to real PipelineStage name');

  // C6: Literal regex escaping for contains
  // Create deal with special regex chars: Deal (Special [Test] + $100)
  const regexDeal = await Deal.create({
    title: 'Deal (Special [Test] + $100)',
    value: 500,
    currency: 'USD',
    pipelineId: testPipeline._id,
    stageId: stageWon._id,
    ownerId: adminUser._id,
  });
  cleanupIds.deals.push(regexDeal._id);

  const containsRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'title', operator: 'contains', value: '(Special [Test]' }],
    groupBy: null,
    metric: { aggregation: 'count' },
  });
  assert(containsRun.summary.total === 1, 'Contains filter safely escapes regex metacharacters and matches exact string');

  // C7: maxTimeMS timeout returns friendly error
  let maxTimeFriendly = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await executeReport(
        {
          entity: 'deals',
          filters: [],
          groupBy: { field: 'stageId' },
          metric: { aggregation: 'count' },
        },
        {
          maxTimeMS: 1,
          slowStage: {
            $lookup: {
              from: 'auditlogs',
              pipeline: [{ $sort: { createdAt: -1 } }],
              as: '_slow',
            },
          },
        }
      );
    } catch (err) {
      if (err.message.includes('Query timed out') && err.message.includes('Please refine your date range or filters')) {
        maxTimeFriendly = true;
        break;
      }
    }
  }
  assert(maxTimeFriendly, 'maxTimeMS timeout returns the friendly error (simulate with a very small maxTimeMS or a slow stage)');

  // C8: Bucket cap with correct "Other" for count/sum, and "Other" omitted / truncated:true for avg
  const capDeals = [];
  for (let i = 0; i < 52; i++) {
    capDeals.push({
      title: `CapDeal_${String(i).padStart(2, '0')}`,
      value: 10,
      currency: 'USD',
      pipelineId: testPipeline._id,
      stageId: stageWon._id,
      ownerId: adminUser._id,
    });
  }
  const insertedCapDeals = await Deal.insertMany(capDeals);
  for (const d of insertedCapDeals) cleanupIds.deals.push(d._id);

  const capCountRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'title', operator: 'starts_with', value: 'CapDeal_' }],
    groupBy: { field: 'title' },
    metric: { aggregation: 'count' },
  });
  const capSumRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'title', operator: 'starts_with', value: 'CapDeal_' }],
    groupBy: { field: 'title' },
    metric: { aggregation: 'sum', field: 'value' },
  });
  const capAvgRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'title', operator: 'starts_with', value: 'CapDeal_' }],
    groupBy: { field: 'title' },
    metric: { aggregation: 'avg', field: 'value' },
  });

  const otherCountRow = capCountRun.data.find((r) => r.key === '__other__');
  const otherSumRow = capSumRun.data.find((r) => r.key === '__other__');
  const avgHasOther = capAvgRun.data.some((r) => r.key === '__other__');

  assert(otherCountRow && otherCountRow.value === 2, 'bucket cap combines remainder into "Other" bucket for count aggregation');
  assert(otherSumRow && otherSumRow.value === 20, 'bucket cap combines remainder into "Other" bucket for sum aggregation');
  assert(!avgHasOther && capAvgRun.truncated === true, 'bucket cap omits "Other" bucket and flags truncated: true for avg aggregation');

  // C9: Date group-by truncation is chronological
  const dateGroupRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'pipelineId', operator: 'equals', value: testPipeline._id.toString() }],
    groupBy: { field: 'createdAt', interval: 'month' },
    metric: { aggregation: 'count' },
  });
  const isChronological = dateGroupRun.data.every((r, idx) => idx === 0 || r.key >= dateGroupRun.data[idx - 1].key);
  assert(dateGroupRun.data.length > 0 && isChronological, 'date group-by truncation is chronological');

  // C10: "(none)" and "(Deleted)" labels
  const deletedContactId = new mongoose.Types.ObjectId();
  const noneDeal = await Deal.create({
    title: 'Deal Without Contact None',
    value: 100,
    currency: 'USD',
    pipelineId: testPipeline._id,
    stageId: stageWon._id,
    contactId: null,
    ownerId: adminUser._id,
  });
  cleanupIds.deals.push(noneDeal._id);

  const deletedDeal = await Deal.create({
    title: 'Deal With Deleted Contact Tag',
    value: 200,
    currency: 'USD',
    pipelineId: testPipeline._id,
    stageId: stageWon._id,
    contactId: deletedContactId,
    ownerId: adminUser._id,
  });
  cleanupIds.deals.push(deletedDeal._id);

  const noneDeletedRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'title', operator: 'starts_with', value: 'Deal With' }],
    groupBy: { field: 'contactId' },
    metric: { aggregation: 'count' },
  });
  const hasNoneLabel = noneDeletedRun.data.some((r) => r.label === '(none)');
  const hasDeletedLabel = noneDeletedRun.data.some((r) => r.label === '(Deleted)');
  assert(hasNoneLabel, 'unassigned reference field resolves to "(none)" label');
  assert(hasDeletedLabel, 'reference to deleted or nonexistent document resolves to "(Deleted)" label');

  // C11: Date equals / not_equals "on this day" in UTC (strict midnight boundary verification)
  const boundaryDocs = await Deal.insertMany([
    {
      title: 'DateBoundary_20260515_Before',
      value: 100,
      currency: 'USD',
      pipelineId: testPipeline._id,
      stageId: stageWon._id,
      ownerId: adminUser._id,
      createdAt: new Date('2026-05-14T23:59:59.999Z'),
    },
    {
      title: 'DateBoundary_20260515_Start',
      value: 100,
      currency: 'USD',
      pipelineId: testPipeline._id,
      stageId: stageWon._id,
      ownerId: adminUser._id,
      createdAt: new Date('2026-05-15T00:00:00.000Z'),
    },
    {
      title: 'DateBoundary_20260515_End',
      value: 100,
      currency: 'USD',
      pipelineId: testPipeline._id,
      stageId: stageWon._id,
      ownerId: adminUser._id,
      createdAt: new Date('2026-05-15T23:59:59.999Z'),
    },
    {
      title: 'DateBoundary_20260515_After',
      value: 100,
      currency: 'USD',
      pipelineId: testPipeline._id,
      stageId: stageWon._id,
      ownerId: adminUser._id,
      createdAt: new Date('2026-05-16T00:00:00.000Z'),
    },
  ]);
  for (const d of boundaryDocs) cleanupIds.deals.push(d._id);

  const dateEqualsRun = await executeReport({
    entity: 'deals',
    filters: [
      { field: 'title', operator: 'starts_with', value: 'DateBoundary_20260515_' },
      { field: 'createdAt', operator: 'equals', value: '2026-05-15' },
    ],
    groupBy: { field: 'title' },
    metric: { aggregation: 'count' },
  });
  const eqTitles = dateEqualsRun.data.map((r) => r.label);
  assert(
    dateEqualsRun.summary.total === 2 &&
      eqTitles.includes('DateBoundary_20260515_Start') &&
      eqTitles.includes('DateBoundary_20260515_End') &&
      !eqTitles.includes('DateBoundary_20260515_Before') &&
      !eqTitles.includes('DateBoundary_20260515_After'),
    'date filter equals matches only that UTC day (includes May 15 00:00-23:59, excludes May 14/16)'
  );

  const dateNotEqualsRun = await executeReport({
    entity: 'deals',
    filters: [
      { field: 'title', operator: 'starts_with', value: 'DateBoundary_20260515_' },
      { field: 'createdAt', operator: 'not_equals', value: '2026-05-15' },
    ],
    groupBy: { field: 'title' },
    metric: { aggregation: 'count' },
  });
  const neqTitles = dateNotEqualsRun.data.map((r) => r.label);
  assert(
    dateNotEqualsRun.summary.total === 2 &&
      neqTitles.includes('DateBoundary_20260515_Before') &&
      neqTitles.includes('DateBoundary_20260515_After') &&
      !neqTitles.includes('DateBoundary_20260515_Start') &&
      !neqTitles.includes('DateBoundary_20260515_End'),
    'date filter not_equals excludes only that UTC day (retains May 14/16, excludes May 15)'
  );

  // C12: Activities omitted dateRange applies 90-day default during query execution
  const nowMs = Date.now();
  const actRecent = await Activity.create({
    type: 'call',
    title: 'P16_Activity_Recent_5d',
    relatedToType: 'contact',
    relatedToId: testContact._id,
    ownerId: adminUser._id,
    createdAt: new Date(nowMs - 5 * 24 * 60 * 60 * 1000),
  });
  const actOld95 = await Activity.create({
    type: 'call',
    title: 'P16_Activity_Old_95d',
    relatedToType: 'contact',
    relatedToId: testContact._id,
    ownerId: adminUser._id,
    createdAt: new Date(nowMs - 95 * 24 * 60 * 60 * 1000),
  });
  cleanupIds.activities.push(actRecent._id, actOld95._id);

  const actOmittedDef = validateReportDefinition(
    {
      entity: 'activities',
      filters: [{ field: 'title', operator: 'starts_with', value: 'P16_Activity_' }],
      groupBy: null,
      metric: { aggregation: 'count' },
    },
    ['*']
  );
  const actOmittedRun = await executeReport(actOmittedDef.sanitizedDefinition);
  assert(
    actOmittedRun.summary.total === 1,
    'activities omitted dateRange executes with 90-day default window (includes 5d record, excludes 95d record)'
  );

  // -----------------------------------------------------------------
  // GROUP D: Mixed Currency Detection & Safety
  // -----------------------------------------------------------------
  console.log('\n--- GROUP D: Mixed Currency Detection & Safety ---');

  // D1: Filtered set across all 4 deals has USD and EUR
  const mixedRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'pipelineId', operator: 'equals', value: testPipeline._id.toString() }],
    groupBy: { field: 'stageId' },
    metric: { aggregation: 'sum', field: 'value' },
  });
  assert(mixedRun.mixedCurrency === true, 'Detects multiple currencies and returns mixedCurrency: true');
  assert(
    Array.isArray(mixedRun.currencies) &&
    mixedRun.currencies.includes('USD') &&
    mixedRun.currencies.includes('EUR'),
    'mixedCurrency payload reports detected currencies ["USD", "EUR"]'
  );

  // D2: Filtered set with single currency returns mixedCurrency: false
  const singleCurrRun = await executeReport({
    entity: 'deals',
    filters: [{ field: 'currency', operator: 'equals', value: 'USD' }],
    groupBy: { field: 'stageId' },
    metric: { aggregation: 'sum', field: 'value' },
  });
  assert(singleCurrRun.mixedCurrency === false, 'Single currency dataset returns mixedCurrency: false');

  // -----------------------------------------------------------------
  // GROUP E: Saved Reports CRUD, Access Control & Privacy
  // -----------------------------------------------------------------
  console.log('\n--- GROUP E: Saved Reports CRUD, Access Control & Privacy ---');

  // E1: Create private report by Deals Only User
  const savedRep1 = await SavedReport.create({
    name: 'Private Deals Pipeline Report',
    description: 'Deals grouped by stage',
    entity: 'deals',
    definition: {
      entity: 'deals',
      filters: [{ field: 'pipelineId', operator: 'equals', value: testPipeline._id.toString() }],
      groupBy: { field: 'stageId' },
      metric: { aggregation: 'count' },
      chartType: 'bar',
    },
    visibility: 'private',
    createdBy: dealsOnlyUser._id,
  });
  cleanupIds.savedReports.push(savedRep1._id);

  assert(savedRep1._id !== undefined, 'SavedReport document persisted with ObjectId');

  // E2: Creator can fetch private report
  const creatorGet = await fetch(`${BASE_URL}/api/report-builder/saved/${savedRep1._id}`, {
    headers: { Authorization: `Bearer ${dealsOnlyToken}` },
  });
  assert(creatorGet.status === 200, 'Creator can fetch private report (200 OK)');

  // E3: Non-creator receives 404 Not Found for private report across all operations (GET, PUT, DELETE, run, export)
  const nonCreatorGet = await fetch(`${BASE_URL}/api/report-builder/saved/${savedRep1._id}`, {
    headers: { Authorization: `Bearer ${otherReporterToken}` },
  });
  assert(nonCreatorGet.status === 404, 'Non-creator receives 404 Not Found for private report GET');

  const nonCreatorPut = await fetch(`${BASE_URL}/api/report-builder/saved/${savedRep1._id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherReporterToken}` },
    body: JSON.stringify({ name: 'Hacked Name' }),
  });
  assert(nonCreatorPut.status === 404, 'Non-creator receives 404 Not Found attempting to update private report PUT');

  const nonCreatorDel = await fetch(`${BASE_URL}/api/report-builder/saved/${savedRep1._id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${otherReporterToken}` },
  });
  assert(nonCreatorDel.status === 404, 'Non-creator receives 404 Not Found attempting to delete private report DELETE');

  const nonCreatorRun = await fetch(`${BASE_URL}/api/report-builder/saved/${savedRep1._id}/run`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${otherReporterToken}` },
  });
  assert(nonCreatorRun.status === 404, 'Non-creator receives 404 Not Found attempting to run private report POST /run');

  const nonCreatorExp = await fetch(`${BASE_URL}/api/report-builder/saved/${savedRep1._id}/export`, {
    headers: { Authorization: `Bearer ${otherReporterToken}` },
  });
  assert(nonCreatorExp.status === 404, 'Non-creator receives 404 Not Found attempting to export private report GET /export');

  // E4: Admin wildcard can access private report
  const adminGet = await fetch(`${BASE_URL}/api/report-builder/saved/${savedRep1._id}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert(adminGet.status === 200, 'Admin wildcard can access any private report (200 OK)');

  // E5: Non-creator receives 403 Forbidden attempting to update or delete a SHARED report they can see
  const sharedRep = await SavedReport.create({
    name: 'Shared Report For Permission Test',
    description: 'Shared deals report',
    entity: 'deals',
    definition: {
      entity: 'deals',
      metric: { aggregation: 'count' },
      chartType: 'kpi',
    },
    visibility: 'shared',
    createdBy: dealsOnlyUser._id,
  });
  cleanupIds.savedReports.push(sharedRep._id);

  const nonCreatorSharedPut = await fetch(`${BASE_URL}/api/report-builder/saved/${sharedRep._id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherReporterToken}` },
    body: JSON.stringify({ name: 'Attempted Shared Name Change' }),
  });
  assert(nonCreatorSharedPut.status === 403, 'Non-creator receives 403 Forbidden attempting to update shared report PUT');

  const nonCreatorSharedDel = await fetch(`${BASE_URL}/api/report-builder/saved/${sharedRep._id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${otherReporterToken}` },
  });
  assert(nonCreatorSharedDel.status === 403, 'Non-creator receives 403 Forbidden attempting to delete shared report DELETE');

  // E5b: Non-creator receives 200 OK on GET, POST /run, and GET /export for a SHARED report
  const nonCreatorSharedGet = await fetch(`${BASE_URL}/api/report-builder/saved/${sharedRep._id}`, {
    headers: { Authorization: `Bearer ${otherReporterToken}` },
  });
  assert(nonCreatorSharedGet.status === 200, 'Non-creator receives 200 OK for shared report GET');

  const nonCreatorSharedRun = await fetch(`${BASE_URL}/api/report-builder/saved/${sharedRep._id}/run`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${otherReporterToken}` },
  });
  assert(nonCreatorSharedRun.status === 200, 'Non-creator receives 200 OK running shared report POST /run');

  const nonCreatorSharedExp = await fetch(`${BASE_URL}/api/report-builder/saved/${sharedRep._id}/export`, {
    headers: { Authorization: `Bearer ${otherReporterToken}` },
  });
  assert(nonCreatorSharedExp.status === 200, 'Non-creator receives 200 OK exporting shared report GET /export');

  // E6: Server-side re-validation on every run
  // Create report that groups deals by contactId (saved by admin who has all permissions)
  const contactGroupReport = await SavedReport.create({
    name: 'Deals Grouped by Contact',
    entity: 'deals',
    definition: {
      entity: 'deals',
      groupBy: { field: 'contactId' },
      metric: { aggregation: 'count' },
      chartType: 'bar',
    },
    visibility: 'shared',
    createdBy: adminUser._id,
  });
  cleanupIds.savedReports.push(contactGroupReport._id);

  // When dealsOnlyUser runs this report, server must re-validate and reject because they lack contacts.view
  const revalRunRes = await fetch(`${BASE_URL}/api/report-builder/saved/${contactGroupReport._id}/run`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${dealsOnlyToken}` },
  });
  assert(
    revalRunRes.status === 403,
    'Server-side re-validation rejects saved report run (403) when caller lacks view permission on reference join'
  );

  // -----------------------------------------------------------------
  // GROUP F: Formula Injection Neutralization in CSV Export
  // -----------------------------------------------------------------
  console.log('\n--- GROUP F: Formula Injection Neutralization in CSV Export ---');

  // F1: escapeCsvField neutralizes formula starting chars
  const formulaCell = '=1+2';
  assert(escapeCsvField(formulaCell) === "'=1+2", 'escapeCsvField neutralizes formula starting with = with single quote prefix');

  const legitNeg = '-50';
  assert(escapeCsvField(legitNeg) === '-50', 'escapeCsvField does not mangle legitimate negative number');

  const legitPhone = '+91 9876543210';
  assert(escapeCsvField(legitPhone) === '+91 9876543210', 'escapeCsvField does not mangle legitimate phone number');

  // F2: Verify CSV Export endpoint headers & content
  const exportRes = await fetch(`${BASE_URL}/api/report-builder/saved/${savedRep1._id}/export`, {
    headers: { Authorization: `Bearer ${dealsOnlyToken}` },
  });
  assert(exportRes.status === 200, 'GET /api/report-builder/saved/[id]/export returns 200 OK');
  assert(
    exportRes.headers.get('content-type')?.includes('text/csv'),
    'Export response content-type is text/csv'
  );
  assert(
    exportRes.headers.get('content-disposition')?.includes('attachment; filename='),
    'Export response content-disposition is attachment'
  );

  const csvBody = await exportRes.text();
  assert(csvBody.includes('Stage Alpha'), 'Exported CSV body includes Stage Alpha data');
  assert(csvBody.includes('Stage Beta'), 'Exported CSV body includes Stage Beta data');

  // -----------------------------------------------------------------
  // GROUP G: Rate Limiting & Clean Teardown
  // -----------------------------------------------------------------
  console.log('\n--- GROUP G: Rate Limiting & Clean Teardown ---');

  // G1: Test in-memory rate limiter logic
  const testUserId = 'test-rate-limit-user-123';
  let lastAllowed = true;
  for (let i = 0; i < 30; i++) {
    const res = checkReportRateLimit(testUserId, 30);
    lastAllowed = res.allowed;
  }
  assert(lastAllowed === true, 'First 30 executions within 1-minute window are allowed');

  const call31 = checkReportRateLimit(testUserId, 30);
  assert(call31.allowed === false, '31st execution within 1-minute window is rejected by rate limiter (429)');

  // G2: Teardown
  await Deal.deleteMany({ _id: { $in: cleanupIds.deals } });
  await Activity.deleteMany({ _id: { $in: cleanupIds.activities } });
  await Contact.deleteMany({ _id: { $in: cleanupIds.contacts } });
  await PipelineStage.deleteMany({ _id: { $in: cleanupIds.pipelineStages } });
  await Pipeline.deleteMany({ _id: { $in: cleanupIds.pipelines } });
  await SavedReport.deleteMany({ _id: { $in: cleanupIds.savedReports } });
  await User.deleteMany({ _id: { $in: cleanupIds.users } });
  await Role.deleteMany({ _id: { $in: cleanupIds.roles } });

  assert(true, 'Test fixtures safely cleaned up from database');

  console.log('\n======================================================');
  console.log(`CRM PHASE 16 TEST SUMMARY: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

runPhase16Tests().catch((err) => {
  console.error('Test suite error:', err);
  process.exit(1);
});
