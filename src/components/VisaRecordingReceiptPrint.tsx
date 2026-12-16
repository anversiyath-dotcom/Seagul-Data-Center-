import React, { useRef, useMemo } from 'react';
import { VisaFollowup, CompanyProfile, DEFAULT_COMPANY_PROFILE, VisaPaymentStatus } from '../types';
import {
  MapPin, Mail, Globe, ShieldCheck,
  User, Users, CreditCard, CheckCircle2, Clock,
  Camera
} from 'lucide-react';
import { SeagullLogo } from './SeagullLogo';
import { TicketQrCode } from './TicketQrCode';
import { normalizeToFullDate, readAndOptimizeDocumentFile } from '../utils/imageUrlHelpers';
import { getNationalityFlag } from '../data/nationalities';

interface UnifiedGroupApplicant {
  id: string;
  fullName: string;
  passportNo: string;
  passportExpiry: string;
  nationality: string;
  unifiedNumber?: string;
  icpFileNo?: string;
  dob?: string;
  entryDate?: string;
  expiryDate?: string;
  status: string;
  sellingPrice?: number;
  paymentStatus?: VisaPaymentStatus;
  photoAttachment?: string;
  isLead: boolean;
}

interface VisaRecordingReceiptPrintProps {
  visa: VisaFollowup;
  allVisas?: VisaFollowup[];
  selectedVisas?: VisaFollowup[];
  printAsGroup?: boolean;
  companyProfile?: CompanyProfile;
  onUpdateVisa?: (updatedVisa: VisaFollowup) => void;
}

