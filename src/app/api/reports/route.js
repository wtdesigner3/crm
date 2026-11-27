export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Lead from '@/models/Lead';
import Deal from '@/models/Deal';
import Pipeline from '@/models/Pipeline';
import PipelineStage from '@/models/PipelineStage';
import Activity from '@/models/Activity';
import Invoice from '@/models/Invoice';
import Payment from '@/models/Payment';

/**
 * GET /api/reports?days=90
 * 
 * Aggregated canned reports for CRM dashboard:
 * 1. Leads by Source
 * 2. Leads by Status (Funnel view)
 * 3. Deals by Stage (dynamic stages + values)
 * 4. Win/Loss Rate (terminal stage percentage by count & value using closedAt)
 * 5. Activity Volume (by type & timeline over last 30 days)
 */
export async function GET(request) {
  const { error } = await authorize(request, 'reports.view');
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const daysParam = searchParams.get('days') || '90';
    const days = daysParam === 'all' ? null : Math.max(1, parseInt(daysParam, 10) || 90);

    await connectDB();

    const now = new Date();
    const startDate = days ? new Date(now.getTime() - days * 24 * 60 * 60 * 1000) : null;
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // -------------------------------------------------------------
    // REPORT 1: Leads by Source
    // -------------------------------------------------------------
    const leadsBySourceRaw = await Lead.aggregate([
      {
        $group: {
          _id: { $ifNull: ['$source', 'other'] },
          count: { $sum: 1 },
        },
      },
      { $project: { source: '$_id', count: 1, _id: 0 } },
      { $sort: { count: -1 } },
    ]);

    const sourceDisplayNames = {
      website: 'Website Form',
      referral: 'Referral',
      cold_outreach: 'Cold Outreach',
      event: 'Events & Trade',
      other: 'Other / Direct',
    };

    const leadsBySource = leadsBySourceRaw.map((item) => ({
      source: item.source,
      label: sourceDisplayNames[item.source] || item.source.charAt(0).toUpperCase() + item.source.slice(1),
      count: item.count,
    }));

    // -------------------------------------------------------------
    // REPORT 2: Leads by Status (Funnel Order)
    // -------------------------------------------------------------
    const leadsByStatusRaw = await Lead.aggregate([
      {
        $group: {
          _id: { $toLower: { $ifNull: ['$status', 'new'] } },
          count: { $sum: 1 },
        },
      },
      { $project: { status: '$_id', count: 1, _id: 0 } },
    ]);

    const statusCountsMap = {};
    for (const item of leadsByStatusRaw) {
      statusCountsMap[item.status] = item.count;
    }

    const funnelStages = [
      { status: 'new', label: 'New Inbound', order: 1 },
      { status: 'contacted', label: 'Contacted', order: 2 },
      { status: 'qualified', label: 'Qualified', order: 3 },
      { status: 'converted', label: 'Converted', order: 4 },
    ];

    const leadsByStatus = {
      funnel: funnelStages.map((stage) => ({
        ...stage,
        count: statusCountsMap[stage.status] || 0,
      })),
      unqualified: {
        status: 'unqualified',
        label: 'Unqualified',
        count: statusCountsMap['unqualified'] || 0,
      },
      totalLeads: leadsByStatusRaw.reduce((sum, item) => sum + item.count, 0),
    };

    // -------------------------------------------------------------
    // REPORT 3: Deals by Stage (Dynamic from PipelineStage)
    // -------------------------------------------------------------
    const activePipeline = (await Pipeline.findOne({}).lean()) || null;
    let stages = [];
    if (activePipeline) {
      stages = await PipelineStage.find({ pipelineId: activePipeline._id })
        .sort({ order: 1 })
        .lean();
    } else {
      stages = await PipelineStage.find({}).sort({ order: 1 }).lean();
    }

    const stageMetricsRaw = await Deal.aggregate([
      ...(activePipeline ? [{ $match: { pipelineId: activePipeline._id } }] : []),
      {
        $group: {
          _id: '$stageId',
          count: { $sum: 1 },
          totalValue: { $sum: '$value' },
        },
      },
    ]);

    const stageMetricsMap = {};
    for (const m of stageMetricsRaw) {
      if (m._id) {
        stageMetricsMap[m._id.toString()] = {
          count: m.count,
          totalValue: m.totalValue,
        };
      }
    }

    const dealsByStage = stages.map((stage) => {
      const stageIdStr = stage._id.toString();
      const metrics = stageMetricsMap[stageIdStr] || { count: 0, totalValue: 0 };
      return {
        stageId: stageIdStr,
        name: stage.name,
        order: stage.order,
        probability: stage.probability,
        isWon: Boolean(stage.isWon),
        isLost: Boolean(stage.isLost),
        dealCount: metrics.count,
        totalValue: metrics.totalValue,
      };
    });

    const totalPipelineValue = dealsByStage.reduce((sum, s) => sum + s.totalValue, 0);
    const totalDealsCount = dealsByStage.reduce((sum, s) => sum + s.dealCount, 0);

    // -------------------------------------------------------------
    // REPORT 4: Win/Loss Rate (Terminal Stages, filtered by closedAt)
    // -------------------------------------------------------------
    const terminalStages = await PipelineStage.find({
      $or: [{ isWon: true }, { isLost: true }],
    }).lean();

    const wonStageIds = terminalStages.filter((s) => s.isWon).map((s) => s._id.toString());
    const lostStageIds = terminalStages.filter((s) => s.isLost).map((s) => s._id.toString());
    const terminalStageObjIds = terminalStages.map((s) => s._id);

    const terminalMatch = {
      stageId: { $in: terminalStageObjIds },
    };

    // Filter using closedAt (with fallback to updatedAt for historical pre-migration data)
    if (startDate) {
      terminalMatch.$or = [
        { closedAt: { $gte: startDate } },
        { closedAt: null, updatedAt: { $gte: startDate } },
      ];
    }

    const terminalDeals = await Deal.find(terminalMatch)
      .select('stageId value closedAt updatedAt')
      .lean();

    let wonCount = 0;
    let lostCount = 0;
    let wonValue = 0;
    let lostValue = 0;

    for (const deal of terminalDeals) {
      const sId = deal.stageId?.toString();
      const val = deal.value || 0;
      if (wonStageIds.includes(sId)) {
        wonCount += 1;
        wonValue += val;
      } else if (lostStageIds.includes(sId)) {
        lostCount += 1;
        lostValue += val;
      }
    }

    const terminalCount = wonCount + lostCount;
    const terminalValue = wonValue + lostValue;

    const winLossRate = {
      days: days || 'all',
      wonCount,
      lostCount,
      terminalCount,
      winCountPercent: terminalCount > 0 ? Number(((wonCount / terminalCount) * 100).toFixed(1)) : 0,
      lossCountPercent: terminalCount > 0 ? Number(((lostCount / terminalCount) * 100).toFixed(1)) : 0,
      wonValue,
      lostValue,
      terminalValue,
      winValuePercent: terminalValue > 0 ? Number(((wonValue / terminalValue) * 100).toFixed(1)) : 0,
      lossValuePercent: terminalValue > 0 ? Number(((lostValue / terminalValue) * 100).toFixed(1)) : 0,
    };

    // -------------------------------------------------------------
    // REPORT 5: Activity Volume (Last 30 Days)
    // -------------------------------------------------------------
    const activityTypes = ['call', 'email', 'meeting', 'note', 'task'];
    const activityVolumeRaw = await Activity.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      {
        $group: {
          _id: '$type',
          count: { $sum: 1 },
        },
      },
      { $project: { type: '$_id', count: 1, _id: 0 } },
    ]);

    const activityVolumeMap = {};
    for (const item of activityVolumeRaw) {
      activityVolumeMap[item.type] = item.count;
    }

    const activityVolume = activityTypes.map((type) => ({
      type,
      label: type.charAt(0).toUpperCase() + type.slice(1),
      count: activityVolumeMap[type] || 0,
    }));

    const totalActivityVolume = activityVolume.reduce((sum, item) => sum + item.count, 0);

    // Daily volume trend over the last 30 days
    const dailyVolumeRaw = await Activity.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    // -------------------------------------------------------------
    // REPORT 6: Revenue Overview & Cash vs. Accrual (Phase 9 Group A)
    // -------------------------------------------------------------
    // Accrual Match: Invoices issued in date range, excluding void
    const invoicedMatch = { status: { $ne: 'void' } };
    if (startDate) {
      invoicedMatch.issuedDate = { $gte: startDate };
    }

    // Cash Match: Payments collected in date range
    const paymentMatch = {};
    if (startDate) {
      paymentMatch.paidAt = { $gte: startDate };
    }

    // 6a. Total Invoiced (Accrual basis)
    const invoicedAggRaw = await Invoice.aggregate([
      { $match: invoicedMatch },
      {
        $group: {
          _id: null,
          totalInvoiced: { $sum: '$total' },
          invoiceCount: { $sum: 1 },
        },
      },
    ]);
    const totalInvoiced = invoicedAggRaw[0] ? Math.round(invoicedAggRaw[0].totalInvoiced * 100) / 100 : 0;
    const invoicedCount = invoicedAggRaw[0] ? invoicedAggRaw[0].invoiceCount : 0;

    // 6b. Total Collected (Cash basis)
    const collectedAggRaw = await Payment.aggregate([
      { $match: paymentMatch },
      {
        $group: {
          _id: null,
          totalCollected: { $sum: '$amount' },
          paymentCount: { $sum: 1 },
        },
      },
    ]);
    const totalCollected = collectedAggRaw[0] ? Math.round(collectedAggRaw[0].totalCollected * 100) / 100 : 0;
    const collectedCount = collectedAggRaw[0] ? collectedAggRaw[0].paymentCount : 0;

    // 6c. Outstanding Receivables (Point-in-Time: active unpaid invoices as of now)
    const receivablesAggRaw = await Invoice.aggregate([
      {
        $match: {
          status: { $in: ['sent', 'partially_paid', 'overdue'] },
        },
      },
      {
        $group: {
          _id: null,
          outstandingReceivables: {
            $sum: { $max: [0, { $subtract: ['$total', '$amountPaid'] }] },
          },
          unpaidCount: { $sum: 1 },
        },
      },
    ]);
    const outstandingReceivables = receivablesAggRaw[0]
      ? Math.round(receivablesAggRaw[0].outstandingReceivables * 100) / 100
      : 0;
    const unpaidInvoiceCount = receivablesAggRaw[0] ? receivablesAggRaw[0].unpaidCount : 0;

    // 6d. Revenue Over Time (Accrual vs. Cash dual-series)
    // Format: Daily for <= 90 days; Monthly for > 90 days or 'all'
    const timeFormat = (!days || days > 90) ? '%Y-%m' : '%Y-%m-%d';

    const invoiceTimeRaw = await Invoice.aggregate([
      { $match: invoicedMatch },
      {
        $group: {
          _id: { $dateToString: { format: timeFormat, date: '$issuedDate' } },
          invoiced: { $sum: '$total' },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const paymentTimeRaw = await Payment.aggregate([
      { $match: paymentMatch },
      {
        $group: {
          _id: { $dateToString: { format: timeFormat, date: '$paidAt' } },
          collected: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const timeMap = new Map();
    for (const item of invoiceTimeRaw) {
      if (item._id) {
        timeMap.set(item._id, {
          date: item._id,
          invoiced: Math.round(item.invoiced * 100) / 100,
          collected: 0,
        });
      }
    }
    for (const item of paymentTimeRaw) {
      if (item._id) {
        const existing = timeMap.get(item._id) || { date: item._id, invoiced: 0, collected: 0 };
        existing.collected = Math.round(item.collected * 100) / 100;
        timeMap.set(item._id, existing);
      }
    }
    const revenueOverTime = Array.from(timeMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    // -------------------------------------------------------------
    // REPORT 7: Accounts Receivable Aging (Phase 9 Group B)
    // -------------------------------------------------------------
    // Point-in-time aging across all active unpaid invoices (sent, partially_paid, overdue)
    const arAgingRaw = await Invoice.aggregate([
      {
        $match: {
          status: { $in: ['sent', 'partially_paid', 'overdue'] },
        },
      },
      {
        $addFields: {
          outstanding: {
            $max: [0, { $subtract: ['$total', '$amountPaid'] }],
          },
          daysOverdue: {
            $cond: {
              if: { $or: [{ $eq: ['$dueDate', null] }, { $gt: ['$dueDate', now] }] },
              then: 0,
              else: {
                $divide: [{ $subtract: [now, '$dueDate'] }, 1000 * 60 * 60 * 24],
              },
            },
          },
        },
      },
      {
        $addFields: {
          bucket: {
            $switch: {
              branches: [
                { case: { $lte: ['$daysOverdue', 0] }, then: 'current' },
                { case: { $lte: ['$daysOverdue', 30] }, then: '1-30' },
                { case: { $lte: ['$daysOverdue', 60] }, then: '31-60' },
                { case: { $lte: ['$daysOverdue', 90] }, then: '61-90' },
              ],
              default: '90+',
            },
          },
        },
      },
      {
        $group: {
          _id: '$bucket',
          count: { $sum: 1 },
          totalValue: { $sum: '$outstanding' },
        },
      },
    ]);

    const BUCKET_DEFS = [
      { key: 'current', label: 'Current', sublabel: 'Not yet past due' },
      { key: '1-30', label: '1–30 Days', sublabel: '1–30 days overdue' },
      { key: '31-60', label: '31–60 Days', sublabel: '31–60 days overdue' },
      { key: '61-90', label: '61–90 Days', sublabel: '61–90 days overdue' },
      { key: '90+', label: '90+ Days', sublabel: '90+ days overdue' },
    ];

    const arMap = {};
    for (const item of arAgingRaw) {
      if (item._id) {
        arMap[item._id] = {
          count: item.count,
          totalValue: Math.round(item.totalValue * 100) / 100,
        };
      }
    }

    const totalArOutstanding = Math.round(
      arAgingRaw.reduce((sum, item) => sum + (item.totalValue || 0), 0) * 100
    ) / 100;
    const totalArCount = arAgingRaw.reduce((sum, item) => sum + (item.count || 0), 0);

    const arAging = {
      asOf: now.toISOString(),
      totalOutstanding: totalArOutstanding,
      totalInvoices: totalArCount,
      buckets: BUCKET_DEFS.map((b) => {
        const bucketVal = arMap[b.key]?.totalValue || 0;
        const bucketCount = arMap[b.key]?.count || 0;
        const pct = totalArOutstanding > 0 ? Number(((bucketVal / totalArOutstanding) * 100).toFixed(1)) : 0;
        return {
          key: b.key,
          label: b.label,
          sublabel: b.sublabel,
          count: bucketCount,
          totalValue: bucketVal,
          percentShare: pct,
        };
      }),
    };

    // -------------------------------------------------------------
    // REPORT 8: Revenue by Product & Category (Phase 9 Group C)
    // -------------------------------------------------------------
    const revenueByProductRaw = await Invoice.aggregate([
      { $match: invoicedMatch },
      { $unwind: '$lineItems' },
      {
        $group: {
          _id: { $ifNull: ['$lineItems.productId', '$lineItems.name'] },
          name: { $first: '$lineItems.name' },
          productId: { $first: '$lineItems.productId' },
          totalRevenue: { $sum: '$lineItems.lineTotal' },
          quantitySold: { $sum: '$lineItems.quantity' },
          invoiceCount: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: 'products',
          localField: 'productId',
          foreignField: '_id',
          as: 'productDoc',
        },
      },
      {
        $addFields: {
          product: { $arrayElemAt: ['$productDoc', 0] },
        },
      },
      {
        $project: {
          _id: 1,
          productId: 1,
          name: { $ifNull: ['$product.name', '$name'] },
          category: { $ifNull: ['$product.category', 'Custom Items'] },
          sku: { $ifNull: ['$product.sku', null] },
          isCustom: { $eq: ['$productId', null] },
          totalRevenue: { $round: ['$totalRevenue', 2] },
          quantitySold: 1,
          invoiceCount: 1,
        },
      },
      { $sort: { totalRevenue: -1 } },
      { $limit: 10 },
    ]);

    const revenueByCategoryRaw = await Invoice.aggregate([
      { $match: invoicedMatch },
      { $unwind: '$lineItems' },
      {
        $lookup: {
          from: 'products',
          localField: 'lineItems.productId',
          foreignField: '_id',
          as: 'productDoc',
        },
      },
      {
        $addFields: {
          category: {
            $ifNull: [{ $arrayElemAt: ['$productDoc.category', 0] }, 'Custom Items'],
          },
        },
      },
      {
        $group: {
          _id: '$category',
          totalRevenue: { $sum: '$lineItems.lineTotal' },
          quantitySold: { $sum: '$lineItems.quantity' },
        },
      },
      {
        $project: {
          category: '$_id',
          totalRevenue: { $round: ['$totalRevenue', 2] },
          quantitySold: 1,
          _id: 0,
        },
      },
      { $sort: { totalRevenue: -1 } },
    ]);

    // -------------------------------------------------------------
    // REPORT 9: Top Customers by Revenue (Phase 9 Group C)
    // -------------------------------------------------------------
    const topCustomersRaw = await Invoice.aggregate([
      {
        $match: {
          ...invoicedMatch,
          $or: [{ companyId: { $ne: null } }, { contactId: { $ne: null } }],
        },
      },
      {
        $addFields: {
          customerId: { $ifNull: ['$companyId', '$contactId'] },
          customerType: {
            $cond: {
              if: { $ne: ['$companyId', null] },
              then: 'company',
              else: 'contact',
            },
          },
        },
      },
      {
        $group: {
          _id: { id: '$customerId', type: '$customerType' },
          totalInvoiced: { $sum: '$total' },
          invoiceCount: { $sum: 1 },
        },
      },
      { $sort: { totalInvoiced: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: 'companies',
          localField: '_id.id',
          foreignField: '_id',
          as: 'companyDoc',
        },
      },
      {
        $lookup: {
          from: 'contacts',
          localField: '_id.id',
          foreignField: '_id',
          as: 'contactDoc',
        },
      },
      {
        $project: {
          _id: 0,
          id: '$_id.id',
          type: '$_id.type',
          totalInvoiced: { $round: ['$totalInvoiced', 2] },
          invoiceCount: 1,
          rawCompanyName: { $arrayElemAt: ['$companyDoc.name', 0] },
          rawContactName: { $arrayElemAt: ['$contactDoc.name', 0] },
        },
      },
    ]);

    const topCustomers = topCustomersRaw.map((cust) => {
      let resolvedName = cust.type === 'company' ? cust.rawCompanyName : cust.rawContactName;
      if (!resolvedName || typeof resolvedName !== 'string' || !resolvedName.trim()) {
        resolvedName = '(Deleted customer)';
      }
      const href =
        cust.type === 'company'
          ? `/dashboard/companies/${cust.id}`
          : `/dashboard/contacts/${cust.id}`;
      return {
        id: cust.id ? cust.id.toString() : null,
        name: resolvedName,
        type: cust.type,
        href,
        totalInvoiced: cust.totalInvoiced || 0,
        invoiceCount: cust.invoiceCount || 0,
      };
    });

    return Response.json({
      success: true,
      data: {
        leadsBySource,
        leadsByStatus,
        dealsByStage,
        totalPipelineValue,
        totalDealsCount,
        winLossRate,
        activityVolume,
        totalActivityVolume,
        dailyVolumeTrend: dailyVolumeRaw.map((d) => ({ date: d._id, count: d.count })),
        revenue: {
          overview: {
            totalInvoiced,
            invoicedCount,
            totalCollected,
            collectedCount,
            outstandingReceivables,
            unpaidInvoiceCount,
            rangeDays: days || 'all',
          },
          revenueOverTime,
          timeFormat,
          arAging,
          revenueByProduct: revenueByProductRaw,
          revenueByCategory: revenueByCategoryRaw,
          topCustomers,
        },
      },
    });
  } catch (err) {
    console.error('[GET /api/reports error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
