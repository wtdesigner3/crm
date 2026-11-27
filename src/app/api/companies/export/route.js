export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Company from '@/models/Company';
import { generateCsv } from '@/lib/csv';

export async function GET(request) {
  const { error } = await authorize(request, 'companies.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';

    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { industry: { $regex: search, $options: 'i' } },
        { tags: { $regex: search, $options: 'i' } },
      ];
    }

    const companies = await Company.find(filter)
      .populate('ownerId', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    const headers = ['Name', 'Domain', 'Industry', 'Phone', 'City', 'Country', 'Owner', 'Created At'];
    const rows = companies.map((c) => [
      c.name || '',
      c.domain || c.website || '',
      c.industry || '',
      c.phone || '',
      c.city || '',
      c.country || '',
      c.ownerId?.name || c.ownerId?.email || '',
      c.createdAt ? new Date(c.createdAt).toISOString() : '',
    ]);

    const csvData = generateCsv(headers, rows);
    const today = new Date().toISOString().split('T')[0];

    return new Response(csvData, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="companies_${today}.csv"`,
      },
    });
  } catch (err) {
    console.error('[GET /api/companies/export Error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
