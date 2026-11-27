import { connectDB } from '../app/lib/config.js';
import Role from '../models/Role.js';
import User from '../models/User.js';
import bcrypt from 'bcryptjs';
import { getPhase1PermissionKeys } from './permissions.js';

/**
 * Ensures system roles (Admin, Member) exist and returns them.
 */
export async function seedRolesAndPermissions() {
  await connectDB();

  const phase1Keys = getPhase1PermissionKeys();

  // 1. Ensure Admin role exists with wildcard or all permissions
  let adminRole = await Role.findOne({ name: 'Admin' });
  if (!adminRole) {
    adminRole = await Role.create({
      name: 'Admin',
      description: 'Full administrative access to all CRM resources and settings',
      permissions: ['*', ...phase1Keys],
      isSystem: true,
    });
    console.log('[CRM Seed] Created default Admin role');
  } else if (!adminRole.permissions.includes('*')) {
    adminRole.permissions = Array.from(new Set(['*', ...adminRole.permissions, ...phase1Keys]));
    adminRole.isSystem = true;
    await adminRole.save();
  }

  // 2. Ensure Member role exists with basic access (users.view)
  let memberRole = await Role.findOne({ name: 'Member' });
  if (!memberRole) {
    memberRole = await Role.create({
      name: 'Member',
      description: 'Standard team member with basic view access',
      permissions: ['users.view'],
      isSystem: true,
    });
    console.log('[CRM Seed] Created default Member role');
  }

  return { adminRole, memberRole };
}

/**
 * Ensures default sales pipeline and stages exist
 */
export async function seedDefaultPipeline() {
  await connectDB();
  const Pipeline = (await import('../models/Pipeline.js')).default;
  const PipelineStage = (await import('../models/PipelineStage.js')).default;

  let pipeline = await Pipeline.findOne({ isDefault: true });
  if (!pipeline) {
    pipeline = await Pipeline.create({
      name: 'Sales Pipeline',
      isDefault: true,
    });
    console.log('[CRM Seed] Created default Sales Pipeline');
  }

  const DEFAULT_STAGES = [
    { name: 'New', order: 0, probability: 10, isWon: false, isLost: false },
    { name: 'Qualified', order: 1, probability: 30, isWon: false, isLost: false },
    { name: 'Proposal', order: 2, probability: 60, isWon: false, isLost: false },
    { name: 'Negotiation', order: 3, probability: 80, isWon: false, isLost: false },
    { name: 'Won', order: 4, probability: 100, isWon: true, isLost: false },
    { name: 'Lost', order: 5, probability: 0, isWon: false, isLost: true },
  ];

  const existingCount = await PipelineStage.countDocuments({ pipelineId: pipeline._id });
  if (existingCount === 0) {
    for (const s of DEFAULT_STAGES) {
      await PipelineStage.create({
        pipelineId: pipeline._id,
        ...s,
      });
    }
  }

  const stages = await PipelineStage.find({ pipelineId: pipeline._id }).sort({ order: 1 });
  return { pipeline, stages };
}


/**
 * Optional bootstrap helper: ensures at least one active Admin user exists
 */
export async function seedInitialAdmin(email = 'admin@crm.local', password = 'Password123!', name = 'System Admin') {
  await connectDB();
  const { adminRole } = await seedRolesAndPermissions();

  const existingCount = await User.countDocuments();
  if (existingCount === 0) {
    const hashedPassword = await bcrypt.hash(password, 12);
    const adminUser = await User.create({
      name,
      email: email.toLowerCase(),
      password: hashedPassword,
      roles: [adminRole._id],
      status: 'active',
    });
    console.log(`[CRM Seed] Bootstrapped default admin user: ${email}`);
    return adminUser;
  }
  return null;
}
