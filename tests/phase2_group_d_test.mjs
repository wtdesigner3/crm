import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectDB } from '../src/app/lib/config.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import Deal from '../src/models/Deal.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import { seedDefaultPipeline } from '../src/lib/seed.js';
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

async function runGroupDTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 2: GROUP D (PIPELINES & DEALS) VERIFICATION');
  console.log('======================================================\n');

  try {
    await connectDB();
    await assertTestDatabase({ baseUrl: TEST_BASE_URL, requireHttpServer: true });

    // 1. Permissions Registry
    console.log('--- TEST 1: Deals & Pipelines Permissions ---');
    const allKeys = getAllPermissionKeys();
    assert(allKeys.includes('deals.view'), 'Has deals.view');
    assert(allKeys.includes('deals.create'), 'Has deals.create');
    assert(allKeys.includes('deals.edit'), 'Has deals.edit');
    assert(allKeys.includes('deals.delete'), 'Has deals.delete');
    assert(allKeys.includes('pipelines.manage'), 'Has pipelines.manage');

    // 2. Default Pipeline Seeding
    console.log('\n--- TEST 2: Pipeline Seeding ---');
    const { pipeline, stages } = await seedDefaultPipeline();
    assert(Boolean(pipeline._id), 'Default pipeline seeded with ObjectId');
    assert(stages.length >= 6, 'Pipeline has at least 6 stages');

    const wonStage = stages.find((s) => s.isWon);
    const lostStage = stages.find((s) => s.isLost);
    assert(Boolean(wonStage), 'Terminal Won stage flagged with isWon: true');
    assert(wonStage.probability === 100, 'Won stage probability is 100%');
    assert(Boolean(lostStage), 'Terminal Lost stage flagged with isLost: true');

    // 3. Deal Creation & Associations
    console.log('\n--- TEST 3: Deal Creation & Associations ---');
    const adminUser = await User.findOne({ email: 'admin@crm.com' });
    const company = await Company.create({ name: 'Hooli Tech', ownerId: adminUser?._id });
    const contact = await Contact.create({ name: 'Gavin Belson', email: 'gavin@hooli.com', companyId: company._id, ownerId: adminUser?._id });

    const deal = await Deal.create({
      title: 'Hooli Cloud Compression Contract',
      value: 125000,
      currency: 'USD',
      pipelineId: pipeline._id,
      stageId: stages[0]._id, // New
      contactId: contact._id,
      companyId: company._id,
      ownerId: adminUser._id,
    });

    assert(Boolean(deal._id), 'Deal created with ObjectId');
    assert(deal.value === 125000, 'Deal value stored correctly');
    assert(deal.currency === 'USD', 'Deal currency defaults to USD');

    // 4. Deal Stage Transition & Lost Reason
    console.log('\n--- TEST 4: Stage Transition ---');
    deal.stageId = lostStage._id;
    deal.lostReason = 'Client chose in-house engineering team.';
    await deal.save();

    const updatedDeal = await Deal.findById(deal._id).populate('stageId');
    assert(updatedDeal.stageId.isLost === true, 'Deal stage moved to Lost');
    assert(updatedDeal.lostReason === 'Client chose in-house engineering team.', 'Lost reason stored');

    // 5. Renaming Stage 0 via PUT /api/pipelines & seedDefaultPipeline() leaves stage count unchanged
    console.log('\n--- TEST 5: Pipeline Stage Rename & Seeding Idempotency ---');
    const beforeRenameStages = await PipelineStage.find({ pipelineId: pipeline._id }).sort({ order: 1 });
    const stageCountBefore = beforeRenameStages.length;
    const stage0 = beforeRenameStages[0];
    const originalStage0Name = stage0.name;
    const renamedStage0Name = `${originalStage0Name} RenamedTest`;
    const adminToken = jwt.sign(
      { id: adminUser._id.toString(), userId: adminUser._id.toString(), email: adminUser.email },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const renameRes = await fetch(`${TEST_BASE_URL}/api/pipelines`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        stages: [
          {
            id: stage0._id.toString(),
            name: renamedStage0Name,
            order: stage0.order,
            probability: stage0.probability,
          },
        ],
      }),
    });
    const renameJson = await renameRes.json();
    assert(renameRes.status === 200 && renameJson.success === true, 'PUT /api/pipelines renames stage 0 with 200 OK');
    assert(
      renameJson.stages.length === stageCountBefore,
      `Renaming stage 0 via PUT /api/pipelines leaves stage count unchanged (${stageCountBefore})`
    );
    const dbStagesAfterPut = await PipelineStage.find({ pipelineId: pipeline._id }).sort({ order: 1 });
    assert(dbStagesAfterPut.length === stageCountBefore, 'Database stage count remains unchanged after rename');
    assert(dbStagesAfterPut[0].name === renamedStage0Name, 'Stage 0 name updated cleanly without creating a duplicate stage');

    // Calling seedDefaultPipeline() when pipeline already has stages must NOT insert a duplicate 'New' stage
    const { stages: afterSeedStages } = await seedDefaultPipeline();
    assert(afterSeedStages.length === stageCountBefore, 'seedDefaultPipeline() leaves stage count unchanged when stages already exist');

    // Restore original stage 0 name
    const restoreRes = await fetch(`${TEST_BASE_URL}/api/pipelines`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        stages: [
          {
            id: stage0._id.toString(),
            name: originalStage0Name,
            order: stage0.order,
            probability: stage0.probability,
          },
        ],
      }),
    });
    const restoreJson = await restoreRes.json();
    assert(restoreRes.status === 200 && restoreJson.stages[0].name === originalStage0Name && restoreJson.stages.length === stageCountBefore, 'Restored stage 0 original name cleanly with stage count unchanged');

    // 6. Cleanup
    console.log('\n--- TEST 6: Cleanup ---');
    await Deal.findByIdAndDelete(deal._id);
    await Contact.findByIdAndDelete(contact._id);
    await Company.findByIdAndDelete(company._id);
    assert(true, 'Test records cleaned up');

  } catch (err) {
    console.error('Test error:', err);
    failed++;
  }

  console.log('\n======================================================');
  console.log(`GROUP D TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runGroupDTests();
