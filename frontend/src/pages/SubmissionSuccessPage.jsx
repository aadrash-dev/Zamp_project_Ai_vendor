import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, FileText, ShieldCheck, Workflow } from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api';
import StatusBadge from '../components/StatusBadge';

export default function SubmissionSuccessPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const executionIdParam = searchParams.get('executionId') || '';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get(`/vendors/applications/${id}`)
      .then((res) => setData(res.data))
      .catch((err) => setError(getApiErrorMessage(err)));
  }, [id]);

  if (error) {
    return (
      <div className="max-w-2xl mx-auto rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
        {error}
      </div>
    );
  }

  if (!data) {
    return <div className="max-w-2xl mx-auto p-8 text-center text-slate-500">Loading submission...</div>;
  }

  const { application, documents } = data;
  const executionId = executionIdParam || application.latestExecutionId;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="rounded-2xl border border-emerald-200 bg-white p-8 shadow-xs text-center space-y-3">
        <div className="mx-auto h-12 w-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Vendor Application Submitted</h1>
        <p className="text-sm text-slate-600">
          Your onboarding submission has been persisted to MongoDB and queued for automated
          compliance verification.
        </p>
        <div className="inline-flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-2 mt-2">
          <span className="text-xs font-medium text-slate-500">Application ID:</span>
          <span className="font-mono text-sm font-bold text-indigo-700">
            {application.applicationId}
          </span>
          <StatusBadge status={application.status} />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="font-semibold text-slate-900">Submission Summary</h2>
        <dl className="grid sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-slate-500">Company Legal Name</dt>
            <dd className="font-medium text-slate-900">{application.companyName}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Country / Tax ID</dt>
            <dd className="font-medium text-slate-900">
              {application.country} • {application.taxRegistrationNumber}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Bank Account (Masked)</dt>
            <dd className="font-medium text-slate-900">
              {application.bankDetails?.bankName} • {application.bankDetails?.accountNumberMasked}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Uploaded Documents</dt>
            <dd className="font-medium text-slate-900 flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-indigo-600" />
              {documents.length} file(s) attached
            </dd>
          </div>
        </dl>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/applications/${application.applicationId}`}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ShieldCheck className="h-4 w-4 text-indigo-600" />
          View Application Details
        </Link>

        {executionId && (
          <Link
            to={`/workflows/${executionId}`}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Workflow className="h-4 w-4" />
            Watch Live Workflow Execution
            <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
    </div>
  );
}
