import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import api, { API_BASE_URL, getApiErrorMessage } from '../services/api';
import StatusBadge from '../components/StatusBadge';

export default function WorkflowExecutionPage() {
  const { executionId } = useParams();
  const navigate = useNavigate();

  const [execution, setExecution] = useState(null);
  const [stages, setStages] = useState([]);
  const [execStatus, setExecStatus] = useState('RUNNING');
  const [finalDecision, setFinalDecision] = useState(null);
  const [streamError, setStreamError] = useState('');
  const [retrying, setRetrying] = useState(false);

  const loadFullExecution = async () => {
    try {
      const res = await api.get(`/workflows/${executionId}`);
      const ex = res.data.execution;
      setExecution(ex);
      setStages(ex.stages || []);
      setExecStatus(ex.status);
      setFinalDecision(ex.finalDecision || null);
    } catch (err) {
      setStreamError(getApiErrorMessage(err));
    }
  };

  useEffect(() => {
    loadFullExecution();

    const sseUrl = `${API_BASE_URL}/workflows/${executionId}/events`;
    const eventSource = new EventSource(sseUrl, { withCredentials: true });

    eventSource.addEventListener('snapshot', (e) => {
      const payload = JSON.parse(e.data);
      setStages(payload.stages || []);
      setExecStatus(payload.executionStatus);
      if (payload.finalDecision) setFinalDecision(payload.finalDecision);
    });

    eventSource.addEventListener('stage_update', (e) => {
      const payload = JSON.parse(e.data);
      setStages(payload.stages || []);
      if (payload.executionStatus) setExecStatus(payload.executionStatus);
    });

    eventSource.addEventListener('workflow_completed', (e) => {
      const payload = JSON.parse(e.data);
      setExecStatus('COMPLETED');
      if (payload.finalDecision) setFinalDecision(payload.finalDecision);
      loadFullExecution();
      eventSource.close();
    });

    eventSource.addEventListener('workflow_failed', (e) => {
      const payload = JSON.parse(e.data);
      setExecStatus('FAILED');
      setStreamError(payload.error || 'Workflow execution failed');
      if (payload.stages) setStages(payload.stages);
      loadFullExecution();
      eventSource.close();
    });

    eventSource.onerror = () => {
      // EventSource automatically closes or reconnects; refresh persisted state from API
      eventSource.close();
      loadFullExecution();
    };

    return () => {
      eventSource.close();
    };
  }, [executionId]);

  const handleRetry = async () => {
    if (!execution?.applicationCode) return;
    setRetrying(true);
    try {
      const res = await api.post(
        `/vendors/applications/${execution.applicationCode}/review?async=true`,
        { retryOfExecutionId: execution.executionId }
      );
      navigate(`/workflows/${res.data.executionId}`);
    } catch (err) {
      setStreamError(getApiErrorMessage(err));
    } finally {
      setRetrying(false);
    }
  };

  const renderStageIcon = (status) => {
    if (status === 'completed') return <CheckCircle2 className="h-5 w-5 text-emerald-600" />;
    if (status === 'running') return <Loader2 className="h-5 w-5 text-indigo-600 animate-spin" />;
    if (status === 'failed') return <XCircle className="h-5 w-5 text-rose-600" />;
    if (status === 'review') return <AlertTriangle className="h-5 w-5 text-amber-600" />;
    return <Clock className="h-5 w-5 text-slate-300" />;
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to={
              execution?.applicationCode
                ? `/applications/${execution.applicationCode}`
                : '/applications'
            }
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Application {execution?.applicationCode || ''}
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Live Workflow Execution</h1>
          <p className="text-xs font-mono text-slate-500 mt-0.5">
            Execution ID: {executionId}
            {execution?.retryOfExecutionId && ` • Retry of ${execution.retryOfExecutionId}`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <StatusBadge status={execStatus} />
          <button
            onClick={loadFullExecution}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync
          </button>
          {execution?.applicationCode && (
            <button
              onClick={handleRetry}
              disabled={retrying}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Re-run Workflow
            </button>
          )}
        </div>
      </div>

      {streamError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {streamError}
        </div>
      )}

      {/* 9-Stage Live Pipeline */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="font-semibold text-slate-900 mb-4">
          Execution Pipeline (Real-Time Server-Sent Events)
        </h2>

        <div className="space-y-3">
          {stages.map((stage) => (
            <div
              key={stage.stageNumber}
              className={`rounded-xl border p-4 transition-colors ${
                stage.status === 'running'
                  ? 'border-indigo-300 bg-indigo-50/40'
                  : stage.status === 'failed'
                  ? 'border-rose-200 bg-rose-50/40'
                  : stage.status === 'review'
                  ? 'border-amber-200 bg-amber-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  {renderStageIcon(stage.status)}
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {stage.stageNumber}. {stage.label}
                    </div>
                    {stage.result && (
                      <p className="text-xs text-slate-600 mt-0.5">{stage.result}</p>
                    )}
                    {stage.error && (
                      <p className="text-xs text-rose-600 mt-0.5 font-medium">{stage.error}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right text-[11px] text-slate-400">
                    {stage.startedAt && (
                      <div>Start: {new Date(stage.startedAt).toLocaleTimeString()}</div>
                    )}
                    {stage.completedAt && (
                      <div>Done: {new Date(stage.completedAt).toLocaleTimeString()}</div>
                    )}
                  </div>
                  <StatusBadge status={stage.status} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Final Decision Banner */}
      {finalDecision && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">Onboarding Decision</h2>
            <StatusBadge status={finalDecision.status} />
          </div>
          <p className="text-sm text-slate-700">{finalDecision.reason}</p>
          {finalDecision.aiExplanation && (
            <div className="rounded-lg bg-indigo-50/70 border border-indigo-100 p-3.5 text-xs text-indigo-950">
              <span className="font-semibold">AI Compliance Summary (Advisory): </span>
              {finalDecision.aiExplanation}
            </div>
          )}
          {finalDecision.recommendedAction && (
            <div className="text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Recommended Next Action: </span>
              {finalDecision.recommendedAction}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
