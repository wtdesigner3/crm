export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Pipeline from '@/models/Pipeline';
import PipelineStage from '@/models/PipelineStage';
import { seedDefaultPipeline } from '@/lib/seed';

// GET /api/pipelines — Get default sales pipeline with sorted stages
export async function GET(request) {
  const { error } = await authorize(request, 'deals.view');
  if (error) return error;

  try {
    await connectDB();
    const { pipeline, stages } = await seedDefaultPipeline();
    return Response.json({ success: true, pipeline, stages });
  } catch (err) {
    console.error('[GET /api/pipelines error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/pipelines — Reorder or rename stages for default pipeline (Admin / pipelines.manage)
export async function PUT(request) {
  const { error } = await authorize(request, 'pipelines.manage');
  if (error) return error;

  try {
    const body = await request.json();
    const { stages } = body;

    if (!Array.isArray(stages)) {
      return Response.json({ success: false, message: 'Stages array is required' }, { status: 400 });
    }

    await connectDB();

    const pipeline = await Pipeline.findOne({ isDefault: true });
    if (!pipeline) {
      return Response.json({ success: false, message: 'Default pipeline not found' }, { status: 404 });
    }

    for (const s of stages) {
      if (!s.id) continue;
      const update = {};
      if (s.name && typeof s.name === 'string') update.name = s.name.trim();
      if (typeof s.probability === 'number') update.probability = Math.max(0, Math.min(100, s.probability));
      if (typeof s.order === 'number') update.order = s.order;

      if (Object.keys(update).length > 0) {
        await PipelineStage.findOneAndUpdate(
          { _id: s.id, pipelineId: pipeline._id },
          { $set: update }
        );
      }
    }

    const updatedStages = await PipelineStage.find({ pipelineId: pipeline._id }).sort({ order: 1 });
    return Response.json({ success: true, message: 'Pipeline updated successfully', pipeline, stages: updatedStages });
  } catch (err) {
    console.error('[PUT /api/pipelines error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
