import Vendor from '../models/Vendor.js';
import VendorApplication from '../models/VendorApplication.js';
import { normalizeCompanyName, normalizeIdentifier } from '../utils/normalize.js';

/**
 * Checks whether an application duplicates an existing active/approved Vendor
 * or an existing non-rejected VendorApplication.
 * Relies on tax registration number, company registration number, and normalized company name
 * (never relying solely on company name alone across unrelated jurisdictions).
 */
export async function detectDuplicateVendor(application) {
  const normName = normalizeCompanyName(application.companyName);
  const taxId = normalizeIdentifier(application.taxRegistrationNumber);
  const regNo = normalizeIdentifier(application.companyRegistrationNumber);
  const country = String(application.country || '').trim().toUpperCase();
  const email = String(application.companyEmail || '').trim().toLowerCase();

  const matchReasons = [];
  let matchedVendor = null;
  let matchedApplication = null;
  let matchedReferenceCode = '';
  let matchedCompanyName = '';
  let nameOnlyWarning = '';

  // 1. Check existing Vendor directory first
  const vendorTaxMatch = await Vendor.findOne({
    country,
    taxRegistrationNumber: taxId,
  }).lean();

  const vendorRegMatch = await Vendor.findOne({
    companyRegistrationNumber: regNo,
  }).lean();

  const vendorNameMatch = await Vendor.findOne({
    normalizedCompanyName: normName,
  }).lean();

  if (vendorTaxMatch) {
    matchedVendor = vendorTaxMatch._id;
    matchedReferenceCode = vendorTaxMatch.vendorCode;
    matchedCompanyName = vendorTaxMatch.companyName;
    matchReasons.push(
      `Tax registration number (${taxId}) matches existing approved vendor ${vendorTaxMatch.vendorCode} (${vendorTaxMatch.companyName}).`
    );
  }

  if (vendorRegMatch) {
    matchedVendor = matchedVendor || vendorRegMatch._id;
    matchedReferenceCode = matchedReferenceCode || vendorRegMatch.vendorCode;
    matchedCompanyName = matchedCompanyName || vendorRegMatch.companyName;
    matchReasons.push(
      `Company registration number (${regNo}) matches existing approved vendor ${vendorRegMatch.vendorCode} (${vendorRegMatch.companyName}).`
    );
  }

  if (vendorNameMatch) {
    const sameJurisdictionOrEmail =
      vendorNameMatch.country === country || vendorNameMatch.businessEmail === email;
    if (sameJurisdictionOrEmail) {
      matchedVendor = matchedVendor || vendorNameMatch._id;
      matchedReferenceCode = matchedReferenceCode || vendorNameMatch.vendorCode;
      matchedCompanyName = matchedCompanyName || vendorNameMatch.companyName;
      matchReasons.push(
        `Normalized company name "${normName}" matches existing vendor ${vendorNameMatch.vendorCode} in ${vendorNameMatch.country}.`
      );
    } else if (!matchReasons.length) {
      nameOnlyWarning = `Company name resembles vendor ${vendorNameMatch.vendorCode} (${vendorNameMatch.companyName}) in ${vendorNameMatch.country}, though tax/registration identifiers differ.`;
    }
  }

  // 2. Check existing non-rejected VendorApplications (excluding current application)
  const excludeFilter = application._id ? { _id: { $ne: application._id } } : {};
  const activeStatuses = { $in: ['SUBMITTED', 'PROCESSING', 'PENDING', 'APPROVED'] };

  const appTaxMatch = await VendorApplication.findOne({
    ...excludeFilter,
    status: activeStatuses,
    country,
    taxRegistrationNumber: taxId,
  }).lean();

  const appRegMatch = await VendorApplication.findOne({
    ...excludeFilter,
    status: activeStatuses,
    companyRegistrationNumber: regNo,
  }).lean();

  const appNameMatch = await VendorApplication.findOne({
    ...excludeFilter,
    status: activeStatuses,
    normalizedCompanyName: normName,
  }).lean();

  if (appTaxMatch) {
    matchedApplication = appTaxMatch._id;
    matchedReferenceCode = matchedReferenceCode || appTaxMatch.applicationId;
    matchedCompanyName = matchedCompanyName || appTaxMatch.companyName;
    matchReasons.push(
      `Tax registration number (${taxId}) matches existing application ${appTaxMatch.applicationId} (${appTaxMatch.status}).`
    );
  }

  if (appRegMatch) {
    matchedApplication = matchedApplication || appRegMatch._id;
    matchedReferenceCode = matchedReferenceCode || appRegMatch.applicationId;
    matchedCompanyName = matchedCompanyName || appRegMatch.companyName;
    matchReasons.push(
      `Company registration number (${regNo}) matches existing application ${appRegMatch.applicationId} (${appRegMatch.status}).`
    );
  }

  if (appNameMatch) {
    const sameJurisdictionOrEmail =
      appNameMatch.country === country || appNameMatch.companyEmail === email;
    if (sameJurisdictionOrEmail) {
      matchedApplication = matchedApplication || appNameMatch._id;
      matchedReferenceCode = matchedReferenceCode || appNameMatch.applicationId;
      matchedCompanyName = matchedCompanyName || appNameMatch.companyName;
      matchReasons.push(
        `Normalized company name "${normName}" matches existing application ${appNameMatch.applicationId} (${appNameMatch.companyName}).`
      );
    } else if (!matchReasons.length && !nameOnlyWarning) {
      nameOnlyWarning = `Company name resembles application ${appNameMatch.applicationId} (${appNameMatch.companyName}) in ${appNameMatch.country}.`;
    }
  }

  return {
    isDuplicate: matchReasons.length > 0,
    matchedVendor,
    matchedApplication,
    matchedReferenceCode,
    matchedCompanyName,
    matchReasons: [...new Set(matchReasons)],
    nameOnlyWarning,
  };
}
