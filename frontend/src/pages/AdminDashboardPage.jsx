import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Play,
  RefreshCw,
  Users,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api';
import StatusBadge from '../components/StatusBadge';

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [runningId, setRunningId] = useState('');

  const loadSummary = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/dashboard/summary');
      setData(res.data);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  const handleRunReview = async (appId) => {
    setRunningId(appId);
    try {
      const res = await api.post(`/vendors/applications/${appId}/review?async=true`);
      navigate(`/workflows/${res.data.executionId}`);
    } catch (err) {
      setError(getApiErrorMessage(err));
      setRunningId('');
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading dashboard metrics...</div>;
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  const summary = data?.summary || {};
  const recentApplications = data?.recentApplications || [];
  const recentAuditLogs = data?.recentAuditLogs || [];

  const cards = [
    {
      label: 'Total Vendors',
      value: summary.totalApplications ?? summary.totalVendors ?? 0,
      icon: Users,
      accent: 'text-indigo-600 bg-indigo-50',
    },
    {
      label: 'Approved Vendors',
      value: summary.approvedVendors ?? 0,
      icon: CheckCircle2,
      accent: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Pending Vendors',
      value: summary.pendingVendors ?? 0,
      icon: Clock,
      accent: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Rejected Vendors',
      value: summary.rejectedVendors ?? 0,
      icon: XCircle,
      accent: 'text-rose-600 bg-rose-50',
    },
    {
      label: 'Requiring Review',
      value: summary.applicationsRequiringReview ?? 0,
      icon: AlertTriangle,
      accent: 'text-orange-600 bg-orange-50',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Procurement Onboarding Dashboard</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Live metrics aggregated directly from MongoDB vendor applications and audit logs.
          </p>
        </div>
        <button
          onClick={loadSummary}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex items-center justify-between"
            >
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                  {card.label}
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{card.value}</p>
              </div>
              <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${card.accent}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Recent Applications Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Recent Vendor Applications</h2>
          <Link
            to="/applications"
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            View all →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-6 py-3 font-semibold">Application ID</th>
                <th className="px-6 py-3 font-semibold">Company Name</th>
                <th className="px-6 py-3 font-semibold">Submission Date</th>
                <th className="px-6 py-3 font-semibold">Status</th>
                <th className="px-6 py-3 font-semibold">Risk / Review</th>
                <th className="px-6 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentApplications.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    No applications found in database.
                  </td>
                </tr>
              ) : (
                recentApplications.map((app) => (
                  <tr key={app._id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5 font-mono text-xs font-semibold text-indigo-700">
                      {app.applicationId}
                    </td>
                    <td className="px-6 py-3.5 font-medium text-slate-900">
                      <div>{app.companyName}</div>
                      <div className="text-xs text-slate-500">{app.country}</div>
                    </td>
                    <td className="px-6 py-3.5 text-slate-600">
                      {new Date(app.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-3.5">
                      <StatusBadge status={app.status} />
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={app.riskLevel || 'MEDIUM'} />
                        {app.manualReviewRequired && (
                          <span className="text-xs font-medium text-amber-700">Manual Review</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => handleRunReview(app._id)}
                          disabled={runningId === app._id}
                          className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                        >
                          <Play className="h-3 w-3" />
                          Run Review
                        </button>
                        <Link
                          to={`/applications/${app.applicationId}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Details
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Audit Logs */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="font-semibold text-slate-900 mb-4">Recent Audit Trail</h2>
        <div className="space-y-3">
          {recentAuditLogs.length === 0 ? (
            <p className="text-sm text-slate-500">No audit events recorded yet.</p>
          ) : (
            recentAuditLogs.map((log) => (
              <div
                key={log._id}
                className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-slate-100 pb-2.5 last:border-0 last:pb-0"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                    {log.action}
                  </span>
                  {log.applicationCode && (
                    <Link
                      to={`/applications/${log.applicationCode}`}
                      className="font-mono text-indigo-600 hover:underline"
                    >
                      {log.applicationCode}
                    </Link>
                  )}
                  <span className="text-slate-700">{log.reason}</span>
                </div>
                <div className="text-slate-400">
                  {log.actorEmail} • {new Date(log.createdAt).toLocaleString()}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
