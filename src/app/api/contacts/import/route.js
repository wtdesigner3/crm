export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Contact from '@/models/Contact';
import Company from '@/models/Company';
import { logAudit } from '@/lib/audit';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST /api/contacts/import — Batch import contacts with validation and deduplication
 * Required Permission: contacts.create
 */
export async function POST(request) {
  const { user, error } = await authorize(request, 'contacts.create');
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

    // Cache of companies found/created in this run to minimize DB roundtrips
    const companyCache = new Map();

    for (let index = 0; index < rows.length; index++) {
      const row = rows[index] || {};
      const rowNum = index + 1;

      // Extract fields flexibly (support both mapped standard keys and original CSV header names)
      const name = (row.name || row.Name || row['Full Name'] || '').trim();
      const rawEmail = (row.email || row.Email || '').trim();
      const phone = (row.phone || row.Phone || '').trim();
      const title = (row.title || row.Title || row['Job Title'] || '').trim();
      const companyName = (row.company || row.Company || row['Company Name'] || '').trim();
      const stage = (row.stage || row.Stage || '').trim();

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
        const existingContact = await Contact.findOne({
          email: { $regex: `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
        }).lean();

        if (existingContact) {
          errors.push({
            row: rowNum,
            identifier: rawEmail,
            reason: 'Duplicate email: already exists in database',
          });
          continue;
        }

        seenBatchEmails.add(normalizedEmail);
      }

      // 5. Company association (find existing or create new company)
      let companyId = null;
      if (companyName) {
        const lowerComp = companyName.toLowerCase();
        if (companyCache.has(lowerComp)) {
          companyId = companyCache.get(lowerComp);
        } else {
          let foundComp = await Company.findOne({
            name: { $regex: `^${lowerComp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
          });

          if (!foundComp) {
            try {
              foundComp = await Company.create({
                name: companyName,
                ownerId: user?.id || null,
              });
            } catch (compErr) {
              console.warn('[contacts/import] Auto company creation failed:', compErr.message);
            }
          }

          if (foundComp) {
            companyId = foundComp._id;
            companyCache.set(lowerComp, companyId);
          }
        }
      }

      // 6. Create Contact document
      try {
        const newContact = await Contact.create({
          name,
          email: normalizedEmail,
          phone,
          title,
          companyId,
          stage: stage || 'lead',
          source: 'import',
          ownerId: user?.id || null,
        });

        successful.push(newContact._id.toString());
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
    console.error('[POST /api/contacts/import Error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