export const VisaRecordingReceiptPrint: React.FC<VisaRecordingReceiptPrintProps> = ({
  visa,
  allVisas = [],
  selectedVisas,
  printAsGroup = true,
  companyProfile = DEFAULT_COMPANY_PROFILE,
  onUpdateVisa
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const negomboAddress = companyProfile.negomboAddress || '45/1/1 Meerigama Road, Pankada junction , Negombo';
  const negomboPhone = companyProfile.negomboPhone || '+94 70 170 4613';
  const dubaiAddress = companyProfile.dubaiAddress || 'Coastal building , Al tawar center Dubai';
  const dubaiPhone = companyProfile.dubaiPhone || '+971 52 263 6372';
  const companyEmail = companyProfile.email || 'Info@seagullglobal.com';

  const hasCustomSelection = Boolean(printAsGroup && Array.isArray(selectedVisas) && selectedVisas.length > 0);

  // Resolve all sibling records belonging to the same groupId OR custom multi-selected records
  const groupSiblings = useMemo(() => {
    if (!printAsGroup) return [];
    if (Array.isArray(selectedVisas) && selectedVisas.length > 0) {
      return selectedVisas;
    }
    if (!visa.groupId || !Array.isArray(allVisas) || allVisas.length === 0) {
      return [];
    }
    return allVisas
      .filter((item) => item.groupId === visa.groupId)
      .sort((a, b) => (a.groupMemberIndex || 999) - (b.groupMemberIndex || 999));
  }, [printAsGroup, selectedVisas, visa.groupId, allVisas]);

  // Build list of all applicants in this group / selection (without dropping selected records)
  const unifiedApplicants = useMemo<UnifiedGroupApplicant[]>(() => {
    const parseMoney = (val: unknown): number | undefined => {
      if (typeof val === 'number' && !isNaN(val)) return val;
      if (typeof val === 'string' && val.trim() !== '' && !isNaN(Number(val))) return Number(val);
      return undefined;
    };
    const normalizePass = (p?: string) => (p || '').trim().toUpperCase();
    const isPlaceholderPass = (p: string) =>
      !p || ['N/A', 'NA', 'NONE', 'PENDING', 'TBD', '-', '—'].includes(p);
    const seenIds = new Set<string>();
    const seenPassports = new Set<string>();
    const list: UnifiedGroupApplicant[] = [];

    const pushEntry = (entry: UnifiedGroupApplicant, allowSamePassport: boolean) => {
      if (seenIds.has(entry.id)) return;
      const norm = normalizePass(entry.passportNo);
      if (!allowSamePassport && !isPlaceholderPass(norm) && seenPassports.has(norm)) {
        return;
      }
      seenIds.add(entry.id);
      if (!isPlaceholderPass(norm)) seenPassports.add(norm);
      list.push(entry);
    };

    if (printAsGroup && groupSiblings.length > 0) {
      groupSiblings.forEach((sib, idx) => {
        const name = `${sib.lastName || ''} ${sib.firstName || ''}`.trim() || 'APPLICANT';
        pushEntry({
          id: sib.id || `sib-${idx}`,
          fullName: name,
          passportNo: sib.passportNo || '',
          passportExpiry: sib.passportExpiry || 'N/A',
          nationality: sib.nationality || 'SRI LANKAN',
          unifiedNumber: sib.unifiedNumber,
          icpFileNo: sib.icpFileNo,
          dob: sib.dob,
          entryDate: sib.entryDate,
          expiryDate: sib.expiryDate,
          status: sib.status,
          sellingPrice: parseMoney(sib.sellingPrice) ?? parseMoney(sib.sellingPerPax),
          paymentStatus: sib.paymentStatus,
          photoAttachment: sib.photoAttachment,
          isLead: (sib.groupMemberIndex === 1) || idx === 0,
        }, true);
      });
    } else {
      const leadName = `${visa.lastName || ''} ${visa.firstName || ''}`.trim() || 'Valued Customer';
      pushEntry({
        id: visa.id,
        fullName: leadName,
        passportNo: visa.passportNo || '',
        passportExpiry: visa.passportExpiry || 'N/A',
        nationality: visa.nationality || 'SRI LANKAN',
        unifiedNumber: visa.unifiedNumber,
        icpFileNo: visa.icpFileNo,
        dob: visa.dob,
        entryDate: visa.entryDate,
        expiryDate: visa.expiryDate,
        status: visa.status,
        sellingPrice: parseMoney(visa.sellingPrice) ?? parseMoney(visa.sellingPerPax),
        paymentStatus: visa.paymentStatus,
        photoAttachment: visa.photoAttachment,
        isLead: true,
      }, false);
    }

    if (printAsGroup && !hasCustomSelection && Array.isArray(visa.groupMembers) && visa.groupMembers.length > 0) {
      visa.groupMembers.forEach((member, idx) => {
        const memberName = `${member.lastName || ''} ${member.firstName || ''}`.trim() || `Applicant ${idx + 1}`;
        pushEntry({
          id: member.id || `gm-${idx}`,
          fullName: memberName,
          passportNo: member.passportNo || '',
          passportExpiry: member.passportExpiry || 'N/A',
          nationality: member.nationality || visa.nationality || 'SRI LANKAN',
          unifiedNumber: member.unifiedNumber,
          icpFileNo: member.icpFileNo,
          dob: member.dob,
          entryDate: visa.entryDate,
          expiryDate: visa.expiryDate,
          status: visa.status,
          sellingPrice: parseMoney(visa.sellingPerPax) ?? parseMoney(visa.sellingPrice),
          photoAttachment: member.photoAttachment,
          isLead: idx === 0 && list.length === 0,
        }, false);
      });
    }

    return list;
  }, [printAsGroup, groupSiblings, visa, hasCustomSelection]);

  const isGroupApplication = Boolean(
    printAsGroup && (hasCustomSelection || visa.isGroup || unifiedApplicants.length > 1) && unifiedApplicants.length > 1
  );

  const leadApplicant = unifiedApplicants.find((a) => a.isLead) || unifiedApplicants[0];
  const totalApplicantsCount = unifiedApplicants.length;

  const receiptNo = isGroupApplication
    ? `INV-GRP-${(visa.groupId || visa.id || '0000').slice(-5).toUpperCase()}-${totalApplicantsCount}PAX`
    : `INV-VR-${(visa.passportNo || '00000').slice(-5).toUpperCase()}-${(visa.id || '000').slice(-4).toUpperCase()}`;

  const printDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const submissionDateFormatted = normalizeToFullDate(visa.submissionDate) || visa.submissionDate || 'Recorded';
  const applicantFullName = leadApplicant?.fullName || `${visa.lastName || ''} ${visa.firstName || ''}`.trim() || 'Valued Customer';
  const curr = visa.currency || 'AED';

  // Consolidated Group Financial Calculations
  const financialTotals = useMemo(() => {
    const num = (val: unknown): number | undefined => {
      if (typeof val === 'number' && !isNaN(val)) return val;
      if (typeof val === 'string' && val.trim() !== '' && !isNaN(Number(val))) return Number(val);
      return undefined;
    };

    if (!isGroupApplication) {
      const total = num(visa.sellingPrice) ?? 0;
      const status: VisaPaymentStatus = visa.paymentStatus || 'Pending';
      const paid = status === 'Paid' ? total : 0;
      return {
        totalCharges: total,
        paidAmount: paid,
        balanceDue: status === 'Paid' ? 0 : total,
        paymentStatus: status,
        perPaxRate: total,
      };
    }

    if (groupSiblings.length > 1) {
      let total = 0;
      let paid = 0;
      let paidCount = 0;
      let partialCount = 0;
      const fallbackPax = num(visa.sellingPerPax) ?? num(visa.sellingPrice) ?? 0;

      groupSiblings.forEach((sib) => {
        const price = num(sib.sellingPrice) ?? num(sib.sellingPerPax) ?? fallbackPax;
        total += price;
        if (sib.paymentStatus === 'Paid') {
          paid += price;
          paidCount += 1;
        } else if (sib.paymentStatus === 'Partially Paid') {
          partialCount += 1;
        }
      });

      const derivedStatus: VisaPaymentStatus =
        paidCount === groupSiblings.length
          ? 'Paid'
          : paidCount > 0 || partialCount > 0
          ? 'Partially Paid'
          : 'Pending';

      return {
        totalCharges: total,
        paidAmount: paid,
        balanceDue: Math.max(0, total - paid),
        paymentStatus: derivedStatus,
        perPaxRate: totalApplicantsCount > 0 ? total / totalApplicantsCount : total,
      };
    }

    // Single record carrying groupMembers
    const perPax = num(visa.sellingPerPax) ?? num(visa.sellingPrice) ?? 0;
    const rawTotal = num(visa.sellingPrice);
    const total = visa.pricingMode === 'per_pax' || (num(visa.sellingPerPax) !== undefined && rawTotal === num(visa.sellingPerPax))
      ? perPax * totalApplicantsCount
      : (rawTotal ?? perPax * totalApplicantsCount);
    const status: VisaPaymentStatus = visa.paymentStatus || 'Pending';

    return {
      totalCharges: total,
      paidAmount: status === 'Paid' ? total : 0,
      balanceDue: status === 'Paid' ? 0 : total,
      paymentStatus: status,
      perPaxRate: totalApplicantsCount > 0 ? total / totalApplicantsCount : perPax,
    };
  }, [isGroupApplication, groupSiblings, visa, totalApplicantsCount]);

  // Consolidated status summary for group applications
  const groupStatusSummary = useMemo(() => {
    if (!isGroupApplication) return visa.status;
    const counts = new Map<string, number>();
    unifiedApplicants.forEach((a) => {
      const st = a.status || visa.status || 'In Process';
      counts.set(st, (counts.get(st) || 0) + 1);
    });
    if (counts.size === 1) {
      return Array.from(counts.keys())[0];
    }
    return Array.from(counts.entries())
      .map(([st, cnt]) => `${cnt} ${st}`)
      .join(' • ');
  }, [isGroupApplication, unifiedApplicants, visa.status]);

  const groupPhotos = useMemo(() => {
    if (!isGroupApplication) return [];
    return unifiedApplicants.filter((a) => Boolean(a.photoAttachment));
  }, [isGroupApplication, unifiedApplicants]);

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select a valid image file (JPEG, PNG, WebP).');
      return;
    }

    try {
      const { dataUrl } = await readAndOptimizeDocumentFile(file);
      if (onUpdateVisa) {
        onUpdateVisa({
          ...visa,
          photoAttachment: dataUrl,
          photoFileName: file.name
        });
      }
    } catch {
      // ignore read errors
    }
  };

  const handleRemovePhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm('Remove applicant photo from this receipt?')) {
      if (onUpdateVisa) {
        onUpdateVisa({
          ...visa,
          photoAttachment: undefined,
          photoFileName: undefined
        });
      }
    }
  };

  const qrValue = isGroupApplication
    ? `SEAGULL-GROUP-REC:${receiptNo}|GRP:${visa.groupName || visa.groupId}|PAX:${totalApplicantsCount}|LEAD:${leadApplicant?.passportNo || visa.passportNo}`
    : `SEAGULL-VISA-REC:${receiptNo}|PAX:${applicantFullName}|PASS:${visa.passportNo}|STATUS:${visa.status}`;

  return (
    <div
      id="printable-visa-receipt"
      className="bg-white text-slate-900 font-sans p-6 sm:p-8 max-w-4xl mx-auto border border-slate-200 shadow-xl print:shadow-none print:border-none print:p-0 print:m-0 flex flex-col justify-between print:block relative overflow-hidden print:overflow-visible print:min-h-0"
      style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
    >
      <div>
        {/* ================= 1. HEADER & BRAND LETTERHEAD ================= */}
        <div className="flex flex-col sm:flex-row items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
          {/* Top Left: Logo stacked */}
          <div className="shrink-0 flex items-start">
            <SeagullLogo size="md" variant="stacked" />
          </div>

          {/* Top Right: Corporate Offices & Contact */}
          <div className="space-y-1.5 text-[11px] text-slate-700 text-right self-end sm:self-auto max-w-lg">
            {/* Negombo Branch */}
            <div className="flex items-center justify-end gap-2">
              <div className="flex items-center gap-1 font-bold text-slate-900">
                <MapPin className="w-3 h-3 text-blue-600 shrink-0" />
                <span className="font-extrabold uppercase tracking-wide">NEGOMBO:</span>
              </div>
              <span className="text-slate-600">{negomboAddress}</span>
              <span className="font-bold text-slate-900 font-mono shrink-0 ml-1">
                {negomboPhone}
              </span>
            </div>

            {/* Dubai Branch */}
            <div className="flex items-center justify-end gap-2">
              <div className="flex items-center gap-1 font-bold text-slate-900">
                <MapPin className="w-3 h-3 text-blue-600 shrink-0" />
                <span className="font-extrabold uppercase tracking-wide">DUBAI:</span>
              </div>
              <span className="text-slate-600">{dubaiAddress}</span>
              <span className="font-bold text-slate-900 font-mono shrink-0 ml-1">
                {dubaiPhone}
              </span>
            </div>

            {/* Email & Web */}
            <div className="flex items-center justify-end gap-2 text-slate-500 font-medium pt-0.5">
              <Mail className="w-3 h-3 text-slate-400" />
              <span>{companyEmail}</span>
              <span>•</span>
              <span className="font-semibold text-blue-700">www.seagullglobal.com</span>
            </div>
          </div>
        </div>

        {/* ================= 2. RECEIPT TITLE & META BANNER ================= */}
        <div className="my-4 bg-slate-900 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 bg-blue-500 text-[10px] font-black uppercase tracking-wider rounded">
                Official Document
              </span>
              {isGroupApplication ? (
                <span className="px-2 py-0.5 bg-purple-600 text-white text-[10px] font-black uppercase tracking-wider rounded inline-flex items-center gap-1">
                  <Users className="w-3 h-3" />
                  <span>Group Application • {totalApplicantsCount} Applicants</span>
                </span>
              ) : (
                <span className="text-xs text-slate-300">Customer Reference Copy</span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-white mt-1 uppercase">
              {isGroupApplication
                ? 'Consolidated Group Invoice & Receipt'
                : 'Visa Invoice & Recording Receipt'}
            </h1>
            {isGroupApplication && visa.groupName && (
              <p className="text-xs font-bold text-purple-300 mt-0.5 uppercase tracking-wide">
                Group Reference: {visa.groupName}
              </p>
            )}
          </div>

          <div className="flex items-center gap-4 text-right">
            <div className="border-r border-slate-700 pr-4">
              <div className="text-[10px] uppercase font-bold text-slate-400">Invoice / Ref #</div>
              <div className="font-mono text-sm sm:text-base font-black text-blue-300 tracking-wider">
                {receiptNo}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400">Date of Issue</div>
              <div className="font-mono text-xs sm:text-sm font-bold text-slate-200">
                {printDate}
              </div>
            </div>
          </div>
        </div>

        {/* ================= 3. PRIMARY / LEAD APPLICANT & PROCESSING DETAILS ================= */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 print-avoid-break">

          {/* Card A: Lead Applicant / Group Contact & Photo */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-3">
                <div className="flex items-center space-x-2">
                  {isGroupApplication ? (
                    <Users className="w-4 h-4 text-purple-600" />
                  ) : (
                    <User className="w-4 h-4 text-blue-600" />
                  )}
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                    {isGroupApplication
                      ? 'Group Leader / Primary Contact'
                      : 'Passenger / Applicant Information'}
                  </h3>
                </div>
                {onUpdateVisa && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="no-print inline-flex items-center space-x-1 text-[10px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded border border-blue-200 transition-colors cursor-pointer"
                    title="Upload applicant passport-size photo"
                  >
                    <Camera className="w-3 h-3 text-blue-600" />
                    <span>{visa.photoAttachment ? 'Change Photo' : 'Upload Photo'}</span>
                  </button>
                )}
              </div>

              {/* Photo + Details row */}
              <div className="flex gap-3.5 items-start">
                {/* Applicant Photo Frame */}
                <div className="shrink-0 flex flex-col items-center">
                  <div
                    onClick={() => onUpdateVisa && fileInputRef.current?.click()}
                    className={`relative w-24 h-32 rounded-lg border-2 ${
                      leadApplicant?.photoAttachment || visa.photoAttachment
                        ? 'border-slate-300 bg-slate-100'
                        : 'border-dashed border-slate-300 bg-white hover:bg-slate-50'
                    } overflow-hidden shadow-2xs flex flex-col items-center justify-center cursor-pointer group transition-all`}
                    title={onUpdateVisa ? 'Click to upload / change applicant photo' : 'Applicant Photo'}
                  >
                    {(leadApplicant?.photoAttachment || visa.photoAttachment) ? (
                      <>
                        <img
                          src={leadApplicant?.photoAttachment || visa.photoAttachment}
                          alt={`${applicantFullName} Photo`}
                          className="w-full h-full object-cover"
                        />
                        {onUpdateVisa && (
                          <div className="no-print absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white text-[9px] font-bold transition-opacity p-1 text-center">
                            <Camera className="w-4 h-4 mb-0.5" />
                            <span>Change</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-center p-2 flex flex-col items-center justify-center text-slate-400">
                        <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center mb-1 text-slate-400 group-hover:text-blue-600 group-hover:bg-blue-50 transition-colors">
                          <Camera className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-700 leading-tight">
                          Photo
                        </span>
                        <span className="text-[7.5px] text-slate-400 mt-0.5">
                          35 × 45 mm
                        </span>
                        {onUpdateVisa && (
                          <span className="no-print text-[8px] text-blue-600 font-semibold mt-1 bg-blue-50 px-1 py-0.2 rounded border border-blue-200">
                            Upload
                          </span>
                        )}
                      </div>
                    )}

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoFileChange}
                      className="hidden no-print"
                    />
                  </div>

                  <span className="text-[8.5px] font-semibold text-slate-500 uppercase tracking-wider mt-1 text-center">
                    {isGroupApplication ? 'Lead Photo' : 'Applicant Photo'}
                  </span>

                  {visa.photoAttachment && onUpdateVisa && (
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="no-print mt-0.5 text-[8.5px] text-red-600 hover:text-red-800 font-bold underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {/* Information Fields */}
                <div className="flex-1 space-y-1.5 text-xs min-w-0">
                  {isGroupApplication && visa.groupName && (
                    <div className="flex justify-between items-center py-1 border-b border-slate-100">
                      <span className="text-slate-500 font-medium">Group Name:</span>
                      <span className="font-black text-purple-800 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 text-[11px] uppercase truncate max-w-[180px]">
                        {visa.groupName}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-col pb-1 border-b border-slate-100">
                    <span className="text-[10px] text-slate-500 font-medium">
                      {isGroupApplication ? 'Lead Applicant Name:' : 'Full Name:'}
                    </span>
                    <span className="font-extrabold text-slate-900 uppercase font-sans text-sm truncate" title={applicantFullName}>
                      {applicantFullName}
                    </span>
                  </div>

                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Passport No:</span>
                    <span className="font-mono font-black text-blue-800 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 text-xs">
                      {leadApplicant?.passportNo || visa.passportNo}
                    </span>
                  </div>

                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Passport Expiry:</span>
                    <span className="font-mono font-bold text-slate-800">
                      {leadApplicant?.passportExpiry || visa.passportExpiry || 'N/A'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Nationality:</span>
                    <span className="font-bold text-slate-800 truncate flex items-center space-x-1">
                      <span>{getNationalityFlag(leadApplicant?.nationality || visa.nationality)}</span>
                      <span>{leadApplicant?.nationality || visa.nationality || 'SRI LANKAN'}</span>
                    </span>
                  </div>

                  {visa.customer && (
                    <div className="flex justify-between items-center py-1">
                      <span className="text-slate-500 font-medium truncate">Sponsor / Agency:</span>
                      <span className="font-bold text-slate-800 truncate" title={visa.customer}>
                        {visa.customer}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card B: Application / Service & Official Tracking Details */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-3">
              <div className="flex items-center space-x-2">
                <Globe className="w-4 h-4 text-blue-600" />
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                  Application &amp; Invoice Details
                </h3>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200/80 text-slate-700">
                {visa.branch === 'Dubai' ? '🇦🇪 Dubai Branch' : '🇱🇰 Negombo Branch'}
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500 font-medium">Bill To / Account:</span>
                <span className="font-extrabold text-slate-900">
                  {visa.customer || 'Direct Customer'}
                  <span className="ml-1.5 text-[10px] font-bold text-slate-500 uppercase">
                    ({visa.customerType === 'Agency' ? 'Agency' : 'Direct'})
                  </span>
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500 font-medium">Destination / Country:</span>
                <span className="font-extrabold text-slate-900">
                  {visa.destinationCountry || 'United Arab Emirates (UAE)'}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500 font-medium">Service / Category:</span>
                <span className="font-extrabold text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded text-xs">
                  {visa.visaCategory}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500 font-medium">Submission Date:</span>
                <span className="font-mono font-bold text-slate-800">
                  {submissionDateFormatted}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500 font-medium">Entry / Validity Date:</span>
                <span className="font-mono font-bold text-slate-800">
                  {visa.entryDate && visa.entryDate !== 'N/A' ? normalizeToFullDate(visa.entryDate) : 'Pending'}
                  {visa.expiryDate && visa.expiryDate !== 'N/A' ? ` • Exp: ${normalizeToFullDate(visa.expiryDate)}` : ''}
                </span>
              </div>

              {isGroupApplication ? (
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500 font-medium">Total Group Size:</span>
                  <span className="font-black text-purple-800 bg-purple-100 px-2 py-0.5 rounded text-xs">
                    {totalApplicantsCount} Applicants (Consolidated)
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">UID (Unified Number):</span>
                    <span className="font-mono font-black text-purple-700">
                      {visa.unifiedNumber || 'Assigned by ICP / Under Process'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">ICP File / Application Ref:</span>
                    <span className="font-mono font-bold text-slate-800">
                      {visa.icpFileNo || 'Assigned upon ICP submission'}
                    </span>
                  </div>
                </>
              )}

              <div className="flex justify-between items-center py-1">
                <span className="text-slate-500 font-medium">
                  {isGroupApplication ? 'Group Status:' : 'Current Status:'}
                </span>
                <span className={`px-2.5 py-0.5 rounded-full font-extrabold text-xs inline-flex items-center gap-1 ${
                  groupStatusSummary === 'Approved'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : groupStatusSummary.includes('In Process')
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-blue-100 text-blue-800 border border-blue-300'
                }`}>
                  {groupStatusSummary === 'Approved' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                  <span>{groupStatusSummary}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ================= 4. GROUP APPLICANTS BREAKDOWN (IF GROUP) ================= */}
        {isGroupApplication && (
          <div className="mb-4 border border-slate-200 rounded-xl overflow-hidden print:overflow-visible">
            <div className="bg-emerald-900 text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-black uppercase tracking-wide flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Verified Group Billing: {totalApplicantsCount} of {totalApplicantsCount} Applicants Included in One Bill</span>
              </span>
              <span className="font-mono font-black text-emerald-200">
                Total: {curr} {financialTotals.totalCharges.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-purple-700" />
                <span>Group Application Manifest ({totalApplicantsCount} Total Applicants)</span>
              </h3>
              <span className="text-[11px] font-mono font-bold text-purple-700">
                Group Ref: {visa.groupName || receiptNo}
              </span>
            </div>

            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[10px] uppercase font-bold">
                    <th className="py-2 px-2.5">#</th>
                    <th className="py-2 px-2.5">Applicant Full Name &amp; DOB</th>
                    <th className="py-2 px-2.5 font-mono">Passport No &amp; Exp</th>
                    <th className="py-2 px-2.5">Nationality</th>
                    <th className="py-2 px-2.5 font-mono">UID / File Ref</th>
                    <th className="py-2 px-2.5 text-center">Status</th>
                    <th className="py-2 px-2.5 text-right font-mono">Selling Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {unifiedApplicants.map((member, idx) => {
                    const rowSell = typeof member.sellingPrice === 'number'
                      ? member.sellingPrice
                      : financialTotals.perPaxRate;
                    return (
                      <tr
                        key={`${member.id}-${idx}`}
                        className={idx === 0 ? 'bg-blue-50/40 font-medium' : 'hover:bg-slate-50/50'}
                      >
                        <td className={`py-2 px-2.5 font-bold ${idx === 0 ? 'text-blue-700' : 'text-slate-500'}`}>
                          {idx === 0 ? '1 (Lead)' : idx + 1}
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-bold uppercase">{member.fullName}</div>
                          {member.dob && (
                            <div className="text-[10px] text-slate-500 font-mono">
                              DOB: {normalizeToFullDate(member.dob)}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 font-mono">
                          <div className="font-bold text-blue-800">{member.passportNo}</div>
                          <div className="text-[10px] text-slate-500">Exp: {member.passportExpiry || 'N/A'}</div>
                        </td>
                        <td className="py-2 px-2.5">
                          <span className="inline-flex items-center space-x-1">
                            <span>{getNationalityFlag(member.nationality)}</span>
                            <span>{member.nationality || 'SRI LANKAN'}</span>
                          </span>
                        </td>
                        <td className="py-2 px-2.5 font-mono text-slate-600 text-[11px]">
                          {member.icpFileNo || member.unifiedNumber || '—'}
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            member.status === 'Approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : member.status === 'Rejected' || member.status === 'Cancelled'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {member.status || visa.status}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                          {curr} {rowSell.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-900 text-white font-black text-xs">
                    <td colSpan={6} className="py-2.5 px-3 text-right uppercase tracking-wider">
                      Total Amount for All {totalApplicantsCount} People ({totalApplicantsCount} Applicants):
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono text-sm text-emerald-300 whitespace-nowrap">
                      {curr} {financialTotals.totalCharges.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {groupPhotos.length > 1 && (
              <div className="bg-slate-50/70 border-t border-slate-200 px-4 py-2.5 flex flex-wrap items-center gap-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Applicant Photos:
                </span>
                {groupPhotos.map((member, idx) => (
                  <div key={`photo-${member.id}-${idx}`} className="flex items-center space-x-1.5 bg-white border border-slate-200 rounded-md px-1.5 py-1">
                    <img
                      src={member.photoAttachment}
                      alt={member.fullName}
                      className="w-6 h-8 object-cover rounded-xs border border-slate-300"
                    />
                    <span className="text-[9px] font-bold text-slate-700 uppercase max-w-[90px] truncate">
                      {member.fullName}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================= 5. FINANCIAL & PAYMENT STATEMENT ================= */}
        <div className="mb-4 border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40 print-avoid-break">
          <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center space-x-1.5">
              <CreditCard className="w-4 h-4 text-blue-600" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                {isGroupApplication
                  ? `Consolidated Group Invoice & Payment Summary (${totalApplicantsCount} Applicants)`
                  : 'Invoice & Payment Billing Summary'}
              </h3>
            </div>
            <span className="text-[10px] text-slate-500 font-medium">
              Official Customer Invoice &amp; Settlement Record
            </span>
          </div>

          <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            {/* Amount */}
            <div className="border-2 border-blue-200 rounded-lg p-3 bg-blue-50/40">
              <span className="text-[10px] uppercase font-extrabold text-blue-800 block">
                {isGroupApplication ? `Total Selling Price (${totalApplicantsCount} Pax)` : 'Total Selling Price (Invoiced)'}
              </span>
              <div className="text-xl font-black text-slate-900 font-mono mt-0.5">
                {curr} {financialTotals.totalCharges > 0 ? financialTotals.totalCharges.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'}
              </div>
              <span className="text-[10px] text-slate-600 font-medium">
                {isGroupApplication && financialTotals.perPaxRate > 0
                  ? `${curr} ${financialTotals.perPaxRate.toLocaleString('en-US', { minimumFractionDigits: 2 })} / applicant × ${totalApplicantsCount}`
                  : 'Inclusive of Government & Processing'}
              </span>
            </div>

            {/* Payment Status Pill */}
            <div className="border border-slate-200 rounded-lg p-3 bg-white">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Payment Status</span>
              <div className="mt-1 flex items-center gap-1.5">
                <span className={`px-3 py-1 rounded-md text-xs font-black uppercase tracking-wide inline-flex items-center gap-1 ${
                  financialTotals.paymentStatus === 'Paid'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : financialTotals.paymentStatus === 'Partially Paid'
                    ? 'bg-blue-100 text-blue-800 border border-blue-300'
                    : 'bg-amber-100 text-amber-800 border border-amber-300'
                }`}>
                  {financialTotals.paymentStatus === 'Paid' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                  {financialTotals.paymentStatus}
                </span>
              </div>
              <span className="text-[10px] text-slate-400 mt-1 block">
                {financialTotals.paidAmount > 0 && financialTotals.balanceDue > 0
                  ? `Paid: ${curr} ${financialTotals.paidAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                  : 'Verified by Accounts'}
              </span>
            </div>

            {/* Balance / Terms */}
            <div className="border border-slate-200 rounded-lg p-3 bg-white">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Balance Due</span>
              <div className="text-xl font-black font-mono mt-0.5 text-slate-800">
                {curr} {financialTotals.balanceDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
              <span className="text-[10px] text-slate-400">
                {financialTotals.balanceDue === 0 ? 'Paid in Full - No Balance' : 'Payable upon collection'}
              </span>
            </div>
          </div>
        </div>

        {/* Remarks / Special Notes if available */}
        {visa.remarks && (
          <div className="mb-4 bg-amber-50/70 border border-amber-200 rounded-xl p-3 text-xs print-avoid-break">
            <span className="font-bold text-amber-900 block mb-0.5">Special Processing Notes / Remarks:</span>
            <p className="text-slate-700">{visa.remarks}</p>
          </div>
        )}

        {/* ================= 6. TERMS & TRAVEL ADVISORY ================= */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-[10px] text-slate-600 space-y-1.5 mb-6 print-avoid-break">
          <div className="font-extrabold text-slate-800 uppercase tracking-wide flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 mb-1.5">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-black text-slate-900">Important Terms & Customer Conditions</span>
            </div>
            <span className="text-[9px] font-black uppercase text-red-700 bg-red-100 border border-red-300 px-2 py-0.5 rounded">
              Strict Non-Refundable Policy
            </span>
          </div>

          {/* Prominent Visa Rejection Non-Refundable Clause */}
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-950 text-[10.5px] leading-relaxed">
            <span className="font-black text-red-900 block mb-0.5">
              ⚠️ 1. Visa Rejection & Non-Refundable Clause:
            </span>
            <span>
              In the event of <strong>visa rejection, refusal, delay, or denial</strong> by immigration authorities (ICP / GDRFA or consular departments), all visa fees, documentation charges, and government processing costs are <strong>STRICTLY 100% NON-REFUNDABLE</strong> under any circumstances. No refunds or credit notes will be provided once the application has been lodged into the government system.
            </span>
          </div>

          <p>2. <strong>Passport Validity:</strong> Travelers must ensure their original passports have a minimum validity of six (6) months from the scheduled travel date.</p>
          <p>3. <strong>Issuance & Government Discretion:</strong> Visa issuance, verification, security clearance approvals, and authorized entry duration remain under the exclusive jurisdiction and discretion of the host country's immigration authorities.</p>
          <p>4. <strong>E-Visa Verification & Entry:</strong> Once issued, the official e-Visa copy must be printed in color and presented alongside valid return air tickets and confirmed hotel accommodation at check-in and airport immigration checkpoints.</p>
          <p>5. <strong>Overstay Rules & Penalties:</strong> Passengers must strictly adhere to the approved duration of stay. Overstaying will lead to immediate statutory daily immigration fines, absconding charges, and legal bans under host country laws.</p>
        </div>
      </div>

      {/* ================= 7. FOOTER, QR VERIFICATION & SIGNATURES ================= */}
      <div className="border-t-2 border-slate-900 pt-4 mt-auto print-avoid-break">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-end">

          {/* QR Code & Verification */}
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-white border border-slate-300 rounded-lg shadow-2xs">
              <TicketQrCode value={qrValue} size={64} />
            </div>
            <div className="text-[10px] text-slate-500 space-y-0.5">
              <div className="font-bold text-slate-800 uppercase">Verification QR</div>
              <div>Scan to verify validity & file reference</div>
              <div className="font-mono text-blue-700 font-bold">{receiptNo}</div>
            </div>
          </div>

          {/* Customer Signature Box */}
          <div className="text-center">
            <div className="h-10 border-b border-dashed border-slate-400 mb-1"></div>
            <span className="text-[10px] font-bold text-slate-700 uppercase">
              Customer Signature (Terms Accepted)
            </span>
          </div>

          {/* Authorized Agency Seal Box */}
          <div className="text-center">
            <div className="h-10 border-b border-dashed border-slate-400 mb-1 flex items-center justify-center">
              <span className="text-[9px] font-bold text-blue-900/40 uppercase tracking-widest border border-blue-900/30 px-2 py-0.5 rounded">
                SEAGULL GLOBAL OFFICIAL
              </span>
            </div>
            <span className="text-[10px] font-bold text-slate-700 uppercase">
              Authorized Signatory & Seal
            </span>
          </div>
        </div>

        <div className="mt-3 pt-2 border-t border-slate-200 text-center text-[9px] text-slate-400 flex items-center justify-between">
          <span>Seagull Global Travel & Tourism Workflow System</span>
          <span>Computer-Generated Customer Recording Receipt • Valid without manual alteration</span>
          <span className="font-mono">Ref: {isGroupApplication ? (visa.groupId || visa.id) : visa.id}</span>
        </div>
      </div>
    </div>
  );
};
