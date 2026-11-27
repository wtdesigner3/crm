export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Lead from '@/models/Lead';
import Contact from '@/models/Contact';
import Company from '@/models/Company';
import Deal from '@/models/Deal';
import Pipeline from '@/models/Pipeline';
import PipelineStage from '@/models/PipelineStage';
import { seedRolesAndPermissions } from '@/lib/seed';

// POST /api/leads/[id]/convert — Convert lead into Contact, optional Company, and optional Deal
export async function POST(request, { params }) {
  const { user, error } = await authorize(request, 'leads.convert');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    await connectDB();

    const lead = await Lead.findById(id);
    if (!lead) {
      return Response.json({ success: false, message: 'Lead not found' }, { status: 404 });
    }

    if (lead.status === 'converted') {
      return Response.json(
        { success: false, message: 'This lead has already been converted.' },
        { status: 400 }
      );
    }

    let linkedCompany = null;
    const rawCompanyName = body.companyName !== undefined ? body.companyName : lead.companyName;
    const companyNameToUse = typeof rawCompanyName === 'string' ? rawCompanyName.trim().replace(/\s+/g, ' ') : '';

    // 1. Resolve or create Company (case-insensitive, whitespace-resilient, punctuation-tolerant)
    if (companyNameToUse) {
      // Helper to normalize strings for comparison: strip punctuation, collapse whitespace, lowercase
      const normalize = (str) =>
        (str || '')
          .replace(/[.,]/g, '')
          .trim()
          .replace(/\s+/g, ' ')
          .toLowerCase();

      // Split into words without punctuation, allow optional punctuation after words
      const words = companyNameToUse
        .replace(/[.,]/g, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

      if (words.length > 0) {
        const regexPattern = new RegExp(
          '^\\s*' + words.map((w) => `${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[.,]?`).join('\\s+') + '\\s*[.,]?\\s*$',
          'i'
        );

        linkedCompany = await Company.findOne({ name: regexPattern });
      }

      // Secondary fallback: compare normalized strings across existing companies
      if (!linkedCompany) {
        const targetNorm = normalize(companyNameToUse);
        const allCompanies = await Company.find({}).select('name').lean();
        const matched = allCompanies.find((c) => normalize(c.name) === targetNorm);
        if (matched) {
          linkedCompany = await Company.findById(matched._id);
        }
      }

      // Create new Company only if no existing company matches
      if (!linkedCompany) {
        linkedCompany = await Company.create({
          name: companyNameToUse,
          ownerId: lead.ownerId || user._id,
        });
      }
    }

    // 2. Create Contact
    const contact = await Contact.create({
      name: lead.name,
      email: lead.email || '',
      phone: lead.phone || '',
      companyId: linkedCompany?._id || null,
      source: lead.source || 'website',
      ownerId: lead.ownerId || user._id,
      tags: ['Converted Lead'],
    });

    // 3. Optional Deal creation
    let deal = null;
    if (body.createDeal) {
      // Find or seed default sales pipeline
      let pipeline = await Pipeline.findOne({ isDefault: true });
      if (!pipeline) {
        pipeline = await Pipeline.create({ name: 'Sales Pipeline', isDefault: true });
      }

      let firstStage = await PipelineStage.findOne({ pipelineId: pipeline._id }).sort({ order: 1 });
      if (!firstStage) {
        firstStage = await PipelineStage.create({
          pipelineId: pipeline._id,
          name: 'New',
          order: 0,
          probability: 10,
        });
      }

      const dealTitle = body.dealTitle?.trim() || `${lead.name} Deal`;
      const dealValue = parseFloat(body.dealValue) || 0;

      deal = await Deal.create({
        title: dealTitle,
        contactId: contact._id,
        companyId: linkedCompany?._id || null,
        pipelineId: pipeline._id,
        stageId: firstStage._id,
        value: dealValue,
        ownerId: lead.ownerId || user._id,
      });
    }

    // 4. Update Lead to converted
    lead.status = 'converted';
    lead.convertedContactId = contact._id;
    if (linkedCompany) {
      lead.companyName = linkedCompany.name;
    }
    if (deal) {
      lead.convertedDealId = deal._id;
    }
    await lead.save();

    return Response.json({
      success: true,
      message: 'Lead successfully converted',
      contact,
      company: linkedCompany,
      deal,
    });
  } catch (err) {
    console.error('[POST /api/leads/[id]/convert error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
