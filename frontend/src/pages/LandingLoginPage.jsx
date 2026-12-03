import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Lock,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage } from '../services/api';

export default function LandingLoginPage() {
  const { user, loading, login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!loading && user) {
    return <Navigate to={user.role === 'admin' ? '/admin/dashboard' : '/applications'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedUser =
        mode === 'login' ? await login(email, password) : await register(name, email, password);
      navigate(loggedUser.role === 'admin' ? '/admin/dashboard' : '/register-vendor');
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoCredentials = (type) => {
    setMode('login');
    setError('');
    if (type === 'admin') {
      setEmail('admin@vendorflow.ai');
      setPassword('Admin@12345');
    } else {
      setEmail('vendor@abctech.demo');
      setPassword('Vendor@12345');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/60 flex flex-col">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="font-bold text-slate-900 text-lg">VendorFlow AI</span>
            </div>
          </div>
          <div className="text-xs text-slate-500 font-medium">
            Automated Vendor Onboarding &amp; Compliance Engine
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 lg:py-16 grid lg:grid-cols-12 gap-10 items-center">
        {/* Left Hero */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 border border-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-700">
            <Workflow className="h-3.5 w-3.5" />
            End-to-End Deterministic + AI-Assisted Onboarding
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
            From Vendor Submission to Auditable Approval in Seconds.
          </h1>
          <p className="text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
            Upload compliance certificates, extract structured tax &amp; corporate identifiers,
            detect duplicates across jurisdictions, verify bank holder consistency, and stream every
            workflow stage in real time.
          </p>

          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            {[
              {
                icon: FileSearch,
                title: 'Real Document Processing',
                desc: 'PDF text extraction & OCR fallback with deterministic + Gemini JSON parsing.',
              },
              {
                icon: ShieldCheck,
                title: 'Deterministic Decision Rules',
                desc: 'Country-configurable tax ID, registration, and bank holder validation.',
              },
              {
                icon: Workflow,
                title: 'Live 9-Stage SSE Execution',
                desc: 'Real-time Server-Sent Events progress with full MongoDB audit history.',
              },
              {
                icon: CheckCircle2,
                title: 'Human-in-the-Loop Review',
                desc: 'Admin approval, rejection, and automated follow-up drafting for pending cases.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-center gap-2.5 font-semibold text-slate-900 text-sm mb-1">
                    <Icon className="h-4 w-4 text-indigo-600 shrink-0" />
                    {item.title}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl bg-white border border-slate-200 shadow-lg p-6 sm:p-8">
            <div className="flex rounded-lg bg-slate-100 p-1 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-md transition-all ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-md transition-all ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Vendor Sign Up
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya Sharma"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {submitting
                    ? 'Authenticating...'
                    : mode === 'login'
                    ? 'Sign In to Portal'
                    : 'Create Vendor Account'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* Demo Quick-Fill */}
            <div className="mt-6 pt-5 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2.5">
                Seeded Demo Accounts
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => fillDemoCredentials('admin')}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 transition-colors text-left"
                >
                  <div className="font-semibold">Admin Reviewer</div>
                  <div className="text-[11px] text-slate-500 truncate">admin@vendorflow.ai</div>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemoCredentials('vendor')}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 transition-colors text-left"
                >
                  <div className="font-semibold">Vendor Portal</div>
                  <div className="text-[11px] text-slate-500 truncate">vendor@abctech.demo</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
