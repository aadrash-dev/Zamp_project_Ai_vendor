import Vendor from '../models/Vendor.js';
import VendorApplication from '../models/VendorApplication.js';
import WorkflowExecution from '../models/WorkflowExecution.js';
import AuditLog from '../models/AuditLog.js';

export async function getDashboardSummary(_req, res, next) {
  try {
    const [
      totalVendors,
      statusCounts,
      requiringReviewCount,
      recentApplications,
      recentAuditLogs,
      recentExecutions,
    ] = await Promise.all([
      Vendor.countDocuments({ status: 'ACTIVE' }),
      VendorApplication.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      VendorApplication.countDocuments({ manualReviewRequired: true }),
      VendorApplication.find({})
        .sort({ createdAt: -1 })
        .limit(10)
        .select(
          'applicationId companyName country status riskLevel manualReviewRequired decision.reason duplicateMatch.isDuplicate latestExecutionId createdAt updatedAt'
        ),
      AuditLog.find().sort({ createdAt: -1 }).limit(15),
      WorkflowExecution.find()
        .sort({ createdAt: -1 })
        .limit(8)
        .select('executionId applicationCode status startedAt completedAt finalDecision.status'),
    ]);

    const countsMap = {
      SUBMITTED: 0,
      PROCESSING: 0,
      APPROVED: 0,
      PENDING: 0,
      REJECTED: 0,
    };

    for (const row of statusCounts) {
      if (row._id in countsMap) {
        countsMap[row._id] = row.count;
      }
    }

    const totalApplications = Object.values(countsMap).reduce((sum, v) => sum + v, 0);

    res.json({
      summary: {
        totalVendors: Math.max(totalVendors, countsMap.APPROVED),
        activeApprovedVendors: totalVendors,
        totalApplications,
        approvedVendors: countsMap.APPROVED,
        pendingVendors: countsMap.PENDING,
        rejectedVendors: countsMap.REJECTED,
        submittedOrProcessing: countsMap.SUBMITTED + countsMap.PROCESSING,
        applicationsRequiringReview: requiringReviewCount,
      },
      recentApplications,
      recentAuditLogs,
      recentExecutions,
    });
  } catch (err) {
    next(err);
  }
}
