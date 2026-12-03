import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  History,
  MessageSquarePlus,
  Play,
  Save,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import api, { API_BASE_URL, getApiErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';

export default function ApplicationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Admin review state
  const [reason, setReason] = useState('');
  const [acting, setActing] = useState(false);

  // Follow-up message editor state
  const [followUpSubject, setFollowUpSubject] = useState('');
  const [followUpBody, setFollowUpBody] = useState('');
  const [copied, setCopied] = useState(false);
  const [savingFollowUp, setSavingFollowUp] = useState(false);

  const loadDetails = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/vendors/applications/${id}`);
      setData(res.data);
      const fu = res.data.application?.followUpMessage;
      if (fu) {
        setFollowUpSubject(fu.subject || '');
        setFollowUpBody(fu.body || '');
      }
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetails();
  }, [id]);

  const handleRunReview = async () => {
    setError('');
    setActing(true);
    try {
      const res = await api.post(`/vendors/applications/${id}/review?async=true`);
      navigate(`/workflows/${res.data.executionId}`);
    } catch (err) {
      setError(getApiErrorMessage(err));
      setActing(false);
    }
  };

  const handleAdminAction = async (actionType) => {
    if (!reason.trim() || reason.trim().length < 5) {
      setError('Please enter a decision reason (minimum 5 characters).');
      return;
    }
    setError('');
    setActionMsg('');
    setActing(true);
    try {
      const endpoint =
        actionType === 'approve'
          ? `/admin/applications/${id}/approve`
          : actionType === 'reject'
          ? `/admin/applications/${id}/reject`
          : `/admin/applications/${id}/request-information`;

      const payload =
        actionType === 'request-information'
          ? { reason: reason.trim(), subject: followUpSubject, body: followUpBody }
          : { reason: reason.trim() };

      const res = await api.post(endpoint, payload);
      setActionMsg(res.data.message);
      setReason('');
      await loadDetails();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setActing(false);
    }
  };

  const handleSaveFollowUp = async () => {
    setSavingFollowUp(true);
    setError('');
    setActionMsg('');
    try {
      await api.patch(`/admin/applications/${id}/follow-up`, {
        subject: followUpSubject,
        body: followUpBody,
      });
      setActionMsg('Follow-up message draft saved.');
      await loadDetails();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSavingFollowUp(false);
    }
  };

  const handleCopyFollowUp = async () => {
    const text = `Subject: ${followUpSubject}\n\n${followUpBody}`;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading application details...</div>;
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
        {error || 'Application not found.'}
      </div>
    );
  }

  const { application, documents, executions, auditLogs } = data;
  const decision = application.decision || {};
  const dup = application.duplicateMatch || {};

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/applications"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Vendor Applications
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{application.companyName}</h1>
            <span className="font-mono text-xs bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md font-semibold">
              {application.applicationId}
            </span>
            <StatusBadge status={application.status} />
            <StatusBadge status={application.riskLevel || 'MEDIUM'} label={`Risk: ${application.riskLevel || 'MEDIUM'}`} />
          </div>
        </div>

        <button
          onClick={handleRunReview}
          disabled={acting}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          <Play className="h-4 w-4" />
          Run Onboarding Review
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}
      {actionMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          {actionMsg}
        </div>
      )}

      {/* Duplicate Detection Banner */}
      {dup.isDuplicate && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-sm text-rose-900">
            <div className="font-bold">
              Duplicate Vendor Detected — Reference: {dup.matchedReferenceCode} ({dup.matchedCompanyName})
            </div>
            <ul className="list-disc pl-5 mt-1 text-xs space-y-0.5">
              {(dup.matchReasons || []).map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Overview + Decision */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="font-semibold text-slate-900 border-b border-slate-100 pb-2">
            Vendor Submission Profile
          </h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Contact Person</dt>
              <dd className="font-medium text-slate-900">{application.contactPerson}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Business Email</dt>
              <dd className="font-medium text-slate-900 break-all">{application.companyEmail}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Phone</dt>
              <dd className="font-medium text-slate-900">{application.phoneNumber}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Country</dt>
              <dd className="font-medium text-slate-900">{application.country}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Tax ID</dt>
              <dd className="font-mono text-xs font-semibold text-slate-900">
                {application.taxRegistrationNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Company Reg No.</dt>
              <dd className="font-mono text-xs font-semibold text-slate-900">
                {application.companyRegistrationNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Bank Account Holder</dt>
              <dd className="font-medium text-slate-900">
                {application.bankDetails?.accountHolderName}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Bank &amp; Masked Account</dt>
              <dd className="font-medium text-slate-900">
                {application.bankDetails?.bankName} ({application.bankDetails?.accountNumberMasked})
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="font-semibold text-slate-900">Validation &amp; Decision Engine</h2>
            {decision.status && <StatusBadge status={decision.status} />}
          </div>

          {decision.reason ? (
            <>
              <p className="text-sm text-slate-800 font-medium">{decision.reason}</p>
              {decision.aiExplanation && (
                <div className="rounded-lg bg-indigo-50/70 border border-indigo-100 p-3 text-xs text-indigo-950">
                  <span className="font-semibold">AI Advisory Explanation: </span>
                  {decision.aiExplanation}
                </div>
              )}
              {decision.recommendedAction && (
                <p className="text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">Recommended Action: </span>
                  {decision.recommendedAction}
                </p>
              )}

              <div className="space-y-2 pt-2">
                {(decision.checks || []).map((chk) => (
                  <div
                    key={chk.code}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{chk.name}</div>
                      <div className="text-slate-600">{chk.detail}</div>
                    </div>
                    <StatusBadge status={chk.status} />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">
              No automated review has completed yet. Click &ldquo;Run Onboarding Review&rdquo; to
              execute the 9-stage workflow.
            </p>
          )}
        </div>
      </div>

      {/* Uploaded Documents & Extracted Fields */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="font-semibold text-slate-900 flex items-center gap-2">
          <FileText className="h-5 w-5 text-indigo-600" />
          Uploaded Documents &amp; Extracted Information ({documents.length})
        </h2>

        {documents.length === 0 ? (
          <p className="text-sm text-slate-500">No documents uploaded for this application.</p>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {documents.map((doc) => (
              <div
                key={doc._id}
                className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {doc.originalName}
                    </div>
                    <div className="text-xs text-slate-500">
                      Category: <span className="font-medium">{doc.category}</span> • Method:{' '}
                      {doc.extractionMethod}
                    </div>
                  </div>
                  <StatusBadge status={doc.extractionStatus} />
                </div>

                {doc.extractionError && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{doc.extractionError}</span>
                  </div>
                )}

                {doc.extractedData && doc.extractionStatus === 'COMPLETED' && (
                  <div className="rounded-lg bg-white border border-slate-200 p-3 text-xs space-y-1">
                    <div className="font-semibold text-slate-700 mb-1">
                      Extracted Fields ({doc.extractedData.extractionSource})
                    </div>
                    <div>Company: {doc.extractedData.companyName || '—'}</div>
                    <div>Tax ID: {doc.extractedData.taxId || '—'}</div>
                    <div>Reg No: {doc.extractedData.registrationNumber || '—'}</div>
                    {doc.extractedData.accountHolderName && (
                      <div>Account Holder: {doc.extractedData.accountHolderName}</div>
                    )}
                  </div>
                )}

                <div className="pt-1">
                  <a
                    href={`${API_BASE_URL}/vendors/applications/${application._id}/documents/${doc._id}/file`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    View / Download Document
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Follow-up Automation (Admin / Pending) */}
      {(application.status === 'PENDING' || followUpBody) && (
        <div className="rounded-xl border border-amber-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">
              Vendor Follow-Up Message (Automated Draft)
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyFollowUp}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied!' : 'Copy to Clipboard'}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleSaveFollowUp}
                  disabled={savingFollowUp}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Draft
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Subject</label>
              <input
                value={followUpSubject}
                onChange={(e) => setFollowUpSubject(e.target.value)}
                readOnly={!isAdmin}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Message Body</label>
              <textarea
                rows={7}
                value={followUpBody}
                onChange={(e) => setFollowUpBody(e.target.value)}
                readOnly={!isAdmin}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
        </div>
      )}

      {/* Admin Manual Review Panel */}
      {isAdmin && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="font-semibold text-slate-900">Admin Manual Review Decision</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Decision Reason (Required for audit trail)
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Enter compliance verification notes or rejection reason..."
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={acting || dup.isDuplicate}
              onClick={() => handleAdminAction('approve')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              Approve Vendor
            </button>
            <button
              type="button"
              disabled={acting}
              onClick={() => handleAdminAction('request-information')}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <MessageSquarePlus className="h-4 w-4" />
              Request Information
            </button>
            <button
              type="button"
              disabled={acting}
              onClick={() => handleAdminAction('reject')}
              className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <XCircle className="h-4 w-4" />
              Reject Application
            </button>
          </div>
        </div>
      )}

      {/* Workflow History & Audit Logs */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <History className="h-4 w-4 text-indigo-600" />
            Workflow Execution History ({executions.length})
          </h2>
          {executions.length === 0 ? (
            <p className="text-xs text-slate-500">No executions yet.</p>
          ) : (
            <div className="space-y-2">
              {executions.map((ex) => (
                <Link
                  key={ex._id}
                  to={`/workflows/${ex.executionId}`}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 hover:bg-slate-50 text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold text-indigo-700">{ex.executionId}</div>
                    <div className="text-slate-500">
                      {new Date(ex.startedAt).toLocaleString()}
                    </div>
                  </div>
                  <StatusBadge status={ex.finalDecision?.status || ex.status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
          <h2 className="font-semibold text-slate-900">Application Audit Log ({auditLogs.length})</h2>
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {auditLogs.map((log) => (
              <div key={log._id} className="border-b border-slate-100 pb-2 text-xs last:border-0">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-slate-800">{log.action}</span>
                  <span className="text-slate-400">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-slate-600 mt-0.5">{log.reason}</p>
                <p className="text-[11px] text-slate-400">Actor: {log.actorEmail}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
