import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  FileUp,
  Landmark,
  Loader2,
  Lock,
  Trash2,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api';

const ALLOWED_EXTS = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'];
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const DOC_SLOTS = [
  {
    category: 'tax_certificate',
    label: 'Tax Registration Certificate',
    required: true,
    hint: 'GSTIN / EIN / VAT certificate (PDF or Image)',
  },
  {
    category: 'company_registration',
    label: 'Company Registration Certificate',
    required: true,
    hint: 'Certificate of Incorporation / Corporate Registry',
  },
  {
    category: 'bank_proof',
    label: 'Bank Proof Document',
    required: true,
    hint: 'Cancelled cheque / Bank verification letter',
  },
  {
    category: 'compliance_other',
    label: 'Additional Compliance Document',
    required: false,
    hint: 'Optional ISO / SOC2 / MSME certificate',
  },
];

export default function VendorRegistrationPage() {
  const navigate = useNavigate();
  const [rules, setRules] = useState([]);
  const [form, setForm] = useState({
    companyName: '',
    companyEmail: '',
    contactPerson: '',
    phoneNumber: '',
    country: 'IN',
    companyRegistrationNumber: '',
    taxRegistrationNumber: '',
    accountHolderName: '',
    bankName: '',
    accountNumber: '',
    ifscOrSwift: '',
  });
  const [filesByCategory, setFilesByCategory] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [statusStep, setStatusStep] = useState('');
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `vfa-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  useEffect(() => {
    api
      .get('/rules')
      .then((res) => setRules(res.data.rules || []))
      .catch(() => {});
  }, []);

  const activeRule = useMemo(() => {
    return (
      rules.find((r) => r.countryCode === form.country) ||
      rules.find((r) => r.countryCode === 'DEFAULT') ||
      null
    );
  }, [rules, form.country]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleFileSelect = (category, file) => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const hasValidExt = ALLOWED_EXTS.some((ext) => lowerName.endsWith(ext));

    if (!hasValidExt) {
      setSubmitError(
        `Unsupported file type for "${file.name}". Please upload PDF, PNG, JPG, or WEBP.`
      );
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setSubmitError(`File "${file.name}" exceeds the 5 MB size limit.`);
      return;
    }

    setSubmitError('');
    setFilesByCategory((prev) => ({ ...prev, [category]: file }));
  };

  const removeFile = (category) => {
    setFilesByCategory((prev) => {
      const next = { ...prev };
      delete next[category];
      return next;
    });
  };

  const validateClientForm = () => {
    const errs = {};
    if (!form.companyName.trim()) errs.companyName = 'Company legal name is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.companyEmail.trim())) {
      errs.companyEmail = 'Valid business email is required.';
    }
    if (!form.contactPerson.trim()) errs.contactPerson = 'Contact person is required.';
    if (!/^[+\d\s()-]{7,25}$/.test(form.phoneNumber.trim())) {
      errs.phoneNumber = 'Valid phone number is required.';
    }
    if (!form.companyRegistrationNumber.trim()) {
      errs.companyRegistrationNumber = 'Company registration number is required.';
    }
    if (!form.taxRegistrationNumber.trim()) {
      errs.taxRegistrationNumber = 'Tax registration number is required.';
    }
    if (!form.accountHolderName.trim()) {
      errs.accountHolderName = 'Account holder name is required.';
    }
    if (!form.bankName.trim()) errs.bankName = 'Bank name is required.';
    const cleanAcc = form.accountNumber.replace(/\s+/g, '');
    if (!/^[A-Za-z0-9]{6,24}$/.test(cleanAcc)) {
      errs.accountNumber = 'Bank account number must be 6-24 alphanumeric characters.';
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!validateClientForm()) {
      setSubmitError('Please fix the highlighted validation errors before submitting.');
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);

    try {
      setStatusStep('Submitting vendor application...');
      const appRes = await api.post('/vendors/applications', {
        companyName: form.companyName.trim(),
        companyEmail: form.companyEmail.trim(),
        contactPerson: form.contactPerson.trim(),
        phoneNumber: form.phoneNumber.trim(),
        country: form.country,
        companyRegistrationNumber: form.companyRegistrationNumber.trim(),
        taxRegistrationNumber: form.taxRegistrationNumber.trim(),
        idempotencyKey,
        bankDetails: {
          accountHolderName: form.accountHolderName.trim(),
          bankName: form.bankName.trim(),
          accountNumber: form.accountNumber.replace(/\s+/g, ''),
          ifscOrSwift: form.ifscOrSwift.trim(),
        },
      });

      const application = appRes.data.application;
      const attachedEntries = Object.entries(filesByCategory);

      if (attachedEntries.length > 0) {
        setStatusStep(`Uploading ${attachedEntries.length} supporting document(s)...`);
        const formData = new FormData();
        const categories = [];
        for (const [cat, file] of attachedEntries) {
          formData.append('documents', file);
          categories.push(cat);
        }
        formData.append('categories', JSON.stringify(categories));

        await api.post(`/vendors/applications/${application._id}/documents`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (evt) => {
            if (evt.total) {
              setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
            }
          },
        });
      }

      setStatusStep('Starting automated onboarding workflow...');
      const reviewRes = await api.post(`/vendors/applications/${application._id}/review?async=true`);
      const executionId = reviewRes.data.executionId;

      navigate(`/submission-success/${application.applicationId}?executionId=${executionId}`);
    } catch (err) {
      setSubmitError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
      setStatusStep('');
    }
  };

  const countryOptions = rules.filter((r) => r.countryCode !== 'DEFAULT');

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Vendor Onboarding Registration</h1>
        <p className="text-sm text-slate-600 mt-1">
          Submit your legal, banking, and compliance documentation for automated verification.
        </p>
      </div>

      {submitError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{submitError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        {/* Company Information */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Building2 className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Company Information</h2>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Company Legal Name *
              </label>
              <input
                name="companyName"
                value={form.companyName}
                onChange={handleChange}
                placeholder="ABC Technologies Pvt Ltd"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.companyName && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.companyName}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Business Email *
              </label>
              <input
                type="email"
                name="companyEmail"
                value={form.companyEmail}
                onChange={handleChange}
                placeholder="compliance@abctech.com"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.companyEmail && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.companyEmail}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Contact Person *
              </label>
              <input
                name="contactPerson"
                value={form.contactPerson}
                onChange={handleChange}
                placeholder="Ananya Verma"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.contactPerson && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.contactPerson}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Phone Number *
              </label>
              <input
                name="phoneNumber"
                value={form.phoneNumber}
                onChange={handleChange}
                placeholder="+91 9876543210"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.phoneNumber && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.phoneNumber}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Country / Jurisdiction *
              </label>
              <select
                name="country"
                value={form.country}
                onChange={handleChange}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {countryOptions.length > 0 ? (
                  countryOptions.map((r) => (
                    <option key={r.countryCode} value={r.countryCode}>
                      {r.countryName} ({r.countryCode})
                    </option>
                  ))
                ) : (
                  <>
                    <option value="IN">India (IN)</option>
                    <option value="US">United States (US)</option>
                    <option value="GB">United Kingdom (GB)</option>
                    <option value="SG">Singapore (SG)</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {activeRule?.regNumberLabel || 'Company Registration Number'} *
              </label>
              <input
                name="companyRegistrationNumber"
                value={form.companyRegistrationNumber}
                onChange={handleChange}
                placeholder={activeRule?.regNumberExample || 'DEMO-REG-1001'}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {activeRule?.regNumberExample && (
                <p className="text-xs text-slate-400 mt-1">Example: {activeRule.regNumberExample}</p>
              )}
              {fieldErrors.companyRegistrationNumber && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.companyRegistrationNumber}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {activeRule?.taxIdLabel || 'Tax Registration Number'} *
              </label>
              <input
                name="taxRegistrationNumber"
                value={form.taxRegistrationNumber}
                onChange={handleChange}
                placeholder={activeRule?.taxIdExample || 'DEMO-TAX-12345'}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {activeRule?.taxIdExample && (
                <p className="text-xs text-slate-400 mt-1">Example: {activeRule.taxIdExample}</p>
              )}
              {fieldErrors.taxRegistrationNumber && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.taxRegistrationNumber}</p>
              )}
            </div>
          </div>
        </section>

        {/* Bank Information */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Landmark className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Bank Account Details</h2>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full font-medium">
              <Lock className="h-3 w-3" />
              Account number masked &amp; hashed at rest
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Account Holder Name *
              </label>
              <input
                name="accountHolderName"
                value={form.accountHolderName}
                onChange={handleChange}
                placeholder="ABC Technologies Pvt Ltd"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.accountHolderName && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.accountHolderName}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Bank Name *
              </label>
              <input
                name="bankName"
                value={form.bankName}
                onChange={handleChange}
                placeholder="HDFC Corporate Bank"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.bankName && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.bankName}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Bank Account Number *
              </label>
              <input
                type="password"
                name="accountNumber"
                value={form.accountNumber}
                onChange={handleChange}
                autoComplete="off"
                placeholder="Enter 6-24 character account number"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              <p className="text-xs text-slate-400 mt-1">
                Only the last 4 digits are ever displayed or stored in readable form.
              </p>
              {fieldErrors.accountNumber && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.accountNumber}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {activeRule?.bankCodeLabel || 'IFSC / SWIFT Code'}
              </label>
              <input
                name="ifscOrSwift"
                value={form.ifscOrSwift}
                onChange={handleChange}
                placeholder="HDFC0001234"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>
        </section>

        {/* Supporting Documents */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <FileUp className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Supporting Documents</h2>
            </div>
            <span className="text-xs text-slate-500">PDF, PNG, JPG, WEBP • Max 5 MB each</span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {DOC_SLOTS.map((slot) => {
              const selectedFile = filesByCategory[slot.category];
              return (
                <div
                  key={slot.category}
                  className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">{slot.label}</span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          slot.required
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {slot.required ? 'Required' : 'Optional'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{slot.hint}</p>
                  </div>

                  {selectedFile ? (
                    <div className="flex items-center justify-between rounded-lg bg-white border border-slate-200 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 truncate">
                          {selectedFile.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {(selectedFile.size / 1024).toFixed(1)} KB
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(slot.category)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md"
                        title="Remove file"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="cursor-pointer inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors">
                      <FileUp className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Choose File</span>
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={(e) => {
                          handleFileSelect(slot.category, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {submitting && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-2">
            <div className="flex items-center justify-between text-sm font-medium text-indigo-900">
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                {statusStep || 'Processing...'}
              </span>
              {uploadProgress > 0 && <span>{uploadProgress}%</span>}
            </div>
            {uploadProgress > 0 && (
              <div className="h-2 w-full rounded-full bg-indigo-200 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-200"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 shadow-xs transition-colors"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Submit Application &amp; Run Verification</span>
          </button>
        </div>
      </form>
    </div>
  );
}
