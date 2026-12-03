import { useEffect, useState } from 'react';
import { Save, Settings } from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api';

export default function BusinessRulesPage() {
  const [rules, setRules] = useState([]);
  const [selectedCode, setSelectedCode] = useState('IN');
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadRules = async () => {
    try {
      const res = await api.get('/rules');
      const list = res.data.rules || [];
      setRules(list);
      const current = list.find((r) => r.countryCode === selectedCode) || list[0];
      if (current) {
        setSelectedCode(current.countryCode);
        setForm({ ...current });
      }
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  useEffect(() => {
    loadRules();
  }, []);

  const handleSelectRule = (code) => {
    setSelectedCode(code);
    setMessage('');
    setError('');
    const found = rules.find((r) => r.countryCode === code);
    if (found) setForm({ ...found });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const res = await api.put(`/rules/${form.countryCode}`, {
        countryName: form.countryName,
        taxIdLabel: form.taxIdLabel,
        taxIdPattern: form.taxIdPattern,
        taxIdExample: form.taxIdExample,
        regNumberLabel: form.regNumberLabel,
        regNumberPattern: form.regNumberPattern,
        regNumberExample: form.regNumberExample,
        bankCodeLabel: form.bankCodeLabel,
        bankCodePattern: form.bankCodePattern,
        autoApproveEnabled: form.autoApproveEnabled,
        strictNameMatch: form.strictNameMatch,
        isActive: form.isActive,
      });
      setMessage(`Saved business rules for ${res.data.rule.countryCode}.`);
      await loadRules();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="h-6 w-6 text-indigo-600" />
          Country Validation &amp; Business Rules
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Configure jurisdiction-specific Tax ID regex patterns, registration rules, and
          auto-approval thresholds stored in MongoDB.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          {message}
        </div>
      )}

      <div className="grid md:grid-cols-12 gap-6">
        <div className="md:col-span-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-2 h-fit">
          <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-2 pb-1">
            Configured Jurisdictions
          </h2>
          {rules.map((r) => (
            <button
              key={r.countryCode}
              onClick={() => handleSelectRule(r.countryCode)}
              className={`w-full text-left rounded-lg px-3 py-2.5 text-sm transition-colors flex items-center justify-between ${
                selectedCode === r.countryCode
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{r.countryName}</span>
              <span className="font-mono text-xs">{r.countryCode}</span>
            </button>
          ))}
        </div>

        <div className="md:col-span-8">
          {form && (
            <form
              onSubmit={handleSave}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-semibold text-slate-900">
                  {form.countryName} ({form.countryCode})
                </h2>
                <span className="text-xs text-slate-500">
                  Required Docs: {(form.requiredDocumentCategories || []).join(', ')}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tax ID Label
                  </label>
                  <input
                    value={form.taxIdLabel || ''}
                    onChange={(e) => setForm({ ...form, taxIdLabel: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tax ID Example
                  </label>
                  <input
                    value={form.taxIdExample || ''}
                    onChange={(e) => setForm({ ...form, taxIdExample: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tax ID Regex Pattern
                  </label>
                  <input
                    value={form.taxIdPattern || ''}
                    onChange={(e) => setForm({ ...form, taxIdPattern: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Registration Number Label
                  </label>
                  <input
                    value={form.regNumberLabel || ''}
                    onChange={(e) => setForm({ ...form, regNumberLabel: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Registration Example
                  </label>
                  <input
                    value={form.regNumberExample || ''}
                    onChange={(e) => setForm({ ...form, regNumberExample: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Registration Number Regex Pattern
                  </label>
                  <input
                    value={form.regNumberPattern || ''}
                    onChange={(e) => setForm({ ...form, regNumberPattern: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(form.autoApproveEnabled)}
                    onChange={(e) => setForm({ ...form, autoApproveEnabled: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Auto-Approve when all checks pass
                </label>

                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(form.strictNameMatch)}
                    onChange={(e) => setForm({ ...form, strictNameMatch: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Strict Bank Holder Name Match
                </label>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {saving ? 'Saving...' : 'Save Rule'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
