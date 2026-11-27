export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Deal from '@/models/Deal';
import '@/models/Contact';
import '@/models/Company';
import '@/models/Pipeline';
import '@/models/PipelineStage';
import { generateCsv } from '@/lib/csv';

export async function GET(request) {
  const { error } = await authorize(request, 'deals.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const stageId = searchParams.get('stageId');
    const pipelineId = searchParams.get('pipelineId');
    const contactId = searchParams.get('contactId');
    const companyId = searchParams.get('companyId');

    const filter = {};
    if (search) {
      filter.$or = [{ title: { $regex: search, $options: 'i' } }];
    }
    if (stageId) filter.stageId = stageId;
    if (pipelineId) filter.pipelineId = pipelineId;
    if (contactId) filter.contactId = contactId;
    if (companyId) filter.companyId = companyId;

    const deals = await Deal.find(filter)
      .populate('contactId', 'name')
      .populate('companyId', 'name')
      .populate('stageId', 'name')
      .populate('pipelineId', 'name')
      .populate('ownerId', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    const headers = [
      'Title',
      'Value',
      'Currency',
      'Stage',
      'Pipeline',
      'Contact',
      'Company',
      'Owner',
      'Expected Close Date',
      'Created At',
    ];

    const rows = deals.map((d) => [
      d.title || '',
      d.value != null ? d.value : 0,
      d.currency || 'USD',
      d.stageId?.name || '',
      d.pipelineId?.name || '',
      d.contactId?.name || '',
      d.companyId?.name || '',
      d.ownerId?.name || d.ownerId?.email || '',
      d.expectedCloseDate ? new Date(d.expectedCloseDate).toISOString().split('T')[0] : '',
      d.createdAt ? new Date(d.createdAt).toISOString() : '',
    ]);

    const csvData = generateCsv(headers, rows);
    const today = new Date().toISOString().split('T')[0];

    return new Response(csvData, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="deals_${today}.csv"`,
      },
    });
  } catch (err) {
    console.error('[GET /api/deals/export Error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
