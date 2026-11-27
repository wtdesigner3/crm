export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Lead from '@/models/Lead';
import { generateCsv } from '@/lib/csv';

export async function GET(request) {
  const { error } = await authorize(request, 'leads.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const status = searchParams.get('status')?.trim() || '';

    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { companyName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
      ];
    }
    if (status && status !== 'all') {
      filter.status = status;
    }

    const leads = await Lead.find(filter)
      .populate('ownerId', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    const headers = ['Name', 'Email', 'Phone', 'Company', 'Status', 'Source', 'Score', 'Owner', 'Created At'];
    const rows = leads.map((l) => [
      l.name || '',
      l.email || '',
      l.phone || '',
      l.companyName || '',
      l.status || '',
      l.source || '',
      l.score != null ? l.score : '',
      l.ownerId?.name || l.ownerId?.email || '',
      l.createdAt ? new Date(l.createdAt).toISOString() : '',
    ]);

    const csvData = generateCsv(headers, rows);
    const today = new Date().toISOString().split('T')[0];

    return new Response(csvData, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="leads_${today}.csv"`,
      },
    });
  } catch (err) {
    console.error('[GET /api/leads/export Error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
