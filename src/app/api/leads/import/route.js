export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Lead from '@/models/Lead';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST /api/leads/import — Batch import leads with validation and deduplication
 * Required Permission: leads.create
 */
export async function POST(request) {
  const { user, error } = await authorize(request, 'leads.create');
  if (error) return error;

  try {
    await connectDB();
    const body = await request.json();
    const rows = Array.isArray(body.rows) ? body.rows : [];

    if (rows.length === 0) {
      return Response.json(
        { success: false, message: 'No rows provided for import' },
        { status: 400 }
      );
    }

    const errors = [];
    const successful = [];
    const seenBatchEmails = new Set();

    for (let index = 0; index < rows.length; index++) {
      const row = rows[index] || {};
      const rowNum = index + 1;

      // Extract fields flexibly
      const name = (row.name || row.Name || row['Full Name'] || '').trim();
      const rawEmail = (row.email || row.Email || '').trim();
      const phone = (row.phone || row.Phone || '').trim();
      const companyName = (row.company || row.Company || row.companyName || row['Company Name'] || '').trim();
      const status = (row.status || row.Status || '').trim() || 'new';
      const source = (row.source || row.Source || '').trim() || 'import';
      const notes = (row.notes || row.Notes || '').trim();

      const identifier = name || rawEmail || `Row #${rowNum}`;

      // 1. Validate required Name
      if (!name) {
        errors.push({
          row: rowNum,
          identifier: rawEmail || '(empty)',
          reason: 'Missing required field: Name',
        });
        continue;
      }

      // 2. Validate email if provided
      let normalizedEmail = '';
      if (rawEmail) {
        if (!EMAIL_REGEX.test(rawEmail)) {
          errors.push({
            row: rowNum,
            identifier: rawEmail,
            reason: 'Invalid email format',
          });
          continue;
        }

        normalizedEmail = rawEmail.toLowerCase();

        // 3. Check for duplicates within incoming batch
        if (seenBatchEmails.has(normalizedEmail)) {
          errors.push({
            row: rowNum,
            identifier: rawEmail,
            reason: 'Duplicate email: already present in import file',
          });
          continue;
        }

        // 4. Check for duplicates in existing database (case-insensitive)
        const existingLead = await Lead.findOne({
          email: { $regex: `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
        }).lean();

        if (existingLead) {
          errors.push({
            row: rowNum,
            identifier: rawEmail,
            reason: 'Duplicate email: already exists in database',
          });
          continue;
        }

        seenBatchEmails.add(normalizedEmail);
      }

      // 5. Create Lead document
      try {
        const newLead = await Lead.create({
          name,
          email: normalizedEmail,
          phone,
          companyName,
          status,
          source,
          notes,
          ownerId: user?.id || null,
        });

        successful.push(newLead._id.toString());
      } catch (saveErr) {
        errors.push({
          row: rowNum,
          identifier,
          reason: `Database error: ${saveErr.message}`,
        });
      }
    }

    return Response.json({
      success: true,
      summary: {
        total: rows.length,
        imported: successful.length,
        failed: errors.length,
      },
      errors,
    });
  } catch (err) {
    console.error('[POST /api/leads/import Error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
