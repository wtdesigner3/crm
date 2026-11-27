export const dynamic = 'force-dynamic';

import { authorize, hasPermission } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Funnel from '@/models/Funnel';
import WebsiteEvent from '@/models/WebsiteEvent';
import WebsiteVisitor from '@/models/WebsiteVisitor';
import Lead from '@/models/Lead';
import Deal from '@/models/Deal';
import PipelineStage from '@/models/PipelineStage';
import mongoose from 'mongoose';

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPathRegex(matcher) {
  if (!matcher || matcher === '/') {
    return '^/(\\?.*)?$';
  }
  return '^' + escapeRegex(matcher);
}

/**
 * GET /api/funnels/[id]/report
 * Computes step-by-step conversion funnel cohorts and drop-off metrics.
 * 
 * Query params:
 * - days: '7' | '30' | '90' | '365' | 'all' (default: '30')
 * 
 * Requires: websiteIntelligence.view OR websiteIntelligence.manage
 */
export async function GET(request, { params }) {
  const { user, permissions, error } = await authorize(request, null);
  if (error) return error;

  const canView =
    hasPermission({ permissions }, 'websiteIntelligence.view') ||
    hasPermission({ permissions }, 'websiteIntelligence.manage');
  if (!canView) {
    return Response.json(
      { success: false, message: 'Forbidden: websiteIntelligence.view or websiteIntelligence.manage required' },
      { status: 403 }
    );
  }

  try {
    await connectDB();
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return Response.json({ success: false, message: 'Invalid funnel ID' }, { status: 400 });
    }

    const funnel = await Funnel.findById(id).populate('siteId', 'name domain trackingKey');
    if (!funnel) {
      return Response.json({ success: false, message: 'Funnel not found' }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const daysParam = searchParams.get('days') || '30';

    let startDate;
    const endDate = new Date();
    if (daysParam === 'all') {
      startDate = new Date(0); // Beginning of time
    } else {
      const daysCount = Math.max(1, parseInt(daysParam, 10) || 30);
      startDate = new Date(Date.now() - daysCount * 86400000);
    }

    const steps = funnel.steps.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    const cohortSizes = [];
    let currentCohort = new Set(); // Set of WebsiteVisitor ObjectId strings

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];

      if (i === 0) {
        // --- STEP 1: INITIAL COHORT RESOLUTION ---
        if (step.type === 'page_view') {
          const matchFilter = {
            type: 'page_view',
            path: { $regex: buildPathRegex(step.matcher) },
            occurredAt: { $gte: startDate, $lte: endDate },
          };
          if (funnel.siteId) {
            matchFilter.siteId = funnel.siteId._id || funnel.siteId;
          }
          const distinctVisitors = await WebsiteEvent.distinct('visitorId', matchFilter);
          currentCohort = new Set(distinctVisitors.map((id) => id.toString()));
        } else if (step.type === 'lead_created') {
          const leads = await Lead.find({ createdAt: { $gte: startDate, $lte: endDate } }, '_id');
          const leadIds = leads.map((l) => l._id);
          const visitorFilter = { knownLeadId: { $in: leadIds } };
          if (funnel.siteId) visitorFilter.siteId = funnel.siteId._id || funnel.siteId;
          const visitors = await WebsiteVisitor.find(visitorFilter, '_id');
          currentCohort = new Set(visitors.map((v) => v._id.toString()));
        } else if (step.type === 'lead_status') {
          const leads = await Lead.find(
            { status: step.matcher, createdAt: { $gte: startDate, $lte: endDate } },
            '_id'
          );
          const leadIds = leads.map((l) => l._id);
          const visitorFilter = { knownLeadId: { $in: leadIds } };
          if (funnel.siteId) visitorFilter.siteId = funnel.siteId._id || funnel.siteId;
          const visitors = await WebsiteVisitor.find(visitorFilter, '_id');
          currentCohort = new Set(visitors.map((v) => v._id.toString()));
        } else if (step.type === 'deal_created') {
          const deals = await Deal.find({ createdAt: { $gte: startDate, $lte: endDate } }, 'contactId');
          const contactIds = deals.map((d) => d.contactId).filter(Boolean);
          const visitorFilter = { knownContactId: { $in: contactIds } };
          if (funnel.siteId) visitorFilter.siteId = funnel.siteId._id || funnel.siteId;
          const visitors = await WebsiteVisitor.find(visitorFilter, '_id');
          currentCohort = new Set(visitors.map((v) => v._id.toString()));
        } else if (step.type === 'deal_won') {
          const wonStages = await PipelineStage.find({ isWon: true }, '_id');
          const wonStageIds = wonStages.map((s) => s._id);
          const wonDeals = await Deal.find(
            { stageId: { $in: wonStageIds }, createdAt: { $gte: startDate, $lte: endDate } },
            'contactId'
          );
          const contactIds = wonDeals.map((d) => d.contactId).filter(Boolean);
          const visitorFilter = { knownContactId: { $in: contactIds } };
          if (funnel.siteId) visitorFilter.siteId = funnel.siteId._id || funnel.siteId;
          const visitors = await WebsiteVisitor.find(visitorFilter, '_id');
          currentCohort = new Set(visitors.map((v) => v._id.toString()));
        }
      } else {
        // --- SUBSEQUENT STEPS (i >= 1): COHORT NARROWING (INTERSECTION) ---
        if (currentCohort.size === 0) {
          // Nobody left in cohort
          currentCohort = new Set();
        } else {
          const cohortArray = Array.from(currentCohort).map((id) => new mongoose.Types.ObjectId(id));

          if (step.type === 'page_view') {
            const matchFilter = {
              visitorId: { $in: cohortArray },
              type: 'page_view',
              path: { $regex: buildPathRegex(step.matcher) },
              occurredAt: { $gte: startDate, $lte: endDate },
            };
            if (funnel.siteId) {
              matchFilter.siteId = funnel.siteId._id || funnel.siteId;
            }
            const matchingVisitors = await WebsiteEvent.distinct('visitorId', matchFilter);
            const matchingSet = new Set(matchingVisitors.map((id) => id.toString()));
            currentCohort = new Set([...currentCohort].filter((id) => matchingSet.has(id)));
          } else if (step.type === 'lead_created') {
            const visitorsWithLead = await WebsiteVisitor.find(
              { _id: { $in: cohortArray }, knownLeadId: { $ne: null } },
              '_id'
            );
            const matchingSet = new Set(visitorsWithLead.map((v) => v._id.toString()));
            currentCohort = new Set([...currentCohort].filter((id) => matchingSet.has(id)));
          } else if (step.type === 'lead_status') {
            const visitorsWithLead = await WebsiteVisitor.find(
              { _id: { $in: cohortArray }, knownLeadId: { $ne: null } },
              '_id knownLeadId'
            ).populate('knownLeadId', 'status');

            const matchingSet = new Set(
              visitorsWithLead
                .filter((v) => v.knownLeadId && v.knownLeadId.status === step.matcher)
                .map((v) => v._id.toString())
            );
            currentCohort = new Set([...currentCohort].filter((id) => matchingSet.has(id)));
          } else if (step.type === 'deal_created') {
            const visitors = await WebsiteVisitor.find(
              { _id: { $in: cohortArray } },
              '_id knownContactId knownLeadId'
            ).populate('knownLeadId', 'convertedDealId');

            const contactIds = visitors.map((v) => v.knownContactId).filter(Boolean);
            const convertedDealIds = visitors.map((v) => v.knownLeadId?.convertedDealId).filter(Boolean);

            const deals = await Deal.find(
              {
                $or: [{ contactId: { $in: contactIds } }, { _id: { $in: convertedDealIds } }],
              },
              '_id contactId'
            );

            const dealContactSet = new Set(deals.map((d) => d.contactId?.toString()).filter(Boolean));
            const dealIdSet = new Set(deals.map((d) => d._id.toString()));

            const matchingSet = new Set(
              visitors
                .filter(
                  (v) =>
                    (v.knownContactId && dealContactSet.has(v.knownContactId.toString())) ||
                    (v.knownLeadId?.convertedDealId && dealIdSet.has(v.knownLeadId.convertedDealId.toString()))
                )
                .map((v) => v._id.toString())
            );
            currentCohort = new Set([...currentCohort].filter((id) => matchingSet.has(id)));
          } else if (step.type === 'deal_won') {
            const visitors = await WebsiteVisitor.find(
              { _id: { $in: cohortArray } },
              '_id knownContactId knownLeadId'
            ).populate('knownLeadId', 'convertedDealId');

            const contactIds = visitors.map((v) => v.knownContactId).filter(Boolean);
            const convertedDealIds = visitors.map((v) => v.knownLeadId?.convertedDealId).filter(Boolean);

            const wonStages = await PipelineStage.find({ isWon: true }, '_id');
            const wonStageIds = wonStages.map((s) => s._id);

            const wonDeals = await Deal.find(
              {
                $or: [{ contactId: { $in: contactIds } }, { _id: { $in: convertedDealIds } }],
                stageId: { $in: wonStageIds },
              },
              '_id contactId'
            );

            const wonContactSet = new Set(wonDeals.map((d) => d.contactId?.toString()).filter(Boolean));
            const wonDealIdSet = new Set(wonDeals.map((d) => d._id.toString()));

            const matchingSet = new Set(
              visitors
                .filter(
                  (v) =>
                    (v.knownContactId && wonContactSet.has(v.knownContactId.toString())) ||
                    (v.knownLeadId?.convertedDealId && wonDealIdSet.has(v.knownLeadId.convertedDealId.toString()))
                )
                .map((v) => v._id.toString())
            );
            currentCohort = new Set([...currentCohort].filter((id) => matchingSet.has(id)));
          }
        }
      }

      cohortSizes.push(currentCohort.size);
    }

    // --- METRIC AGGREGATION ---
    const initialCohortSize = cohortSizes[0] || 0;
    let prevCount = 0;
    const stepMetrics = [];

    for (let i = 0; i < steps.length; i++) {
      const count = cohortSizes[i] || 0;
      const stepConversion =
        i === 0 ? 100 : prevCount > 0 ? Math.round((count / prevCount) * 1000) / 10 : 0;
      const overallConversion =
        initialCohortSize > 0 ? Math.round((count / initialCohortSize) * 1000) / 10 : 0;
      const dropOffCount = i === 0 ? 0 : Math.max(0, prevCount - count);
      const dropOffPercent =
        i === 0 ? 0 : prevCount > 0 ? Math.round(((prevCount - count) / prevCount) * 1000) / 10 : 0;

      stepMetrics.push({
        stepNumber: i + 1,
        stepOrder: i + 1,
        type: steps[i].type,
        matcher: steps[i].matcher,
        path: steps[i].type === 'page_view' ? steps[i].matcher : '',
        status: steps[i].type === 'lead_status' ? steps[i].matcher : '',
        label: steps[i].label,
        count,
        stepConversionPercent: stepConversion,
        overallConversionPercent: overallConversion,
        dropOffCount,
        dropOffPercent,
      });

      prevCount = count;
    }

    const overallFunnelConversion =
      initialCohortSize > 0
        ? Math.round(((cohortSizes[cohortSizes.length - 1] || 0) / initialCohortSize) * 1000) / 10
        : 0;

    return Response.json({
      success: true,
      data: {
        funnel: {
          _id: funnel._id,
          name: funnel.name,
          description: funnel.description,
          site: funnel.siteId,
          isActive: funnel.isActive,
          createdAt: funnel.createdAt,
        },
        timeRange: {
          days: daysParam,
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        summary: {
          totalEntrants: initialCohortSize,
          entrants: initialCohortSize,
          totalCompleted: cohortSizes[cohortSizes.length - 1] || 0,
          completed: cohortSizes[cohortSizes.length - 1] || 0,
          overallConversionPercent: overallFunnelConversion,
          totalDropOff: Math.max(0, initialCohortSize - (cohortSizes[cohortSizes.length - 1] || 0)),
        },
        steps: stepMetrics,
      },
    });
  } catch (err) {
    console.error('[GET /api/funnels/[id]/report error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
