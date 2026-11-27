export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Contact from '@/models/Contact';
import { generateCsv } from '@/lib/csv';

export async function GET(request) {
  const { error } = await authorize(request, 'contacts.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const companyId = searchParams.get('companyId')?.trim() || '';

    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
        { tags: { $regex: search, $options: 'i' } },
      ];
    }
    if (companyId) {
      filter.companyId = companyId;
    }

    const contacts = await Contact.find(filter)
      .populate('companyId', 'name')
      .populate('ownerId', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    const headers = ['Name', 'Email', 'Phone', 'Company', 'Job Title', 'Stage', 'Owner', 'Created At'];
    const rows = contacts.map((c) => [
      c.name || '',
      c.email || '',
      c.phone || '',
      c.companyId?.name || '',
      c.title || '',
      c.stage || c.status || '',
      c.ownerId?.name || c.ownerId?.email || '',
      c.createdAt ? new Date(c.createdAt).toISOString() : '',
    ]);

    const csvData = generateCsv(headers, rows);
    const today = new Date().toISOString().split('T')[0];

    return new Response(csvData, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="contacts_${today}.csv"`,
      },
    });
  } catch (err) {
    console.error('[GET /api/contacts/export Error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
