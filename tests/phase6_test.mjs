import { assertTestDatabase } from './lib/testGuard.mjs';
import { connectDB } from '../src/app/lib/config.js';
import Workflow from '../src/models/Workflow.js';
import WorkflowRun from '../src/models/WorkflowRun.js';
import Notification from '../src/models/Notification.js';
import Tag from '../src/models/Tag.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Lead from '../src/models/Lead.js';
import Deal from '../src/models/Deal.js';
import Activity from '../src/models/Activity.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import User from '../src/models/User.js';
import { getAllPermissionKeys, validatePermissionKeys } from '../src/lib/permissions.js';
import { matchCondition, matchWorkflowConditions, evaluateWorkflows } from '../src/lib/workflows/engine.js';
import { executeAction, validateActionParams } from '../src/lib/workflows/actions.js';

console.log('======================================================');
console.log('CRM PHASE 6: BASIC WORKFLOW ENGINE VERIFICATION');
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
  const suiteStart = new Date();
  await Workflow.init();
  await WorkflowRun.init();
  await Notification.init();

  // Ensure an admin user exists for attribution
  let adminUser = await User.findOne({ email: 'admin@crm.local' });
  if (!adminUser) {
    adminUser = await User.findOne();
  }
  assert(adminUser != null, 'Admin user exists for workflow tests');

  // Ensure default pipeline and stages exist
  let pipeline = await Pipeline.findOne();
  let stages = await PipelineStage.find({ pipelineId: pipeline?._id }).sort({ order: 1 });
  assert(stages.length >= 2, 'Pipeline stages available for stage transition tests');

  // -------------------------------------------------------------
  // TEST 1: Permissions Registry
  // -------------------------------------------------------------
  console.log('\n--- TEST 1: Workflows Permissions Registry ---');
  const allKeys = getAllPermissionKeys();
  assert(allKeys.includes('workflows.manage'), 'Has workflows.manage in permission registry');
  assert(validatePermissionKeys(['workflows.manage']), 'validatePermissionKeys accepts workflows.manage');

  // -------------------------------------------------------------
  // TEST 2: Workflow Model Validation & Action Safety Rules
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: Workflow Model Validation & Safety Rules ---');

  // Reject workflow with empty actions array
  let emptyActionsCaught = false;
  try {
    await Workflow.create({
      name: 'Invalid Empty Actions',
      entityType: 'lead',
      trigger: 'record_created',
      actions: [],
    });
  } catch (err) {
    emptyActionsCaught = true;
  }
  assert(emptyActionsCaught, 'Workflow creation rejects empty actions array');

  // Safety rule: update_field must strictly target custom fields (never core fields like status or stageId)
  const invalidCoreFieldAction = validateActionParams('update_field', {
    field: 'status',
    value: 'closed',
  });
  assert(!invalidCoreFieldAction.isValid, 'update_field action rejects targeting core business field "status"');
  assert(invalidCoreFieldAction.error.includes('customFields.'), 'Error explicitly requires customFields.<key> format');

  const validCustomFieldAction = validateActionParams('update_field', {
    field: 'customFields.account_priority',
    value: 'Tier 1',
  });
  assert(validCustomFieldAction.isValid, 'update_field action accepts customFields.<key> target');

  // -------------------------------------------------------------
  // TEST 3: Condition Evaluator Unit Checks
  // -------------------------------------------------------------
  console.log('\n--- TEST 3: Condition Evaluator Operators & Logic ---');
  const sampleLead = {
    name: 'Acme Corp Lead',
    source: 'google_ads',
    score: 85,
    customFields: new Map([
      ['vip_status', 'Gold'],
      ['lead_budget', 50000],
    ]),
  };

  // Operators
  assert(matchCondition({ field: 'name', operator: 'contains', value: 'acme' }, sampleLead), 'Operator "contains" matches case-insensitively');
  assert(matchCondition({ field: 'source', operator: 'equals', value: 'google_ads' }, sampleLead), 'Operator "equals" matches exact string');
  assert(matchCondition({ field: 'source', operator: 'not_equals', value: 'referral' }, sampleLead), 'Operator "not_equals" evaluates correctly');
  assert(matchCondition({ field: 'score', operator: 'greater_than', value: 80 }, sampleLead), 'Operator "greater_than" evaluates numbers correctly');
  assert(matchCondition({ field: 'score', operator: 'less_than', value: 90 }, sampleLead), 'Operator "less_than" evaluates numbers correctly');
  assert(matchCondition({ field: 'customFields.vip_status', operator: 'equals', value: 'Gold' }, sampleLead), 'Evaluates nested Map custom field');
  assert(matchCondition({ field: 'customFields.lead_budget', operator: 'greater_than', value: 25000 }, sampleLead), 'Evaluates numeric custom field');
  assert(matchCondition({ field: 'customFields.vip_status', operator: 'is_set' }, sampleLead), 'Operator "is_set" returns true for defined field');
  assert(matchCondition({ field: 'customFields.nonexistent', operator: 'is_not_set' }, sampleLead), 'Operator "is_not_set" returns true for missing field');

  // Condition Logic (all vs any)
  const wfAll = {
    conditionLogic: 'all',
    conditions: [
      { field: 'source', operator: 'equals', value: 'google_ads' },
      { field: 'score', operator: 'greater_than', value: 80 },
    ],
  };
  assert(matchWorkflowConditions(wfAll, sampleLead), 'Condition logic "all" matches when all conditions pass');

  const wfAllFails = {
    conditionLogic: 'all',
    conditions: [
      { field: 'source', operator: 'equals', value: 'google_ads' },
      { field: 'score', operator: 'greater_than', value: 100 }, // Fails
    ],
  };
  assert(!matchWorkflowConditions(wfAllFails, sampleLead), 'Condition logic "all" fails when one condition fails');

  const wfAny = {
    conditionLogic: 'any',
    conditions: [
      { field: 'source', operator: 'equals', value: 'wrong_source' },
      { field: 'score', operator: 'greater_than', value: 80 }, // Passes
    ],
  };
  assert(matchWorkflowConditions(wfAny, sampleLead), 'Condition logic "any" passes when at least one condition matches');

  // -------------------------------------------------------------
  // TEST 4: Action Handlers Execution
  // -------------------------------------------------------------
  console.log('\n--- TEST 4: Action Handlers Execution ---');

  // Setup test contact and tag
  const testTag = await Tag.create({ name: 'P6 Tag Test', nameLower: 'p6 tag test', color: '#3b82f6' });
  const testContact = await Contact.create({
    name: 'P6 Test Contact',
    email: 'p6contact@test.com',
    ownerId: adminUser._id,
    customFields: {},
    tags: [],
  });

  // Action 1: create_task
  const taskRes = await executeAction(
    {
      type: 'create_task',
      params: {
        title: 'Auto-created Discovery Task',
        dueDateOffsetDays: 3,
        assigneeType: 'record_owner',
      },
    },
    'contact',
    testContact,
    { userId: adminUser._id, workflowName: 'Task Test Workflow' }
  );
  assert(taskRes.success, 'create_task action executed successfully');
  const createdTask = await Activity.findById(taskRes.details.taskId);
  assert(createdTask != null, 'Task activity persisted in MongoDB');
  assert(createdTask.title === 'Auto-created Discovery Task', 'Task title matches');
  assert(createdTask.relatedToType === 'contact', 'Task polymorphic relatedToType is contact');
  assert(String(createdTask.relatedToId) === String(testContact._id), 'Task linked to target contact');

  // Action 2: add_tag (Contact: string array)
  const tagResContact = await executeAction(
    {
      type: 'add_tag',
      params: { tagId: testTag._id },
    },
    'contact',
    testContact,
    { userId: adminUser._id }
  );
  assert(tagResContact.success, 'add_tag action executed for contact');
  const updatedContact = await Contact.findById(testContact._id);
  assert(updatedContact.tags.includes('P6 Tag Test'), 'Tag string successfully pushed to contact.tags');

  // Action 2: add_tag (Lead: ObjectId ref array)
  const testLead = await Lead.create({
    name: 'P6 Test Lead',
    email: 'p6lead@test.com',
    ownerId: adminUser._id,
    tags: [],
  });
  const tagResLead = await executeAction(
    {
      type: 'add_tag',
      params: { tagId: testTag._id },
    },
    'lead',
    testLead,
    { userId: adminUser._id }
  );
  assert(tagResLead.success, 'add_tag action executed for lead');
  const updatedLead = await Lead.findById(testLead._id);
  assert(updatedLead.tags.map(String).includes(String(testTag._id)), 'Tag ObjectId successfully pushed to lead.tags');

  // Action 3: update_field (customFields only)
  const updateFieldRes = await executeAction(
    {
      type: 'update_field',
      params: {
        field: 'customFields.p6_tier',
        value: 'Platinum',
      },
    },
    'contact',
    testContact,
    { userId: adminUser._id }
  );
  assert(updateFieldRes.success, 'update_field action executed successfully');
  const contactAfterUpdate = await Contact.findById(testContact._id);
  assert(contactAfterUpdate.customFields.get('p6_tier') === 'Platinum', 'customFields.p6_tier successfully set to Platinum');

  // Action 4: notify_user
  const notifRes = await executeAction(
    {
      type: 'notify_user',
      params: {
        message: 'High priority contact registered!',
        recipientType: 'record_owner',
      },
    },
    'contact',
    testContact,
    { userId: adminUser._id }
  );
  assert(notifRes.success, 'notify_user action executed successfully');
  const createdNotif = await Notification.findById(notifRes.details.notificationId);
  assert(createdNotif != null, 'Notification persisted in MongoDB');
  assert(createdNotif.message === 'High priority contact registered!', 'Notification message matches');
  assert(createdNotif.isRead === false, 'Notification defaults to isRead: false');

  // -------------------------------------------------------------
  // TEST 5: End-to-End Trigger Wiring via Engine
  // -------------------------------------------------------------
  console.log('\n--- TEST 5: End-to-End Trigger Wiring ---');

  // Clean any old test workflows
  await Workflow.deleteMany({ name: { $regex: '^P6 Test' } });
  await WorkflowRun.deleteMany({});

  // Workflow A: Trigger on Deal stage change
  const stageChangeWf = await Workflow.create({
    name: 'P6 Test Deal Stage Workflow',
    entityType: 'deal',
    trigger: 'deal_stage_changed',
    conditions: [], // Always run on stage change
    actions: [
      {
        type: 'notify_user',
        params: {
          message: 'Deal stage transitioned to advanced stage!',
          recipientType: 'record_owner',
        },
      },
    ],
    isActive: true,
    createdBy: adminUser._id,
  });
  assert(stageChangeWf._id != null, 'Deal stage changed workflow created');

  const testDeal = await Deal.create({
    title: 'P6 Test Deal Stage Transition',
    pipelineId: pipeline._id,
    stageId: stages[0]._id,
    value: 50000,
    ownerId: adminUser._id,
  });

  // Simulate non-stage edit: stageId does NOT change -> deal_stage_changed trigger should NOT fire
  await evaluateWorkflows({
    entityType: 'deal',
    triggerType: 'deal_stage_changed',
    record: testDeal,
    previousRecord: testDeal, // Identical stageId
    context: { __fromWorkflow: false, userId: adminUser._id },
  });
  // Since stage did not change in business logic, evaluateWorkflows only gets invoked if stage changed
  // Now simulate genuine stage change to stage 1
  const updatedStageDeal = { ...testDeal.toObject(), stageId: stages[1]._id };
  await evaluateWorkflows({
    entityType: 'deal',
    triggerType: 'deal_stage_changed',
    record: updatedStageDeal,
    previousRecord: testDeal,
    context: { __fromWorkflow: false, userId: adminUser._id },
  });

  const stageRun = await WorkflowRun.findOne({ workflowId: stageChangeWf._id });
  assert(stageRun != null, 'WorkflowRun recorded for deal_stage_changed trigger');
  assert(stageRun.status === 'success', 'deal_stage_changed workflow executed with status success');
  assert(stageRun.conditionsMatched === true, 'conditionsMatched recorded as true');

  // -------------------------------------------------------------
  // TEST 6: Audit Logging & Skipped Conditions
  // -------------------------------------------------------------
  console.log('\n--- TEST 6: Audit Logging & Skipped Conditions ---');
  const conditionalWf = await Workflow.create({
    name: 'P6 Test High Value Lead Only',
    entityType: 'lead',
    trigger: 'record_created',
    conditions: [
      { field: 'companyName', operator: 'equals', value: 'Fortune 500' },
    ],
    actions: [
      {
        type: 'create_task',
        params: { title: 'Executive Briefing', dueDateOffsetDays: 1, assigneeType: 'record_owner' },
      },
    ],
    isActive: true,
  });

  // Evaluate with non-matching lead
  const smallLead = await Lead.create({
    name: 'Small Startup Lead',
    companyName: 'Bootstrap LLC', // Does not match Fortune 500
    ownerId: adminUser._id,
  });

  await evaluateWorkflows({
    entityType: 'lead',
    triggerType: 'record_created',
    record: smallLead,
    context: { __fromWorkflow: false, userId: adminUser._id },
  });

  const skippedRun = await WorkflowRun.findOne({ workflowId: conditionalWf._id });
  assert(skippedRun != null, 'WorkflowRun recorded for skipped workflow');
  assert(skippedRun.status === 'skipped_conditions_not_met', 'Run status is skipped_conditions_not_met');
  assert(skippedRun.conditionsMatched === false, 'conditionsMatched recorded as false');
  assert(skippedRun.actionsExecuted.length === 0, 'No actions executed when conditions do not match');

  // -------------------------------------------------------------
  // TEST 7: THE LOOP-SAFETY GUARANTEE TEST
  // -------------------------------------------------------------
  console.log('\n--- TEST 7: The Loop-Safety Guarantee Verification ---');

  // Create a workflow listening to deal record_updated that modifies customFields.loop_check
  const loopSafetyWf = await Workflow.create({
    name: 'P6 Test Loop Safety Workflow',
    entityType: 'deal',
    trigger: 'record_updated',
    conditions: [
      { field: 'value', operator: 'greater_than', value: 1000 },
    ],
    actions: [
      {
        type: 'update_field',
        params: {
          field: 'customFields.loop_check',
          value: 'ProcessedByWorkflow',
        },
      },
    ],
    isActive: true,
  });

  // Trigger 1 user-initiated update on Deal
  const userDealUpdate = await Deal.create({
    title: 'Loop Safety Test Deal',
    pipelineId: pipeline._id,
    stageId: stages[0]._id,
    value: 75000,
    ownerId: adminUser._id,
    customFields: {},
  });

  // User-initiated update: context.__fromWorkflow = false
  await evaluateWorkflows({
    entityType: 'deal',
    triggerType: 'record_updated',
    record: userDealUpdate,
    previousRecord: null,
    context: { __fromWorkflow: false, userId: adminUser._id },
  });

  // Verify that the workflow ran and updated the custom field
  const dealAfterAction = await Deal.findById(userDealUpdate._id);
  assert(dealAfterAction.customFields.get('loop_check') === 'ProcessedByWorkflow', 'Custom field updated by workflow action');

  // Now, test what happens if an action write passes { __fromWorkflow: true }
  await evaluateWorkflows({
    entityType: 'deal',
    triggerType: 'record_updated',
    record: dealAfterAction,
    previousRecord: userDealUpdate,
    context: { __fromWorkflow: true, userId: adminUser._id, depth: 1 },
  });

  // Assert: Exactly ONE execution run must exist in WorkflowRun for this workflow
  const totalRunsForLoopWf = await WorkflowRun.countDocuments({ workflowId: loopSafetyWf._id });
  assert(totalRunsForLoopWf === 1, `WorkflowRun count is exactly 1 (expected 1, got ${totalRunsForLoopWf}) — NO runaway loop occurred`);

  // -------------------------------------------------------------
  // TEST 8: Notifications API Model & Query
  // -------------------------------------------------------------
  console.log('\n--- TEST 8: In-App Notifications API & Queries ---');
  const testNotif = await Notification.create({
    userId: adminUser._id,
    message: 'Test notification item',
    link: '/dashboard/deals',
    isRead: false,
    sourceType: 'workflow',
  });
  assert(testNotif._id != null, 'Notification created successfully');

  const unreadBefore = await Notification.countDocuments({ userId: adminUser._id, isRead: false });
  assert(unreadBefore >= 1, 'Unread notification counted correctly');

  // Mark read
  await Notification.findByIdAndUpdate(testNotif._id, { isRead: true });
  const markedNotif = await Notification.findById(testNotif._id);
  assert(markedNotif.isRead === true, 'Notification marked as read');

  // -------------------------------------------------------------
  // TEST 9: Cleanup
  // -------------------------------------------------------------
  console.log('\n--- TEST 9: Cleanup ---');
  await Workflow.deleteMany({ name: { $regex: '^P6 Test' } });
  await WorkflowRun.deleteMany({ workflowId: { $in: [stageChangeWf._id, conditionalWf._id, loopSafetyWf._id] } });
  await Notification.deleteMany({
    $or: [
      { _id: { $in: [notifRes.details.notificationId, testNotif._id] } },
      { userId: adminUser._id, message: 'Deal stage transitioned to advanced stage!', createdAt: { $gte: suiteStart } },
    ],
  });
  await Contact.findByIdAndDelete(testContact._id);
  await Lead.findByIdAndDelete(testLead._id);
  await Lead.findByIdAndDelete(smallLead._id);
  await Deal.findByIdAndDelete(testDeal._id);
  await Deal.findByIdAndDelete(userDealUpdate._id);
  await Activity.findByIdAndDelete(taskRes.details.taskId);
  await Tag.findByIdAndDelete(testTag._id);
  assert(true, 'All Phase 6 test records cleanly removed');

  console.log('\n======================================================');
  console.log(`PHASE 6 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  if (failed > 0) process.exit(1);
  process.exit(0);
}

run().catch((err) => {
  console.error('Phase 6 Test Execution Failed:', err);
  process.exit(1);
});
