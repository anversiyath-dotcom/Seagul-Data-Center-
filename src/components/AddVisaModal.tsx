import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  VisaFollowup, VisaStatus, CustomerType, VisaPaymentStatus, VISA_CATEGORIES, 
  VisaGroupMember, BranchOffice, BRANCH_CONFIG, getCategoriesForBranch, 
  DUBAI_SERVICES_CATEGORIES, SRI_LANKA_VISA_CATEGORIES, TicketFollowup,
  UserAccount, SalesCommission, CommissionBasis, CustomerFollowup
} from '../types';
import { X, FileText, Upload, Sparkles, Loader2, CheckCircle2, AlertCircle, Trash2, Eye, Calendar, Building2, User, AlertTriangle, ExternalLink, DollarSign, Wallet, Check, Clock, TrendingUp, Tag, Percent, Link, ScanLine, Globe, Users, Plus, ClipboardList, Camera, MapPin, Plane, ArrowRight } from 'lucide-react';
import { calculateVisaExpiryDate, getVisaDurationDays, normalizeToFullDate } from '../utils/helpers';
import {
  normalizeGitHubUrl,
  isValidUrl,
  parsePassportMRZ,
  readAndOptimizeDocumentFile,
  readAndCompressBlob,
  compressAttachmentDataUrl,
  getDataUrlByteSize,
  formatFileSizeKB,
  TARGET_STORAGE_ATTACHMENT_BYTES,
  safeParseJsonResponse,
} from '../utils/imageUrlHelpers';
import { GroupVisaApplicantsSection } from './GroupVisaApplicantsSection';
import { BulkPasteVisaModal, GroupApplicantItem } from './BulkPasteVisaModal';
import { NationalitySelect } from './NationalitySelect';
import { lookupExistingPassengerRecords } from '../utils/passengerTrackerHelpers';
import { calculateCommissionAmount } from '../lib/firestoreService';

interface AddVisaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddVisa: (visa: VisaFollowup) => void;
  onAddBatchVisas?: (visas: VisaFollowup[]) => void;
  editingVisa?: VisaFollowup | null;
  onUpdateVisa?: (visa: VisaFollowup) => void;
  recordedAgencies?: string[];
  existingVisas?: VisaFollowup[];
  existingTickets?: TicketFollowup[];
  onOpenExistingVisa?: (visa: VisaFollowup) => void;
  onOpenExistingTicket?: (ticket: TicketFollowup) => void;
  defaultBranch?: BranchOffice;
  currentUser?: UserAccount | null;
  allUsers?: UserAccount[];
  onSaveCommission?: (commission: SalesCommission, options?: { preserveStatusIfExists?: boolean }) => void;
  prefillCustomer?: CustomerFollowup | null;
}

export const AddVisaModal: React.FC<AddVisaModalProps> = ({
  isOpen,
  onClose,
  onAddVisa,
  onAddBatchVisas,
  editingVisa,
  onUpdateVisa,
  recordedAgencies,
  existingVisas = [],
  existingTickets = [],
  onOpenExistingVisa,
  onOpenExistingTicket,
  defaultBranch = 'Negombo',
  currentUser,
  allUsers = [],
  onSaveCommission,
  prefillCustomer,
}) => {
  const [branch, setBranch] = useState<BranchOffice>(editingVisa?.branch || defaultBranch || 'Negombo');
  const [lastName, setLastName] = useState(editingVisa?.lastName || '');
  const [firstName, setFirstName] = useState(editingVisa?.firstName || '');
  const [passportNo, setPassportNo] = useState(editingVisa?.passportNo || '');
  const [passportExpiry, setPassportExpiry] = useState(editingVisa?.passportExpiry || '');
  const [nationality, setNationality] = useState(editingVisa?.nationality || 'SRI LANKAN');
  const [destinationCountry, setDestinationCountry] = useState(editingVisa?.destinationCountry || 'United Arab Emirates (UAE)');
  const [unifiedNumber, setUnifiedNumber] = useState(editingVisa?.unifiedNumber || '');
  const [dob, setDob] = useState(editingVisa?.dob || '');
  const [visaCategory, setVisaCategory] = useState(
    editingVisa?.visaCategory || (defaultBranch === 'Dubai' ? 'Golden Visa - Skilled Worker' : '30 Days Single Entry')
  );
  const [entryDate, setEntryDate] = useState(editingVisa?.entryDate || '');
  const [expiryDate, setExpiryDate] = useState(editingVisa?.expiryDate || '');
  const [status, setStatus] = useState<VisaStatus | ''>(editingVisa?.status || '');
  const [customer, setCustomer] = useState(editingVisa?.customer || 'Seagull Global');
  const [customerType, setCustomerType] = useState<CustomerType>(editingVisa?.customerType || 'Agency');
  const [remarks, setRemarks] = useState(editingVisa?.remarks || '');
  const [icpFileNo, setIcpFileNo] = useState(editingVisa?.icpFileNo || '');

  // Supplier & Financial States
  const [supplier, setSupplier] = useState(editingVisa?.supplier || 'Musafir B2B');
  const [purchasingPrice, setPurchasingPrice] = useState<string>(
    editingVisa?.purchasingPrice !== undefined ? String(editingVisa.purchasingPrice) : ''
  );
  const [sellingPrice, setSellingPrice] = useState<string>(
    editingVisa?.sellingPrice !== undefined ? String(editingVisa.sellingPrice) : ''
  );
  const [paymentStatus, setPaymentStatus] = useState<VisaPaymentStatus>(
    editingVisa?.paymentStatus || 'Pending'
  );
  const [currency, setCurrency] = useState<string>(editingVisa?.currency || 'AED');

  // Salesperson & Commission attribution state
  const [salesUserId, setSalesUserId] = useState<string>(editingVisa?.salesUserId || '');
  const [salesCommissionBasis, setSalesCommissionBasis] = useState<CommissionBasis>('profit_percent');
  const [salesCommissionPercent, setSalesCommissionPercent] = useState<string>('');
  const [salesCommissionInput, setSalesCommissionInput] = useState<string>(
    editingVisa?.salesCommissionAmount !== undefined ? String(editingVisa.salesCommissionAmount) : ''
  );

  const assignableUsers = useMemo(() => {
    const active = allUsers.filter((u) => u.status === 'Active');
    if (currentUser && !active.some((u) => u.uid === currentUser.uid)) {
      return [currentUser, ...active];
    }
    return active.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [allUsers, currentUser]);

  const [overrideDuplicate, setOverrideDuplicate] = useState(false);
  const [showDuplicateError, setShowDuplicateError] = useState(false);

  // Group Visa States
  const [isGroup, setIsGroup] = useState<boolean>(editingVisa?.isGroup || false);
  const [groupName, setGroupName] = useState<string>(editingVisa?.groupName || '');
  const [pricingMode, setPricingMode] = useState<'total' | 'per_pax'>(editingVisa?.pricingMode || 'per_pax');
  const [costPerPax, setCostPerPax] = useState<string>(
    editingVisa?.costPerPax !== undefined
      ? String(editingVisa.costPerPax)
      : editingVisa?.purchasingPrice !== undefined
      ? String(editingVisa.purchasingPrice)
      : '350'
  );
  const [sellingPerPax, setSellingPerPax] = useState<string>(
    editingVisa?.sellingPerPax !== undefined
      ? String(editingVisa.sellingPerPax)
      : editingVisa?.sellingPrice !== undefined
      ? String(editingVisa.sellingPrice)
      : '450'
  );

  const [groupApplicants, setGroupApplicants] = useState<GroupApplicantItem[]>([
    {
      id: `app-${Date.now()}-1`,
      lastName: editingVisa?.lastName || '',
      firstName: editingVisa?.firstName || '',
      passportNo: editingVisa?.passportNo || '',
      passportExpiry: editingVisa?.passportExpiry || '',
      nationality: editingVisa?.nationality || 'SRI LANKAN',
      dob: editingVisa?.dob || '',
      unifiedNumber: editingVisa?.unifiedNumber || '',
      icpFileNo: editingVisa?.icpFileNo || '',
    },
    {
      id: `app-${Date.now()}-2`,
      lastName: '',
      firstName: '',
      passportNo: '',
      passportExpiry: '',
      nationality: 'SRI LANKAN',
      dob: '',
      unifiedNumber: '',
      icpFileNo: '',
    },
  ]);

  const [showBulkPasteModal, setShowBulkPasteModal] = useState<boolean>(false);

  const handleAddApplicant = () => {
    setGroupApplicants((prev) => [
      ...prev,
      {
        id: `app-${Date.now()}-${prev.length + 1}-${Math.floor(Math.random() * 1000)}`,
        lastName: '',
        firstName: '',
        passportNo: '',
        passportExpiry: '',
        nationality: nationality || 'SRI LANKAN',
        dob: '',
        unifiedNumber: '',
        icpFileNo: '',
      },
    ]);
  };

  const handleRemoveApplicant = (id: string) => {
    if (groupApplicants.length <= 1) return;
    setGroupApplicants((prev) => prev.filter((app) => app.id !== id));
  };

  const handleUpdateApplicant = (id: string, field: keyof GroupApplicantItem, value: string) => {
    setGroupApplicants((prev) =>
      prev.map((app) => (app.id === id ? { ...app, [field]: value } : app))
    );
  };

  const handleUpdateApplicantFields = (id: string, updates: Partial<GroupApplicantItem>) => {
    setGroupApplicants((prev) =>
      prev.map((app) => (app.id === id ? { ...app, ...updates } : app))
    );
  };

  // Check for duplicate visa application entries
  const findDuplicateVisa = (): { visa: VisaFollowup; reason: string } | null => {
    if (!existingVisas || !Array.isArray(existingVisas) || existingVisas.length === 0) return null;

    if (!isGroup) {
      const cleanPass = (passportNo || '').trim().toUpperCase();
      const cleanIcp = (icpFileNo || '').trim().toUpperCase();
      const cleanUid = (unifiedNumber || '').trim().toUpperCase();
      const cleanFirst = (firstName || '').trim().toUpperCase();
      const cleanLast = (lastName || '').trim().toUpperCase();

      for (const v of existingVisas) {
        if (!v) continue;
        if (editingVisa && v.id === editingVisa.id) continue;

        // 1. Passport Match
        if (cleanPass.length >= 4 && (v.passportNo || '').trim().toUpperCase() === cleanPass) {
          return { visa: v, reason: `Passport Number "${cleanPass}" is already registered` };
        }

        // 2. ICP File No Match
        if (cleanIcp.length >= 5 && v.icpFileNo && (v.icpFileNo || '').trim().toUpperCase() === cleanIcp) {
          return { visa: v, reason: `ICP File Number "${cleanIcp}" is already registered` };
        }

        // 3. Unified Number Match
        if (cleanUid.length >= 5 && v.unifiedNumber && (v.unifiedNumber || '').trim().toUpperCase() === cleanUid) {
          return { visa: v, reason: `Unified Number (UID) "${cleanUid}" is already registered` };
        }

        // 4. Full Name Match
        if (cleanFirst.length >= 2 && cleanLast.length >= 2) {
          if (
            (v.firstName || '').trim().toUpperCase() === cleanFirst &&
            (v.lastName || '').trim().toUpperCase() === cleanLast
          ) {
            return { visa: v, reason: `Applicant Name "${cleanFirst} ${cleanLast}" is already registered` };
          }
        }
      }

      return null;
    }

    // Group Mode Duplicate Check
    for (const app of groupApplicants) {
      const cleanPass = (app.passportNo || '').trim().toUpperCase();
      if (cleanPass.length >= 4) {
        for (const v of existingVisas) {
          if (!v) continue;
          if (editingVisa && v.id === editingVisa.id) continue;
          if ((v.passportNo || '').trim().toUpperCase() === cleanPass) {
            return {
              visa: v,
              reason: `Applicant "${app.lastName} ${app.firstName}" with Passport "${cleanPass}" is already registered in the system`,
            };
          }
        }
      }
    }

    return null;
  };

  const duplicateMatch = findDuplicateVisa();

  // Comprehensive cross-record lookup by Full Name or Passport Number
  const existingPassengerLookup = useMemo(() => {
    return lookupExistingPassengerRecords({
      fullName: `${firstName} ${lastName}`.trim(),
      passportNo: passportNo,
      visas: existingVisas,
      tickets: existingTickets,
      excludeVisaId: editingVisa?.id
    });
  }, [firstName, lastName, passportNo, existingVisas, existingTickets, editingVisa]);

  const handleAutofillFromExistingRecord = () => {
    if (!existingPassengerLookup.bestDossierMatch) return;
    const match = existingPassengerLookup.bestDossierMatch;
    if (match.nationality) setNationality(match.nationality);
    if (match.passportExpiry) setPassportExpiry(match.passportExpiry);
    if (match.dob) setDob(match.dob);
    if (match.unifiedNumber) setUnifiedNumber(match.unifiedNumber);
    if (match.icpFileNo) setIcpFileNo(match.icpFileNo);
    if (match.customer) setCustomer(match.customer);
    if (match.photoAttachment && !photoAttachment) {
      setPhotoAttachment(match.photoAttachment);
      setPhotoFileName('Photo_from_Existing_Record.jpg');
    }
    if (match.passportAttachment && !passportAttachment) {
      setPassportAttachment(match.passportAttachment);
      setPassportFileName('Passport_from_Existing_Record.jpg');
    }
  };
  
  // Attachments state
  const [passportAttachment, setPassportAttachment] = useState<string | undefined>(editingVisa?.passportAttachment);
  const [passportFileName, setPassportFileName] = useState<string | undefined>(editingVisa?.passportFileName);
  const [visaAttachment, setVisaAttachment] = useState<string | undefined>(editingVisa?.visaAttachment);
  const [visaFileName, setVisaFileName] = useState<string | undefined>(editingVisa?.visaFileName);
  const [photoAttachment, setPhotoAttachment] = useState<string | undefined>(editingVisa?.photoAttachment);
  const [photoFileName, setPhotoFileName] = useState<string | undefined>(editingVisa?.photoFileName);

  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Document input tabs & URL states for GitHub and Web links
  const [passportSourceType, setPassportSourceType] = useState<'file' | 'link' | 'mrz'>('file');
  const [passportLinkUrl, setPassportLinkUrl] = useState('');
  const [passportMrzText, setPassportMrzText] = useState('');

  const [visaSourceType, setVisaSourceType] = useState<'file' | 'link'>('file');
  const [visaLinkUrl, setVisaLinkUrl] = useState('');

  // Group AI extraction states
  const [groupExtractTab, setGroupExtractTab] = useState<'files' | 'link'>('files');
  const [groupLinkUrl, setGroupLinkUrl] = useState('');
  const [groupBatchProgress, setGroupBatchProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);

  const passportInputRef = useRef<HTMLInputElement | null>(null);
  const visaInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const groupBatchInputRef = useRef<HTMLInputElement | null>(null);

  // Sync state whenever editingVisa changes or modal opens
  useEffect(() => {
    if (isOpen) {
      if (editingVisa) {
        setBranch(editingVisa.branch || (defaultBranch === 'Dubai' ? 'Dubai' : 'Negombo'));
        setLastName(editingVisa.lastName || '');
        setFirstName(editingVisa.firstName || '');
        setPassportNo(editingVisa.passportNo || '');
        setPassportExpiry(editingVisa.passportExpiry || '');
        setNationality(editingVisa.nationality || 'SRI LANKAN');
        setDestinationCountry(editingVisa.destinationCountry || 'United Arab Emirates (UAE)');
        setUnifiedNumber(editingVisa.unifiedNumber || '');
        setDob(editingVisa.dob || '');
        setVisaCategory(editingVisa.visaCategory || '30 Days Single Entry');
        setEntryDate(editingVisa.entryDate || '');
        setExpiryDate(editingVisa.expiryDate || '');
        setStatus(editingVisa.status || 'In Process');
        setCustomer(editingVisa.customer || 'Seagull Global');
        setCustomerType(editingVisa.customerType || 'Agency');
        setRemarks(editingVisa.remarks || '');
        setIcpFileNo(editingVisa.icpFileNo || '');
        setSupplier(editingVisa.supplier || 'Musafir B2B');
        setPurchasingPrice(editingVisa.purchasingPrice !== undefined ? String(editingVisa.purchasingPrice) : '');
        setSellingPrice(editingVisa.sellingPrice !== undefined ? String(editingVisa.sellingPrice) : '');
        setPaymentStatus(editingVisa.paymentStatus || 'Pending');
        setCurrency(editingVisa.currency || 'AED');
        setPassportAttachment(editingVisa.passportAttachment);
        setPassportFileName(editingVisa.passportFileName);
        setVisaAttachment(editingVisa.visaAttachment);
        setVisaFileName(editingVisa.visaFileName);
        setPhotoAttachment(editingVisa.photoAttachment);
        setPhotoFileName(editingVisa.photoFileName);
        setOverrideDuplicate(false);
        setShowDuplicateError(false);
        setScanStatus(null);
        setSalesUserId(editingVisa.salesUserId || '');
        const matchedUser = editingVisa.salesUserId
          ? assignableUsers.find((u) => u.uid === editingVisa.salesUserId)
          : undefined;
        setSalesCommissionBasis(
          matchedUser?.commissionBasis && matchedUser.commissionBasis !== 'none'
            ? matchedUser.commissionBasis
            : 'profit_percent'
        );
        setSalesCommissionPercent('');
        setSalesCommissionInput(
          editingVisa.salesCommissionAmount !== undefined ? String(editingVisa.salesCommissionAmount) : ''
        );

        // Group Fields
        setIsGroup(editingVisa.isGroup || false);
        setGroupName(editingVisa.groupName || '');
        setPricingMode(editingVisa.pricingMode || 'per_pax');
        setCostPerPax(
          editingVisa.costPerPax !== undefined
            ? String(editingVisa.costPerPax)
            : editingVisa.purchasingPrice !== undefined
            ? String(editingVisa.purchasingPrice)
            : '350'
        );
        setSellingPerPax(
          editingVisa.sellingPerPax !== undefined
            ? String(editingVisa.sellingPerPax)
            : editingVisa.sellingPrice !== undefined
            ? String(editingVisa.sellingPrice)
            : '450'
        );
        if (editingVisa.groupMembers && editingVisa.groupMembers.length > 0) {
          setGroupApplicants(
            editingVisa.groupMembers.map((m) => ({
              id: m.id || `app-${Date.now()}-${Math.random()}`,
              lastName: m.lastName,
              firstName: m.firstName,
              passportNo: m.passportNo,
              passportExpiry: m.passportExpiry,
              nationality: m.nationality || 'SRI LANKAN',
              dob: m.dob || '',
              unifiedNumber: m.unifiedNumber || '',
              icpFileNo: m.icpFileNo || '',
              passportAttachment: m.passportAttachment,
              passportFileName: m.passportFileName,
            }))
          );
        } else {
          setGroupApplicants([
            {
              id: `app-${Date.now()}-1`,
              lastName: editingVisa.lastName || '',
              firstName: editingVisa.firstName || '',
              passportNo: editingVisa.passportNo || '',
              passportExpiry: editingVisa.passportExpiry || '',
              nationality: editingVisa.nationality || 'SRI LANKAN',
              dob: editingVisa.dob || '',
              unifiedNumber: editingVisa.unifiedNumber || '',
              icpFileNo: editingVisa.icpFileNo || '',
            },
          ]);
        }
      } else {
        const initialBranch = prefillCustomer?.branch || defaultBranch || 'Negombo';
        const nameParts = (prefillCustomer?.fullName || '').trim().split(/\s+/).filter(Boolean);
        const leadFirst = nameParts.length > 0 ? nameParts[0].toUpperCase() : '';
        const leadLast = nameParts.length > 1 ? nameParts.slice(1).join(' ').toUpperCase() : '';
        setBranch(initialBranch);
        setLastName(leadLast);
        setFirstName(leadFirst);
        setPassportNo('');
        setPassportExpiry('');
        setNationality(prefillCustomer?.nationality?.toUpperCase() || 'SRI LANKAN');
        setDestinationCountry('United Arab Emirates (UAE)');
        setUnifiedNumber('');
        setDob('');
        setVisaCategory(initialBranch === 'Dubai' ? 'Golden Visa - Skilled Worker' : '30 Days Single Entry');
        setEntryDate('');
        setExpiryDate('');
        setStatus('In Process');
        setCustomer(
          prefillCustomer?.companyName?.trim() ||
            prefillCustomer?.fullName?.trim() ||
            'Seagull Global'
        );
        setCustomerType(prefillCustomer?.customerType || 'Agency');
        setRemarks(prefillCustomer?.serviceDetails || prefillCustomer?.notes || '');
        setIcpFileNo('');
        setSupplier(initialBranch === 'Dubai' ? 'Musafir B2B' : 'Rayna Tours');
        setPurchasingPrice('');
        setSellingPrice(
          prefillCustomer?.estimatedValue !== undefined && prefillCustomer.estimatedValue > 0
            ? String(prefillCustomer.estimatedValue)
            : ''
        );
        setPaymentStatus('Pending');
        setCurrency(prefillCustomer?.currency || (initialBranch === 'Dubai' ? 'AED' : 'LKR'));
        setPassportAttachment(undefined);
        setPassportFileName(undefined);
        setVisaAttachment(undefined);
        setVisaFileName(undefined);
        setPhotoAttachment(undefined);
        setPhotoFileName(undefined);
        setOverrideDuplicate(false);
        setShowDuplicateError(false);
        setScanStatus(null);
        setSalesUserId(prefillCustomer?.assignedUserId || '');
        const matchedLeadUser = prefillCustomer?.assignedUserId
          ? assignableUsers.find((u) => u.uid === prefillCustomer.assignedUserId)
          : undefined;
        setSalesCommissionBasis(
          matchedLeadUser?.commissionBasis && matchedLeadUser.commissionBasis !== 'none'
            ? matchedLeadUser.commissionBasis
            : 'profit_percent'
        );
        setSalesCommissionPercent(
          matchedLeadUser?.commissionRate && matchedLeadUser.commissionBasis !== 'fixed'
            ? String(matchedLeadUser.commissionRate)
            : ''
        );
        setSalesCommissionInput('');

        // Group Fields Reset
        setIsGroup(false);
        setGroupName('');
        setPricingMode('per_pax');
        setCostPerPax('350');
        setSellingPerPax('450');
        setGroupApplicants([
          {
            id: `app-${Date.now()}-1`,
            lastName: leadLast,
            firstName: leadFirst,
            passportNo: '',
            passportExpiry: '',
            nationality: prefillCustomer?.nationality?.toUpperCase() || 'SRI LANKAN',
            dob: '',
            unifiedNumber: '',
            icpFileNo: '',
          },
          {
            id: `app-${Date.now()}-2`,
            lastName: '',
            firstName: '',
            passportNo: '',
            passportExpiry: '',
            nationality: 'SRI LANKAN',
            dob: '',
            unifiedNumber: '',
            icpFileNo: '',
          },
        ]);
      }
    }
  }, [editingVisa, prefillCustomer, isOpen]);

  useEffect(() => {
    if (!salesUserId || salesCommissionBasis === 'fixed' || salesCommissionBasis === 'none') return;
    if (salesCommissionPercent === '') return;
    const pct = parseFloat(salesCommissionPercent);
    if (isNaN(pct)) return;
    const pax = isGroup ? Math.max(1, groupApplicants.length) : 1;
    const sellVal = isGroup
      ? pricingMode === 'per_pax'
        ? (parseFloat(sellingPerPax) || 0) * pax
        : parseFloat(sellingPrice) || 0
      : parseFloat(sellingPrice) || 0;
    const costVal = isGroup
      ? pricingMode === 'per_pax'
        ? (parseFloat(costPerPax) || 0) * pax
        : parseFloat(purchasingPrice) || 0
      : parseFloat(purchasingPrice) || 0;
    const calc = calculateCommissionAmount(
      salesCommissionBasis,
      pct,
      sellVal,
      sellVal - costVal
    );
    setSalesCommissionInput(String(calc));
  }, [
    salesUserId,
    salesCommissionBasis,
    salesCommissionPercent,
    isGroup,
    pricingMode,
    groupApplicants.length,
    sellingPerPax,
    costPerPax,
    sellingPrice,
    purchasingPrice,
  ]);

  const handleCategoryChange = (newCategory: string) => {
    setVisaCategory(newCategory);
    if (newCategory === 'Sri Lanka Tour') {
      setDestinationCountry('Sri Lanka');
    } else if (newCategory === 'Dubai Tour') {
      setDestinationCountry('United Arab Emirates (UAE)');
    }
    if (entryDate && entryDate !== 'N/A') {
      const calculatedExpiry = calculateVisaExpiryDate(entryDate, newCategory);
      if (calculatedExpiry) {
        setExpiryDate(calculatedExpiry);
      }
    }
  };

  const handleEntryDateChange = (newEntryDate: string) => {
    setEntryDate(newEntryDate);
    if (newEntryDate && newEntryDate !== 'N/A') {
      const calculatedExpiry = calculateVisaExpiryDate(newEntryDate, visaCategory);
      if (calculatedExpiry) {
        setExpiryDate(calculatedExpiry);
      }
    }
  };

  // Convert DD/MM/YYYY to YYYY-MM-DD for native date picker input helper
  const getNativeEntryDate = (): string => {
    if (!entryDate || entryDate === 'N/A') return '';
    const normalized = normalizeToFullDate(entryDate);
    const parts = normalized.split('/');
    if (parts.length === 3) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return '';
  };

  const handleNativeEntryDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value; // YYYY-MM-DD
    if (val) {
      const [y, m, d] = val.split('-');
      const formatted = `${d}/${m}/${y}`;
      handleEntryDateChange(formatted);
    }
  };

  const mapDestinationCountry = (rawDest?: string): string => {
    if (!rawDest) return '';
    const upper = rawDest.toUpperCase();
    if (upper.includes('UAE') || upper.includes('EMIRATES') || upper.includes('DUBAI') || upper.includes('ABU DHABI')) {
      return 'United Arab Emirates (UAE)';
    }
    if (upper.includes('SAUDI') || upper.includes('KSA')) return 'Saudi Arabia';
    if (upper.includes('SRI LANKA')) return 'Sri Lanka';
    if (upper.includes('QATAR')) return 'Qatar';
    if (upper.includes('OMAN')) return 'Oman';
    if (upper.includes('KUWAIT')) return 'Kuwait';
    if (upper.includes('BAHRAIN')) return 'Bahrain';
    if (upper.includes('MALAYSIA')) return 'Malaysia';
    if (upper.includes('SINGAPORE')) return 'Singapore';
    if (upper.includes('INDONESIA')) return 'Indonesia';
    if (upper.includes('THAILAND')) return 'Thailand';
    if (upper.includes('TURKEY') || upper.includes('TURKIYE')) return 'Turkey';
    if (upper.includes('UK') || upper.includes('UNITED KINGDOM') || upper.includes('BRITAIN')) return 'United Kingdom (UK)';
    if (upper.includes('USA') || upper.includes('UNITED STATES')) return 'United States (USA)';
    if (upper.includes('CANADA')) return 'Canada';
    if (upper.includes('AUSTRALIA')) return 'Australia';
    if (upper.includes('INDIA')) return 'India';
    if (upper.includes('SCHENGEN') || upper.includes('EUROPE')) return 'Schengen / Europe';
    return '';
  };

  const applyExtractedData = async (extracted: any) => {
    const {
      lastName: extractedLast,
      firstName: extractedFirst,
      passportNo: extractedPass,
      passportExpiry: extractedExp,
      nationality: extractedNat,
      destinationCountry: extractedDest,
      dateOfBirth: extractedDob,
      unifiedNumber: extractedUid,
      icpFileNo: extractedFileNo,
      entryDate: extractedEntry,
      expiryDate: extractedExpiry,
      visaCategory: extractedCat,
      status: extractedStatus,
    } = extracted;

    const newLast = extractedLast ? String(extractedLast).toUpperCase() : lastName;
    const newFirst = extractedFirst ? String(extractedFirst).toUpperCase() : firstName;
    const newPass = extractedPass ? String(extractedPass).toUpperCase() : passportNo;
    const newExp = normalizeToFullDate(extractedExp || passportExpiry);
    const newNat = extractedNat ? String(extractedNat).toUpperCase() : nationality;
    const mappedDest = mapDestinationCountry(extractedDest);
    const newDob = normalizeToFullDate(extractedDob || dob, true);
    const newUid = extractedUid || unifiedNumber;
    const newFileNo = extractedFileNo || icpFileNo;
    const newEntry = normalizeToFullDate(extractedEntry || entryDate);
    let newExpiry = normalizeToFullDate(extractedExpiry || expiryDate);
    const newCat = extractedCat || visaCategory;
    let newStatusVal = extractedStatus || status;

    if (extractedLast) setLastName(newLast);
    if (extractedFirst) setFirstName(newFirst);
    if (extractedPass) setPassportNo(newPass);
    if (newExp) setPassportExpiry(newExp);
    if (extractedNat) setNationality(newNat);
    if (mappedDest) setDestinationCountry(mappedDest);
    if (newDob) setDob(newDob);
    if (extractedUid) setUnifiedNumber(newUid);
    if (extractedFileNo) setIcpFileNo(newFileNo);
    if (newEntry) setEntryDate(newEntry);
    if (newExpiry) setExpiryDate(newExpiry);
    if (extractedCat) setVisaCategory(newCat);
    if (extractedStatus) setStatus(extractedStatus as VisaStatus);

    // If entry date is present and visa category is known, calculate expiry if not present
    if (newEntry && newCat && (!newExpiry || newExpiry === 'N/A')) {
      const autoCalculated = calculateVisaExpiryDate(newEntry, newCat);
      if (autoCalculated) {
        newExpiry = autoCalculated;
        setExpiryDate(autoCalculated);
      }
    }

    // Trigger automated ICP validity verification only when visa-specific fields exist
    if (newEntry || newExpiry || extractedUid || extractedFileNo) {
      try {
        const checkRes = await fetch('/api/check-visa-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            passportNo: newPass,
            passportExpiry: newExp,
            nationality: newNat,
            dob: newDob,
            unifiedNumber: newUid,
            visaCategory: newCat,
            entryDate: newEntry,
            expiryDate: newExpiry,
            currentStatus: newStatusVal,
            icpFileNo: newFileNo,
          }),
        });
        const checkJson = await safeParseJsonResponse(checkRes);
        if (checkRes.ok && checkJson.success && checkJson.data) {
          if (checkJson.data.calculatedExpiryDate && !newExpiry) {
            newExpiry = normalizeToFullDate(checkJson.data.calculatedExpiryDate);
            setExpiryDate(newExpiry);
          }
          if (checkJson.data.recommendedStatus && !extractedStatus) {
            newStatusVal = checkJson.data.recommendedStatus;
            setStatus(newStatusVal as VisaStatus);
          }
        }
      } catch (e) {
        console.warn('Auto validity check failed silently', e);
      }
    }

    const extractedFieldsCount = [
      extractedLast,
      extractedFirst,
      extractedPass,
      extractedExp,
      extractedDob,
      extractedUid,
      extractedFileNo,
      extractedExpiry,
    ].filter(Boolean).length;

    if (extractedFieldsCount === 0) {
      setScanStatus({
        type: 'error',
        message: 'Document attached, but no readable passport/visa fields were found. Please upload a clearer scan or fill in details manually.',
      });
      return;
    }

    setScanStatus({
      type: 'success',
      message: `✨ Extracted Details: ${newFirst || ''} ${newLast || ''} | Passport: ${newPass || 'N/A'}${newExp ? ` (Exp: ${newExp})` : ''}${newExpiry ? ` | Visa Exp: ${newExpiry}` : ''}`,
    });
  };

  const extractPassportOrVisaFromDataUrl = async (dataUrl: string, mimeType: string) => {
    setIsScanning(true);
    setScanStatus(null);
    try {
      const response = await fetch('/api/parse-passport', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image: dataUrl,
          mimeType,
        }),
      });

      const result = await safeParseJsonResponse(response);

      if (response.ok && result.success && result.data) {
        await applyExtractedData(result.data);
      } else if (result.isQuotaExceeded || response.status === 429) {
        setScanStatus({
          type: 'error',
          message:
            result.error ||
            '⚠️ Document attached! AI API rate limit reached — please wait a moment and click Re-scan, or fill details manually.',
        });
      } else {
        setScanStatus({
          type: 'error',
          message:
            result.error ||
            'Could not extract document details automatically. Document attached! Please verify fields manually.',
        });
      }
    } catch (err: any) {
      console.error('Scan error:', err);
      setScanStatus({
        type: 'error',
        message: `Document attached! AI extraction request failed (${err?.message || 'network error'}). Please try Re-scan or enter fields manually.`,
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleFileUpload = async (file: File, docType: 'passport' | 'visa') => {
    if (!file) return;

    if (docType === 'passport') {
      setPassportFileName(file.name);
    } else {
      setVisaFileName(file.name);
    }
    setScanStatus(null);
    setIsScanning(true);

    try {
      const { dataUrl, ocrDataUrl, ocrMimeType } = await readAndOptimizeDocumentFile(file);
      if (docType === 'passport') {
        setPassportAttachment(dataUrl);
      } else {
        setVisaAttachment(dataUrl);
      }
      await extractPassportOrVisaFromDataUrl(ocrDataUrl, ocrMimeType);
    } catch (err: any) {
      setIsScanning(false);
      setScanStatus({
        type: 'error',
        message: err?.message || 'Could not read the selected file.',
      });
    }
  };

  // Scan passport from GitHub link or public image URL
  const handleScanPassportFromUrl = async (customUrl?: string) => {
    const rawUrl = (customUrl || passportLinkUrl || '').trim();
    if (!rawUrl) {
      setScanStatus({
        type: 'error',
        message: 'Please paste a valid GitHub passport image link or direct URL.',
      });
      return;
    }

    const normalized = normalizeGitHubUrl(rawUrl);
    const fileName = rawUrl.split('/').pop()?.split('?')[0] || 'passport_github.jpg';

    setIsScanning(true);
    setScanStatus(null);

    try {
      const response = await fetch('/api/parse-passport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: normalized }),
      });

      const result = await safeParseJsonResponse(response);

      if (response.ok && result.success && result.data) {
        if (result.imageAttachment) {
          const compressed = await compressAttachmentDataUrl(result.imageAttachment, TARGET_STORAGE_ATTACHMENT_BYTES);
          setPassportAttachment(compressed.dataUrl);
          setPassportFileName(fileName);
        }
        await applyExtractedData(result.data);
      } else if (result.imageAttachment) {
        const compressed = await compressAttachmentDataUrl(result.imageAttachment, TARGET_STORAGE_ATTACHMENT_BYTES);
        setPassportAttachment(compressed.dataUrl);
        setPassportFileName(fileName);
        setScanStatus({
          type: 'error',
          message: result.error || 'Passport attached from GitHub! Please review details.',
        });
      } else {
        // Fallback: try fetching direct raw GitHub content on client if CORS allowed
        try {
          const directRes = await fetch(normalized);
          if (directRes.ok) {
            const blob = await directRes.blob();
            const compressedDataUrl = await readAndCompressBlob(blob);
            setPassportAttachment(compressedDataUrl);
            setPassportFileName(fileName);
            setScanStatus({
              type: 'error',
              message: result.error || 'Passport image retrieved and attached from GitHub! Please verify applicant details below.',
            });
            return;
          }
        } catch (cErr) {
          console.warn('Client fallback image download failed:', cErr);
        }

        setScanStatus({
          type: 'error',
          message: result.error || 'Could not scan passport from the provided GitHub link. Verify that the repository or image is publicly accessible.',
        });
      }
    } catch (err: any) {
      console.error('Scan GitHub URL error:', err);
      // Client-side fallback fetch
      try {
        const directRes = await fetch(normalized);
        if (directRes.ok) {
          const blob = await directRes.blob();
          const compressedDataUrl = await readAndCompressBlob(blob);
          setPassportAttachment(compressedDataUrl);
          setPassportFileName(fileName);
          setScanStatus({
            type: 'success',
            message: 'Passport image loaded from GitHub link and attached! Please confirm applicant details below.',
          });
          return;
        }
      } catch (cErr) {
        console.warn('Direct fetch fallback error:', cErr);
      }

      setScanStatus({
        type: 'error',
        message: 'Could not connect to passport scanner. Please verify the GitHub link or upload the image directly.',
      });
    } finally {
      setIsScanning(false);
    }
  };

  // Scan visa document from GitHub link or public image URL
  const handleScanVisaFromUrl = async () => {
    const rawUrl = (visaLinkUrl || '').trim();
    if (!rawUrl) {
      setScanStatus({
        type: 'error',
        message: 'Please paste a valid GitHub link or image URL for the visa document.',
      });
      return;
    }

    const normalized = normalizeGitHubUrl(rawUrl);
    const fileName = rawUrl.split('/').pop()?.split('?')[0] || 'visa_document_github.jpg';

    setIsScanning(true);
    setScanStatus(null);

    try {
      const response = await fetch('/api/parse-passport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: normalized }),
      });

      const result = await safeParseJsonResponse(response);

      if (response.ok && result.success && result.data) {
        if (result.imageAttachment) {
          const compressed = await compressAttachmentDataUrl(result.imageAttachment, TARGET_STORAGE_ATTACHMENT_BYTES);
          setVisaAttachment(compressed.dataUrl);
          setVisaFileName(fileName);
        }
        await applyExtractedData(result.data);
      } else {
        setScanStatus({
          type: 'error',
          message: result.error || 'Could not parse visa document from link.',
        });
      }
    } catch (err) {
      console.error('Scan Visa Link Error:', err);
      setScanStatus({
        type: 'error',
        message: 'Could not retrieve visa document from the provided link.',
      });
    } finally {
      setIsScanning(false);
    }
  };

  // Fast offline MRZ Scanner
  const handleParseMRZ = () => {
    if (!passportMrzText.trim()) {
      setScanStatus({
        type: 'error',
        message: 'Please enter or paste the 2 lines of passport MRZ text (starting with P<).',
      });
      return;
    }

    const parsed = parsePassportMRZ(passportMrzText);
    if (!parsed) {
      setScanStatus({
        type: 'error',
        message: 'Could not parse MRZ. Ensure you include both lines from the bottom of the passport (starting with P<).',
      });
      return;
    }

    if (parsed.lastName) setLastName(parsed.lastName);
    if (parsed.firstName) setFirstName(parsed.firstName);
    if (parsed.passportNo) setPassportNo(parsed.passportNo);
    if (parsed.nationality) setNationality(parsed.nationality);
    if (parsed.dateOfBirth) setDob(parsed.dateOfBirth);
    if (parsed.expiryDate) setPassportExpiry(parsed.expiryDate);

    setScanStatus({
      type: 'success',
      message: `Passport MRZ Parsed Successfully: ${parsed.firstName} ${parsed.lastName} (Passport No: ${parsed.passportNo}, DOB: ${parsed.dateOfBirth}, Exp: ${parsed.expiryDate})`,
    });
  };

  const handlePassportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileUpload(e.target.files[0], 'passport');
    }
  };

  const handleVisaFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileUpload(e.target.files[0], 'visa');
    }
  };

  const handleRemovePassportAttachment = () => {
    setPassportAttachment(undefined);
    setPassportFileName(undefined);
    setScanStatus(null);
    if (passportInputRef.current) {
      passportInputRef.current.value = '';
    }
  };

  const handleRemoveVisaAttachment = () => {
    setVisaAttachment(undefined);
    setVisaFileName(undefined);
    setScanStatus(null);
    if (visaInputRef.current) {
      visaInputRef.current.value = '';
    }
  };

  // Group-level shared field application from extracted visa/group docs
  const applyGroupSharedFields = (shared: {
    groupName?: string;
    destinationCountry?: string;
    visaCategory?: string;
    entryDate?: string;
    expiryDate?: string;
    status?: string;
  }) => {
    if (shared.groupName && !groupName.trim()) {
      setGroupName(String(shared.groupName).toUpperCase());
    }
    const mappedDest = mapDestinationCountry(shared.destinationCountry);
    if (mappedDest) {
      setDestinationCountry(mappedDest);
    }
    const validCategories = getCategoriesForBranch(branch);
    let resolvedCategory = visaCategory;
    if (shared.visaCategory) {
      const catUpper = String(shared.visaCategory).toUpperCase();
      const matchedCat = validCategories.find(
        (c) =>
          c.toUpperCase() === catUpper ||
          c.toUpperCase().includes(catUpper) ||
          catUpper.includes(c.toUpperCase().replace(/\s*\(P\)/i, ''))
      );
      if (matchedCat) {
        resolvedCategory = matchedCat;
        setVisaCategory(matchedCat);
      }
    }
    const normEntry = shared.entryDate ? normalizeToFullDate(shared.entryDate) : '';
    const normExpiry = shared.expiryDate ? normalizeToFullDate(shared.expiryDate) : '';
    if (normEntry && (!entryDate || entryDate === 'N/A')) {
      setEntryDate(normEntry);
      if (!normExpiry && (!expiryDate || expiryDate === 'N/A')) {
        const autoExp = calculateVisaExpiryDate(normEntry, resolvedCategory);
        if (autoExp) setExpiryDate(autoExp);
      }
    }
    if (normExpiry && (!expiryDate || expiryDate === 'N/A')) {
      setExpiryDate(normExpiry);
    }
    if (shared.status && (!status || status === 'In Process')) {
      const allowedStatuses: VisaStatus[] = [
        'In Process',
        'Posted',
        'Documents Required',
        'Approved',
        'Extended',
        'Used',
        'Rejected',
        'Cancelled',
        'Refund',
        'Closed',
        'OutPass',
        'Not Confirmed',
      ];
      const matchedStatus = allowedStatuses.find(
        (s) => s.toLowerCase() === String(shared.status).trim().toLowerCase()
      );
      if (matchedStatus) setStatus(matchedStatus);
    }
  };

  // Race-free merge of extracted applicants into groupApplicants (fills empty placeholder rows first)
  const mergeExtractedApplicantsIntoGroup = (
    extractedList: any[],
    sourceDataUrl?: string,
    sourceFileName?: string
  ): number => {
    if (!Array.isArray(extractedList) || extractedList.length === 0) return 0;

    const isSingleDoc = extractedList.length === 1;
    const defaultNat = nationality || 'SRI LANKAN';

    setGroupApplicants((prev) => {
      const updated = prev.map((item) => ({ ...item }));

      extractedList.forEach((raw) => {
        const cleanPass = raw?.passportNo
          ? String(raw.passportNo).toUpperCase().replace(/[^A-Z0-9]/g, '')
          : '';
        const cleanLast = raw?.lastName ? String(raw.lastName).toUpperCase().trim() : '';
        const cleanFirst = raw?.firstName ? String(raw.firstName).toUpperCase().trim() : '';
        const cleanExp = raw?.passportExpiry ? normalizeToFullDate(raw.passportExpiry) : '';
        const cleanNat = raw?.nationality ? String(raw.nationality).toUpperCase().trim() : '';
        const cleanDob = raw?.dateOfBirth ? normalizeToFullDate(raw.dateOfBirth, true) : '';
        const cleanUid = raw?.unifiedNumber ? String(raw.unifiedNumber).trim() : '';
        const cleanIcp = raw?.icpFileNo ? String(raw.icpFileNo).trim() : '';

        // 1. Check if this passportNo already exists in the group -> enrich empty fields
        if (cleanPass) {
          const existingIdx = updated.findIndex(
            (row) => row.passportNo.trim().toUpperCase() === cleanPass
          );
          if (existingIdx !== -1) {
            const target = updated[existingIdx];
            updated[existingIdx] = {
              ...target,
              lastName: target.lastName || cleanLast,
              firstName: target.firstName || cleanFirst,
              passportExpiry: target.passportExpiry || cleanExp,
              nationality: target.nationality || cleanNat || defaultNat,
              dob: target.dob || cleanDob,
              unifiedNumber: target.unifiedNumber || cleanUid,
              icpFileNo: target.icpFileNo || cleanIcp,
              passportAttachment:
                target.passportAttachment || (isSingleDoc ? sourceDataUrl : undefined),
              passportFileName:
                target.passportFileName || (isSingleDoc ? sourceFileName : undefined),
            };
            return;
          }
        }

        // 2. Otherwise fill first blank placeholder slot if available
        const blankIdx = updated.findIndex(
          (row) =>
            !row.lastName.trim() &&
            !row.firstName.trim() &&
            !row.passportNo.trim() &&
            !row.unifiedNumber?.trim() &&
            !row.icpFileNo?.trim()
        );

        const newItem: GroupApplicantItem = {
          id:
            blankIdx !== -1
              ? updated[blankIdx].id
              : `app-${Date.now()}-${updated.length + 1}-${Math.floor(Math.random() * 1000)}`,
          lastName: cleanLast,
          firstName: cleanFirst,
          passportNo: cleanPass,
          passportExpiry: cleanExp,
          nationality: cleanNat || defaultNat,
          dob: cleanDob,
          unifiedNumber: cleanUid,
          icpFileNo: cleanIcp,
          passportAttachment: isSingleDoc ? sourceDataUrl : undefined,
          passportFileName: isSingleDoc ? sourceFileName : undefined,
          branch,
        };

        if (blankIdx !== -1) {
          updated[blankIdx] = newItem;
        } else {
          updated.push(newItem);
        }
      });

      return updated;
    });

    // If a single multi-applicant sheet/PDF was uploaded, store it as group visaAttachment if none set
    if (!isSingleDoc && sourceDataUrl && !visaAttachment) {
      setVisaAttachment(sourceDataUrl);
      setVisaFileName(sourceFileName || 'Group_Visa_Document.pdf');
    }

    return extractedList.length;
  };

  // Batch upload & AI extract multiple passport/e-visa files (or multi-person PDFs) in Group Mode
  const handleGroupBatchFilesUpload = async (files: File[]) => {
    if (!files || files.length === 0) return;

    setIsScanning(true);
    setScanStatus(null);
    let totalExtracted = 0;
    let failedFiles: string[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setGroupBatchProgress({
          current: i + 1,
          total: files.length,
          fileName: file.name,
        });

        try {
          const { dataUrl, ocrDataUrl, ocrMimeType } = await readAndOptimizeDocumentFile(file);
          const response = await fetch('/api/parse-group-visas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: ocrDataUrl, mimeType: ocrMimeType }),
          });
          const result = await safeParseJsonResponse(response);

          if (response.ok && result.success && Array.isArray(result.applicants) && result.applicants.length > 0) {
            totalExtracted += mergeExtractedApplicantsIntoGroup(result.applicants, dataUrl, file.name);
            const firstApp = result.applicants[0] || {};
            applyGroupSharedFields({
              groupName: result.shared?.groupName,
              destinationCountry: result.shared?.destinationCountry || firstApp.destinationCountry,
              visaCategory: result.shared?.visaCategory || firstApp.visaCategory,
              entryDate: result.shared?.entryDate || firstApp.entryDate,
              expiryDate: result.shared?.expiryDate || firstApp.expiryDate,
              status: result.shared?.status || firstApp.status,
            });
          } else {
            failedFiles.push(file.name);
          }
        } catch (fileErr) {
          console.error(`Batch extraction failed for ${file.name}:`, fileErr);
          failedFiles.push(file.name);
        }
      }

      if (totalExtracted > 0 && failedFiles.length === 0) {
        setScanStatus({
          type: 'success',
          message: `✨ Extracted ${totalExtracted} applicant${totalExtracted === 1 ? '' : 's'} from ${files.length} file${files.length === 1 ? '' : 's'} into the group roster below.`,
        });
      } else if (totalExtracted > 0) {
        setScanStatus({
          type: 'error',
          message: `Extracted ${totalExtracted} applicant(s), but could not read: ${failedFiles.join(', ')}. Please verify or scan individually.`,
        });
      } else {
        setScanStatus({
          type: 'error',
          message: `Could not extract applicant details from ${failedFiles.join(', ')}. Please check document clarity or enter manually.`,
        });
      }
    } finally {
      setGroupBatchProgress(null);
      setIsScanning(false);
    }
  };

  // Scan group passport/visa document or manifest from GitHub / image URL
  const handleGroupScanFromUrl = async () => {
    const rawUrl = (groupLinkUrl || '').trim();
    if (!rawUrl) {
      setScanStatus({
        type: 'error',
        message: 'Please paste a valid GitHub link or direct document/image URL.',
      });
      return;
    }

    const normalized = normalizeGitHubUrl(rawUrl);
    const fileName = rawUrl.split('/').pop()?.split('?')[0] || 'group_document.jpg';

    setIsScanning(true);
    setScanStatus(null);
    setGroupBatchProgress({ current: 1, total: 1, fileName });

    try {
      const response = await fetch('/api/parse-group-visas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: normalized }),
      });
      const result = await safeParseJsonResponse(response);

      if (response.ok && result.success && Array.isArray(result.applicants) && result.applicants.length > 0) {
        const compressedAttachment = result.imageAttachment
          ? (await compressAttachmentDataUrl(result.imageAttachment, TARGET_STORAGE_ATTACHMENT_BYTES)).dataUrl
          : undefined;
        const count = mergeExtractedApplicantsIntoGroup(
          result.applicants,
          compressedAttachment,
          fileName
        );
        const firstApp = result.applicants[0] || {};
        applyGroupSharedFields({
          groupName: result.shared?.groupName,
          destinationCountry: result.shared?.destinationCountry || firstApp.destinationCountry,
          visaCategory: result.shared?.visaCategory || firstApp.visaCategory,
          entryDate: result.shared?.entryDate || firstApp.entryDate,
          expiryDate: result.shared?.expiryDate || firstApp.expiryDate,
          status: result.shared?.status || firstApp.status,
        });
        setGroupLinkUrl('');
        setScanStatus({
          type: 'success',
          message: `✨ Extracted ${count} applicant${count === 1 ? '' : 's'} from link into the group roster.`,
        });
      } else {
        setScanStatus({
          type: 'error',
          message: result.error || 'Could not extract applicant details from the provided link.',
        });
      }
    } catch (err: any) {
      setScanStatus({
        type: 'error',
        message: err?.message || 'Failed to retrieve or extract document from link.',
      });
    } finally {
      setGroupBatchProgress(null);
      setIsScanning(false);
    }
  };

  const handlePhotoUploadFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setScanStatus({
        type: 'error',
        message: 'Please upload an image file (JPEG, PNG, WebP).',
      });
      return;
    }
    try {
      const { dataUrl } = await readAndOptimizeDocumentFile(file);
      setPhotoAttachment(dataUrl);
      setPhotoFileName(file.name);
    } catch (err: any) {
      setScanStatus({
        type: 'error',
        message: err?.message || 'Failed to compress selected photo.',
      });
    }
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    handlePhotoUploadFile(file);
  };

  const handleRemovePhotoAttachment = () => {
    setPhotoAttachment(undefined);
    setPhotoFileName(undefined);
    if (photoInputRef.current) {
      photoInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (duplicateMatch && !overrideDuplicate) {
      setShowDuplicateError(true);
      return;
    }

    const todayStr = new Date().toLocaleDateString('en-GB');

    const selectedSalesUser =
      assignableUsers.find((u) => u.uid === salesUserId) ||
      (salesUserId === currentUser?.uid ? currentUser : undefined);
    const parsedSalesCommission =
      salesCommissionInput !== '' && !isNaN(parseFloat(salesCommissionInput))
        ? Math.max(0, Math.round(parseFloat(salesCommissionInput) * 100) / 100)
        : undefined;
    const parsedPercentRate =
      salesCommissionPercent !== '' && !isNaN(parseFloat(salesCommissionPercent))
        ? Math.max(0, parseFloat(salesCommissionPercent))
        : undefined;
    const effectiveCommissionBasis: CommissionBasis =
      salesCommissionBasis === 'none' ? 'profit_percent' : salesCommissionBasis;
    const effectiveCommissionRate =
      effectiveCommissionBasis === 'fixed'
        ? parsedSalesCommission
        : parsedPercentRate ?? selectedSalesUser?.commissionRate;

    if (isGroup) {
      // Validate that at least one applicant has names and passport
      const validApplicants = groupApplicants.filter(
        (app) => (app.lastName.trim() || app.firstName.trim()) && app.passportNo.trim()
      );

      if (validApplicants.length === 0) {
        alert('Please provide at least one applicant with a Name and Passport Number for the group application.');
        return;
      }

      const effectivePax = validApplicants.length;
      let costPax: number | undefined;
      let sellPax: number | undefined;

      if (pricingMode === 'per_pax') {
        const c = costPerPax ? parseFloat(costPerPax) : undefined;
        const s = sellingPerPax ? parseFloat(sellingPerPax) : undefined;
        costPax = !isNaN(c as number) ? c : undefined;
        sellPax = !isNaN(s as number) ? s : undefined;
      } else {
        const tc = purchasingPrice ? parseFloat(purchasingPrice) : undefined;
        const ts = sellingPrice ? parseFloat(sellingPrice) : undefined;
        costPax = !isNaN(tc as number) ? Math.round((tc as number) / effectivePax) : undefined;
        sellPax = !isNaN(ts as number) ? Math.round((ts as number) / effectivePax) : undefined;
      }

      const sharedGroupId = editingVisa?.groupId || `grp-visa-${Date.now()}`;
      const sharedGroupName =
        groupName.trim() ||
        `${validApplicants[0].lastName} Group (${destinationCountry.split(' ')[0]} ${visaCategory})`;
      const effectiveCurrency = currency || (branch === 'Dubai' ? 'AED' : 'LKR');
      const totalGroupSell = (sellPax || 0) * effectivePax;
      const totalGroupCost = (costPax || 0) * effectivePax;
      const totalGroupProfit = totalGroupSell - totalGroupCost;

      const membersList: VisaGroupMember[] = validApplicants.map((a) => ({
        id: a.id,
        lastName: a.lastName.trim().toUpperCase(),
        firstName: a.firstName.trim().toUpperCase(),
        passportNo: a.passportNo.trim().toUpperCase(),
        passportExpiry: a.passportExpiry || 'N/A',
        nationality: (a.nationality || nationality || 'SRI LANKAN').toUpperCase(),
        dob: a.dob || undefined,
        unifiedNumber: a.unifiedNumber || undefined,
        icpFileNo: a.icpFileNo || undefined,
        passportAttachment: a.passportAttachment,
        passportFileName: a.passportFileName,
      }));

      if (editingVisa && onUpdateVisa) {
        onUpdateVisa({
          ...editingVisa,
          lastName: validApplicants[0].lastName.trim().toUpperCase(),
          firstName: validApplicants[0].firstName.trim().toUpperCase(),
          passportNo: validApplicants[0].passportNo.trim().toUpperCase(),
          passportExpiry: validApplicants[0].passportExpiry || 'N/A',
          nationality: (validApplicants[0].nationality || nationality || 'SRI LANKAN').toUpperCase(),
          destinationCountry: destinationCountry.trim() || 'United Arab Emirates (UAE)',
          unifiedNumber: validApplicants[0].unifiedNumber || unifiedNumber || undefined,
          dob: validApplicants[0].dob || dob || undefined,
          visaCategory,
          entryDate,
          expiryDate,
          status: (status as VisaStatus) || 'Not Confirmed',
          customer,
          customerType,
          remarks,
          supplier: supplier.trim() || undefined,
          purchasingPrice: costPax,
          sellingPrice: sellPax,
          paymentStatus: paymentStatus || 'Pending',
          currency: effectiveCurrency,
          passportAttachment,
          passportFileName,
          visaAttachment,
          visaFileName,
          photoAttachment,
          photoFileName,
          icpFileNo: validApplicants[0].icpFileNo || icpFileNo || undefined,

          isGroup: true,
          groupName: sharedGroupName.toUpperCase(),
          groupId: sharedGroupId,
          groupSize: validApplicants.length,
          groupMemberIndex: editingVisa.groupMemberIndex || 1,
          groupMembers: membersList,
          pricingMode,
          costPerPax: costPax,
          sellingPerPax: sellPax,
          salesUserId: selectedSalesUser?.uid || undefined,
          salesUserName: selectedSalesUser?.displayName || undefined,
          salesCommissionAmount: selectedSalesUser ? parsedSalesCommission : undefined,
        });
      } else {
        const newVisas: VisaFollowup[] = validApplicants.map((app, idx) => ({
          id: branch === 'Dubai' ? `v-dubai-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}` : `v-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
          submissionDate: todayStr,
          lastName: app.lastName.trim().toUpperCase(),
          firstName: app.firstName.trim().toUpperCase(),
          passportNo: app.passportNo.trim().toUpperCase(),
          passportExpiry: app.passportExpiry || 'N/A',
          nationality: (app.nationality || nationality || 'SRI LANKAN').toUpperCase(),
          destinationCountry: destinationCountry.trim() || 'United Arab Emirates (UAE)',
          unifiedNumber: app.unifiedNumber || (idx === 0 ? unifiedNumber : undefined),
          dob: app.dob || (idx === 0 ? dob : undefined),
          visaCategory: visaCategory,
          entryDate: entryDate || 'N/A',
          expiryDate: expiryDate || 'N/A',
          status: (status as VisaStatus) || 'Not Confirmed',
          customer: customer.trim() || 'Seagull Global',
          customerType: customerType,
          remarks: remarks,
          supplier: supplier.trim() || undefined,
          purchasingPrice: costPax,
          sellingPrice: sellPax,
          paymentStatus: paymentStatus || 'Pending',
          currency: effectiveCurrency,
          passportAttachment: app.passportAttachment || (idx === 0 ? passportAttachment : undefined),
          passportFileName: app.passportFileName || (idx === 0 ? passportFileName : undefined),
          visaAttachment: idx === 0 ? visaAttachment : undefined,
          visaFileName: idx === 0 ? visaFileName : undefined,
          icpFileNo: app.icpFileNo || (idx === 0 ? icpFileNo : undefined),
          createdAt: new Date().toISOString(),

          isGroup: true,
          groupName: sharedGroupName.toUpperCase(),
          groupId: sharedGroupId,
          groupSize: validApplicants.length,
          groupMemberIndex: idx + 1,
          groupMembers: membersList,
          pricingMode,
          costPerPax: costPax,
          sellingPerPax: sellPax,
          branch: branch,
          ...(idx === 0 && selectedSalesUser
            ? {
                salesUserId: selectedSalesUser.uid,
                salesUserName: selectedSalesUser.displayName,
                salesCommissionAmount: parsedSalesCommission,
              }
            : {}),
        }));

        if (onAddBatchVisas) {
          onAddBatchVisas(newVisas);
        } else {
          newVisas.forEach((v) => onAddVisa(v));
        }
      }

      if (onSaveCommission && currentUser && selectedSalesUser && parsedSalesCommission !== undefined && parsedSalesCommission > 0) {
        const nowIso = new Date().toISOString();
        onSaveCommission({
          id: `comm-visa-${sharedGroupId}`.slice(0, 128),
          userId: selectedSalesUser.uid,
          userEmail: selectedSalesUser.email,
          userName: selectedSalesUser.displayName,
          branch,
          sourceType: 'visa',
          sourceId: editingVisa?.id || undefined,
          reference: sharedGroupId,
          customer: customer.trim() || 'Seagull Global',
          description: `Group Visa (${effectivePax} pax) · ${sharedGroupName} · ${visaCategory}`,
          saleAmount: totalGroupSell,
          profitAmount: totalGroupProfit,
          commissionBasis: effectiveCommissionBasis,
          commissionRate: effectiveCommissionRate,
          commissionAmount: parsedSalesCommission,
          currency: effectiveCurrency,
          status: currentUser.role === 'Admin' ? 'Approved' : 'Pending',
          date: nowIso.split('T')[0],
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: currentUser.uid,
        }, { preserveStatusIfExists: true });
      }

      onClose();
      return;
    }

    // Single Visa Mode
    const numPurchasing = purchasingPrice ? parseFloat(purchasingPrice) : undefined;
    const numSelling = sellingPrice ? parseFloat(sellingPrice) : undefined;
    const effectiveCurrency = currency || (branch === 'Dubai' ? 'AED' : 'LKR');
    const singleProfit = (numSelling || 0) - (numPurchasing || 0);

    if (editingVisa && onUpdateVisa) {
      const updatedVisa: VisaFollowup = {
        ...editingVisa,
        lastName: lastName.toUpperCase(),
        firstName: firstName.toUpperCase(),
        passportNo: passportNo.toUpperCase(),
        passportExpiry,
        nationality: nationality.toUpperCase() || undefined,
        destinationCountry: destinationCountry.trim() || 'United Arab Emirates (UAE)',
        unifiedNumber: unifiedNumber || undefined,
        dob: dob || undefined,
        visaCategory,
        entryDate,
        expiryDate,
        status: (status as VisaStatus) || 'Not Confirmed',
        customer,
        customerType,
        remarks,
        supplier: supplier.trim() || undefined,
        purchasingPrice: !isNaN(numPurchasing as number) ? numPurchasing : undefined,
        sellingPrice: !isNaN(numSelling as number) ? numSelling : undefined,
        paymentStatus: paymentStatus || 'Pending',
        currency: effectiveCurrency,
        passportAttachment,
        passportFileName,
        visaAttachment,
        visaFileName,
        photoAttachment,
        photoFileName,
        icpFileNo: icpFileNo || undefined,
        isGroup: false,
        branch: branch,
        salesUserId: selectedSalesUser?.uid || undefined,
        salesUserName: selectedSalesUser?.displayName || undefined,
        salesCommissionAmount: selectedSalesUser ? parsedSalesCommission : undefined,
      };
      onUpdateVisa(updatedVisa);

      if (onSaveCommission && currentUser && selectedSalesUser && parsedSalesCommission !== undefined && parsedSalesCommission > 0) {
        const nowIso = new Date().toISOString();
        const fullName = `${updatedVisa.firstName} ${updatedVisa.lastName}`.trim() || 'Applicant';
        onSaveCommission({
          id: `comm-visa-${updatedVisa.id}`.slice(0, 128),
          userId: selectedSalesUser.uid,
          userEmail: selectedSalesUser.email,
          userName: selectedSalesUser.displayName,
          branch,
          sourceType: 'visa',
          sourceId: updatedVisa.id,
          reference: updatedVisa.passportNo || updatedVisa.icpFileNo || updatedVisa.id,
          customer: updatedVisa.customer,
          description: `Visa · ${fullName} · ${updatedVisa.visaCategory}`,
          saleAmount: numSelling || 0,
          profitAmount: singleProfit,
          commissionBasis: effectiveCommissionBasis,
          commissionRate: effectiveCommissionRate,
          commissionAmount: parsedSalesCommission,
          currency: effectiveCurrency,
          status: currentUser.role === 'Admin' ? 'Approved' : 'Pending',
          date: nowIso.split('T')[0],
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: currentUser.uid,
        }, { preserveStatusIfExists: true });
      }
    } else {
      const newVisaId = branch === 'Dubai' ? `v-dubai-${Date.now()}` : `v-${Date.now()}`;
      const newVisa: VisaFollowup = {
        id: newVisaId,
        submissionDate: todayStr,
        lastName: lastName.toUpperCase() || 'SURNAME',
        firstName: firstName.toUpperCase() || 'FIRSTNAME',
        passportNo: passportNo.toUpperCase() || `P0${Math.floor(100000 + Math.random() * 900000)}`,
        passportExpiry: passportExpiry || 'N/A',
        nationality: nationality.toUpperCase() || 'SRI LANKAN',
        destinationCountry: destinationCountry.trim() || 'United Arab Emirates (UAE)',
        unifiedNumber: unifiedNumber || undefined,
        dob: dob || undefined,
        visaCategory: visaCategory,
        entryDate: entryDate || 'N/A',
        expiryDate: expiryDate || 'N/A',
        status: (status as VisaStatus) || 'Not Confirmed',
        customer: customer.trim() || 'Seagull Global',
        customerType: customerType,
        remarks: remarks,
        supplier: supplier.trim() || undefined,
        purchasingPrice: !isNaN(numPurchasing as number) ? numPurchasing : undefined,
        sellingPrice: !isNaN(numSelling as number) ? numSelling : undefined,
        paymentStatus: paymentStatus || 'Pending',
        currency: effectiveCurrency,
        passportAttachment,
        passportFileName,
        visaAttachment,
        visaFileName,
        photoAttachment,
        photoFileName,
        icpFileNo: icpFileNo || undefined,
        createdAt: new Date().toISOString(),
        isGroup: false,
        branch: branch,
        salesUserId: selectedSalesUser?.uid || undefined,
        salesUserName: selectedSalesUser?.displayName || undefined,
        salesCommissionAmount: selectedSalesUser ? parsedSalesCommission : undefined,
      };
      onAddVisa(newVisa);

      if (onSaveCommission && currentUser && selectedSalesUser && parsedSalesCommission !== undefined && parsedSalesCommission > 0) {
        const nowIso = new Date().toISOString();
        const fullName = `${newVisa.firstName} ${newVisa.lastName}`.trim() || 'Applicant';
        onSaveCommission({
          id: `comm-visa-${newVisa.id}`.slice(0, 128),
          userId: selectedSalesUser.uid,
          userEmail: selectedSalesUser.email,
          userName: selectedSalesUser.displayName,
          branch,
          sourceType: 'visa',
          sourceId: newVisa.id,
          reference: newVisa.passportNo || newVisa.icpFileNo || newVisa.id,
          customer: newVisa.customer,
          description: `Visa · ${fullName} · ${newVisa.visaCategory}`,
          saleAmount: numSelling || 0,
          profitAmount: singleProfit,
          commissionBasis: effectiveCommissionBasis,
          commissionRate: effectiveCommissionRate,
          commissionAmount: parsedSalesCommission,
          currency: effectiveCurrency,
          status: currentUser.role === 'Admin' ? 'Approved' : 'Pending',
          date: nowIso.split('T')[0],
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: currentUser.uid,
        }, { preserveStatusIfExists: true });
      }
    }

    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className={`bg-white w-full ${isGroup ? 'max-w-3xl' : 'max-w-xl'} rounded-xl shadow-2xl border border-slate-200 overflow-hidden relative my-auto my-8 transition-all`}>
        
        <div className="bg-[#0088CC] text-white p-4 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            {isGroup ? <Users className="w-5 h-5 text-amber-300" /> : <FileText className="w-5 h-5" />}
            <h3 className="text-sm font-bold">
              {editingVisa
                ? isGroup
                  ? 'Edit Group Visa Application'
                  : 'Edit Visa Application'
                : isGroup
                ? 'Add Group Visa Applications'
                : 'Add New Visa Application'}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 text-white/80 hover:text-white rounded">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Top Application Mode Switcher Bar */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-slate-600">Application Mode:</span>
            <div className="inline-flex bg-white p-1 rounded-lg border border-slate-300 shadow-2xs">
              <button
                type="button"
                onClick={() => setIsGroup(false)}
                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                  !isGroup
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Single Applicant</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsGroup(true);
                  if (groupApplicants.length === 0) {
                    setGroupApplicants([
                      {
                        id: `app-${Date.now()}-1`,
                        lastName: lastName || '',
                        firstName: firstName || '',
                        passportNo: passportNo || '',
                        passportExpiry: passportExpiry || '',
                        nationality: nationality || 'SRI LANKAN',
                        dob: dob || '',
                        unifiedNumber: unifiedNumber || '',
                        icpFileNo: icpFileNo || '',
                      },
                      {
                        id: `app-${Date.now()}-2`,
                        lastName: '',
                        firstName: '',
                        passportNo: '',
                        passportExpiry: '',
                        nationality: nationality || 'SRI LANKAN',
                        dob: '',
                        unifiedNumber: '',
                        icpFileNo: '',
                      },
                    ]);
                  }
                }}
                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                  isGroup
                    ? 'bg-purple-700 text-white shadow-xs'
                    : 'text-purple-700 hover:bg-purple-50'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Enter as Group</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-amber-400 text-slate-900">
                  Multi-Pax
                </span>
              </button>
            </div>
          </div>

          {isGroup && (
            <div className="flex items-center space-x-2">
              <span className="bg-purple-100 text-purple-900 font-extrabold text-xs px-2.5 py-1 rounded-full border border-purple-200 flex items-center space-x-1">
                <Users className="w-3 h-3 text-purple-600" />
                <span>{groupApplicants.length} Applicants in Group</span>
              </span>
              <button
                type="button"
                onClick={() => setShowBulkPasteModal(true)}
                className="px-3 py-1 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold rounded-lg flex items-center space-x-1.5 cursor-pointer shadow-2xs"
              >
                <ClipboardList className="w-3.5 h-3.5 text-blue-600" />
                <span>Bulk Paste</span>
              </button>
            </div>
          )}
        </div>

        {/* Branch Office Selector Bar */}
        <div className="bg-gradient-to-r from-emerald-50/60 via-slate-50 to-blue-50/60 border-b border-slate-200 px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-blue-600" />
              <span>Issuing Branch Office</span>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                branch === 'Dubai' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-blue-100 text-blue-800 border border-blue-300'
              }`}>
                {branch === 'Dubai' ? '🇦🇪 UAE Branch' : '🇱🇰 Sri Lanka Branch'}
              </span>
            </span>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              Select which company office is processing and recording this visa entry
            </span>
          </div>

          <div className="inline-flex bg-white p-1 rounded-xl border-2 border-slate-300 shadow-sm shrink-0">
            <button
              type="button"
              onClick={() => {
                setBranch('Dubai');
                if (!editingVisa) {
                  setCurrency('AED');
                  setDestinationCountry('United Arab Emirates (UAE)');
                  if (!DUBAI_SERVICES_CATEGORIES.includes(visaCategory as any)) {
                    setVisaCategory('Golden Visa - Skilled Worker');
                  }
                }
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer ${
                branch === 'Dubai'
                  ? 'bg-emerald-600 text-white shadow-md ring-2 ring-emerald-400'
                  : 'text-slate-700 hover:bg-emerald-50 hover:text-emerald-800'
              }`}
            >
              <span className="text-base">🇦🇪</span>
              <div className="text-left leading-tight">
                <div className="font-extrabold">Dubai Branch</div>
                <div className={`text-[9px] ${branch === 'Dubai' ? 'text-emerald-100' : 'text-slate-400'}`}>
                  Coastal Bldg, Al Tawar
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setBranch('Negombo');
                if (!editingVisa) {
                  setCurrency('LKR');
                  if (!SRI_LANKA_VISA_CATEGORIES.includes(visaCategory as any)) {
                    setVisaCategory('30 Days Single Entry');
                  }
                }
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer ${
                branch === 'Negombo'
                  ? 'bg-blue-600 text-white shadow-md ring-2 ring-blue-400'
                  : 'text-slate-700 hover:bg-blue-50 hover:text-blue-800'
              }`}
            >
              <span className="text-base">🇱🇰</span>
              <div className="text-left leading-tight">
                <div className="font-extrabold">Negombo Branch</div>
                <div className={`text-[9px] ${branch === 'Negombo' ? 'text-blue-100' : 'text-slate-400'}`}>
                  Sri Lanka Head Office
                </div>
              </div>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          
          {/* Duplicate Visa Application Warning Banner */}
          {duplicateMatch && (
            <div className={`p-4 rounded-xl border-2 space-y-2.5 transition-all ${
              showDuplicateError 
                ? 'bg-red-50 border-red-500 text-red-900 shadow-md ring-2 ring-red-200' 
                : 'bg-amber-50 border-amber-500 text-amber-950 shadow-xs'
            }`}>
              <div className="flex items-start justify-between">
                <div className="flex items-center space-x-2 font-extrabold text-xs uppercase tracking-wide">
                  <AlertTriangle className={`w-5 h-5 shrink-0 ${showDuplicateError ? 'text-red-600' : 'text-amber-600'}`} />
                  <span className={showDuplicateError ? 'text-red-700' : 'text-amber-900'}>
                    ⚠️ Duplicate Visa Record Detected!
                  </span>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                  showDuplicateError ? 'bg-red-200 text-red-900' : 'bg-amber-200 text-amber-900'
                }`}>
                  Duplicate Blocked
                </span>
              </div>

              <div className="text-xs font-medium space-y-1.5 pl-7">
                <p className="font-bold text-slate-800">
                  {duplicateMatch.reason}. An existing visa application already exists:
                </p>
                
                <div className="bg-white/90 p-3 rounded-lg border border-slate-300 space-y-1 text-[11px] font-sans shadow-2xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">Applicant Name:</span>
                    <span className="font-extrabold text-slate-900">
                      {duplicateMatch.visa.firstName} {duplicateMatch.visa.lastName}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">Passport Number:</span>
                    <span className="font-mono font-bold text-blue-700">{duplicateMatch.visa.passportNo}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">Customer / Agency:</span>
                    <span className="font-bold text-slate-800">{duplicateMatch.visa.customer}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">Visa Category:</span>
                    <span className="font-semibold text-slate-800">{duplicateMatch.visa.visaCategory}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-semibold">Current Status:</span>
                    <span className="font-bold text-emerald-700">{duplicateMatch.visa.status}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pl-7">
                <span className="text-[10px] text-slate-600 font-medium">
                  System prevents duplicate visa applications. Please view existing record or check override box if intentional.
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAutofillFromExistingRecord}
                    className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] rounded-lg shadow-2xs flex items-center space-x-1 cursor-pointer"
                    title="Autofill nationality, passport expiry, and client details from existing record"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Autofill Details from Existing Record</span>
                  </button>
                  {onOpenExistingVisa && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenExistingVisa(duplicateMatch.visa);
                      }}
                      className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] rounded-lg shadow-2xs flex items-center space-x-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>View / Edit Existing Visa</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Existing Passenger Record Found Banner (when not hard duplicate) */}
          {!duplicateMatch && existingPassengerLookup.found && (
            <div className="p-4 rounded-xl border border-blue-300 bg-blue-50/80 text-blue-950 space-y-2.5 shadow-2xs">
              <div className="flex items-start justify-between">
                <div className="flex items-center space-x-2 font-black text-xs text-blue-900 uppercase tracking-wide">
                  <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Existing Record Found in System</span>
                </div>
                <span className="text-[10px] font-bold bg-blue-200/80 text-blue-900 px-2 py-0.5 rounded-full">
                  {existingPassengerLookup.matchingVisas.length} Visa(s), {existingPassengerLookup.matchingTickets.length} Ticket(s)
                </span>
              </div>

              <div className="text-xs space-y-2 pl-6">
                <p className="text-slate-700 font-medium">
                  Existing historical records match this traveler by full name or passport number:
                </p>

                {/* Existing Visas list */}
                {existingPassengerLookup.matchingVisas.length > 0 && (
                  <div className="bg-white p-2.5 rounded-lg border border-blue-200 space-y-1 text-[11px]">
                    <div className="font-bold text-slate-800 flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <FileText className="w-3 h-3 text-emerald-600" />
                        <span>Previous Visas on file ({existingPassengerLookup.matchingVisas.length}):</span>
                      </span>
                    </div>
                    {existingPassengerLookup.matchingVisas.map((v) => (
                      <div key={v.id} className="flex items-center justify-between text-slate-600 border-t border-slate-100 pt-1">
                        <span>{v.visaCategory} ({v.status}) - {v.branch || 'Branch'}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-slate-500 font-mono">{v.passportNo}</span>
                          {onOpenExistingVisa && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenExistingVisa(v);
                              }}
                              className="text-blue-600 hover:underline font-bold text-[10px] flex items-center gap-0.5"
                            >
                              <span>View</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Existing Tickets list */}
                {existingPassengerLookup.matchingTickets.length > 0 && (
                  <div className="bg-white p-2.5 rounded-lg border border-blue-200 space-y-1 text-[11px]">
                    <div className="font-bold text-slate-800 flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Plane className="w-3 h-3 text-blue-600" />
                        <span>Previous Air Tickets on file ({existingPassengerLookup.matchingTickets.length}):</span>
                      </span>
                    </div>
                    {existingPassengerLookup.matchingTickets.map(({ ticket: t }, idx) => (
                      <div key={`${t.id}-${idx}`} className="flex items-center justify-between text-slate-600 border-t border-slate-100 pt-1">
                        <span>{t.airline} ({t.departureLocation || 'CMB'} ➔ {t.arrivalLocation || 'DXB'}) - PNR: {t.pnr}</span>
                        {onOpenExistingTicket && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenExistingTicket(t);
                            }}
                            className="text-blue-600 hover:underline font-bold text-[10px] flex items-center gap-0.5"
                          >
                            <span>View Ticket</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pl-6">
                <span className="text-[10px] text-slate-500">
                  You can autofill identity details from their previous records with 1 click.
                </span>
                <button
                  type="button"
                  onClick={handleAutofillFromExistingRecord}
                  className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] rounded-lg shadow-2xs flex items-center space-x-1 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Autofill Details from Existing Record</span>
                </button>
              </div>
            </div>
          )}

          {/* Group Reference Card when isGroup is active */}
          {isGroup && (
            <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div className="p-1 rounded-md bg-purple-700 text-white">
                    <Users className="w-3.5 h-3.5" />
                  </div>
                  <h4 className="font-extrabold text-xs text-purple-950 uppercase tracking-wide">
                    Group Reference & Identity
                  </h4>
                </div>
                <span className="text-[10px] font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full border border-purple-200">
                  Group Application Package
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Group Name / Reference <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value.toUpperCase())}
                    placeholder="e.g. AL-NOOR UMRAH GROUP 2026, PERERA FAMILY"
                    className="w-full bg-white border border-purple-300 rounded-lg p-2 font-bold uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    required={isGroup}
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Group Lead / Contact Reference (Optional)
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="e.g. Lead: Mr. Sunil / WhatsApp +94 77 123 4567"
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Group Mode AI Document Auto-Extraction Card */}
          {isGroup && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-slate-800 flex items-center space-x-1.5">
                  <Upload className="w-4 h-4 text-purple-600" />
                  <span>Attach Group Documents (Passports, E-Visas or PDF List)</span>
                  <span className="text-[10px] font-semibold bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full flex items-center space-x-1">
                    <Sparkles className="w-3 h-3" />
                    <span>AI Batch Auto-Extracts Group</span>
                  </span>
                </label>

                <div className="flex bg-white p-0.5 rounded-lg border border-slate-200 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setGroupExtractTab('files')}
                    className={`px-2.5 py-1 rounded-md transition-colors flex items-center space-x-1 cursor-pointer ${
                      groupExtractTab === 'files'
                        ? 'bg-purple-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload Multiple Files</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupExtractTab('link')}
                    className={`px-2.5 py-1 rounded-md transition-colors flex items-center space-x-1 cursor-pointer ${
                      groupExtractTab === 'link'
                        ? 'bg-purple-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Link className="w-3 h-3" />
                    <span>GitHub / Web Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkPasteModal(true)}
                    className="px-2.5 py-1 rounded-md text-slate-600 hover:text-purple-800 hover:bg-purple-50 transition-colors flex items-center space-x-1 cursor-pointer"
                  >
                    <ClipboardList className="w-3 h-3" />
                    <span>Bulk Paste / MRZ</span>
                  </button>
                </div>
              </div>

              <input
                type="file"
                ref={groupBatchInputRef}
                multiple
                accept="image/*,.pdf"
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  if (files.length > 0) {
                    handleGroupBatchFilesUpload(files);
                  }
                  e.target.value = '';
                }}
                className="hidden"
              />

              {groupExtractTab === 'files' ? (
                <div
                  onClick={() => !isScanning && groupBatchInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (isScanning) return;
                    const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
                    if (files.length > 0) {
                      handleGroupBatchFilesUpload(files);
                    }
                  }}
                  className="border-2 border-dashed border-purple-300 hover:border-purple-500 bg-purple-50/40 hover:bg-purple-50/80 rounded-xl p-4 text-center cursor-pointer transition-colors"
                >
                  <div className="flex flex-col items-center space-y-1">
                    <div className="p-2 bg-white rounded-full border border-purple-200 shadow-2xs">
                      <Sparkles className="w-4 h-4 text-purple-600" />
                    </div>
                    <p className="font-extrabold text-purple-900 text-xs">
                      Click or Drop Multiple Passports, Visa Copies, or a Multi-Page Group PDF
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Select multiple passport files at once (JPG, PNG, PDF) or 1 group PDF/sheet — Gemini AI will extract and populate each applicant automatically.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-purple-200 rounded-lg p-3 space-y-2">
                  <label className="text-[11px] font-bold text-slate-700 flex items-center space-x-1.5">
                    <Globe className="w-3.5 h-3.5 text-purple-600" />
                    <span>GitHub or Public Document / Image URL:</span>
                  </label>
                  <div className="flex space-x-2">
                    <input
                      type="url"
                      value={groupLinkUrl}
                      onChange={(e) => setGroupLinkUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleGroupScanFromUrl();
                        }
                      }}
                      placeholder="https://github.com/.../group_passports.pdf or passport.jpg"
                      className="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-purple-500"
                    />
                    <button
                      type="button"
                      onClick={handleGroupScanFromUrl}
                      disabled={isScanning || !groupLinkUrl.trim()}
                      className="px-3.5 py-1.5 bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white text-[11px] font-bold rounded-lg flex items-center space-x-1.5 cursor-pointer shrink-0 shadow-2xs"
                    >
                      {isScanning ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>Extract Group</span>
                    </button>
                  </div>
                </div>
              )}

              {isScanning && (
                <div className="p-2.5 bg-purple-50 border border-purple-200 rounded-lg flex items-center space-x-2 text-purple-800 font-semibold animate-pulse">
                  <Loader2 className="w-4 h-4 animate-spin text-purple-700 shrink-0" />
                  <span>
                    {groupBatchProgress
                      ? `Extracting document ${groupBatchProgress.current} of ${groupBatchProgress.total}: ${groupBatchProgress.fileName}...`
                      : 'Extracting group applicant & visa details using Gemini AI...'}
                  </span>
                </div>
              )}

              {scanStatus && (
                <div
                  className={`p-2.5 border rounded-lg flex items-center space-x-2 ${
                    scanStatus.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {scanStatus.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span className="font-medium text-[11px] leading-tight">{scanStatus.message}</span>
                </div>
              )}
            </div>
          )}

          {/* Single Applicant Document Attachments & AI Auto-fill Section */}
          {!isGroup && (
            <>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-800 flex items-center space-x-1.5">
                <Upload className="w-4 h-4 text-blue-600" />
                <span>Attach Documents (Passport & Visa)</span>
                <span className="text-[10px] font-semibold bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full flex items-center space-x-1">
                  <Sparkles className="w-3 h-3" />
                  <span>AI Auto-Extracts Details</span>
                </span>
              </label>
            </div>

            <input
              type="file"
              ref={photoInputRef}
              onChange={handlePhotoFileChange}
              accept="image/*"
              className="hidden"
            />
            <input
              type="file"
              ref={passportInputRef}
              onChange={handlePassportFileChange}
              accept="image/*,.pdf"
              className="hidden"
            />
            <input
              type="file"
              ref={visaInputRef}
              onChange={handleVisaFileChange}
              accept="image/*,.pdf"
              className="hidden"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {/* Applicant Photo Attachment Box (Passport Size for Receipt) */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 text-[11px] flex items-center space-x-1">
                    <Camera className="w-3.5 h-3.5 text-purple-600" />
                    <span>Applicant Photo</span>
                  </span>
                  {photoAttachment && (
                    <button
                      type="button"
                      onClick={handleRemovePhotoAttachment}
                      className="text-red-600 hover:text-red-700 font-semibold text-[10px] flex items-center space-x-0.5 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {!photoAttachment ? (
                  <div
                    onClick={() => photoInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        handlePhotoUploadFile(e.dataTransfer.files[0]);
                      }
                    }}
                    className="border-2 border-dashed border-purple-200 hover:border-purple-400 bg-purple-50/50 rounded-lg p-2.5 text-center cursor-pointer transition-colors"
                  >
                    <p className="font-bold text-purple-700 text-[11px]">Upload Photo</p>
                    <p className="text-[9px] text-slate-400">Auto-compressed ≤ 100 KB</p>
                  </div>
                ) : (
                  <div className="flex items-center space-x-2 bg-slate-50 p-1.5 rounded border border-slate-200">
                    <img src={photoAttachment} alt="Applicant Photo" className="w-9 h-9 object-cover rounded shrink-0 border border-slate-300" />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-slate-800 text-[10px] truncate">{photoFileName || 'Applicant_Photo.jpg'}</p>
                      <span className="text-[9px] text-purple-600 font-semibold">
                        For Receipt{photoAttachment.startsWith('data:') ? ` · ${formatFileSizeKB(getDataUrlByteSize(photoAttachment))}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="px-1.5 py-0.5 bg-white border border-slate-200 text-slate-700 rounded text-[9px] font-semibold cursor-pointer hover:bg-slate-100"
                    >
                      Change
                    </button>
                  </div>
                )}
              </div>

              {/* Passport Copy Attachment Box */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 text-[11px] flex items-center space-x-1">
                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                    <span>Passport Copy</span>
                  </span>
                  {passportAttachment && (
                    <button
                      type="button"
                      onClick={handleRemovePassportAttachment}
                      className="text-red-600 hover:text-red-700 font-semibold text-[10px] flex items-center space-x-0.5 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {/* Source Selection Tabs: Upload File | GitHub / Web Link | MRZ Text */}
                {!passportAttachment && (
                  <div className="flex bg-slate-100 p-0.5 rounded-lg text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setPassportSourceType('file')}
                      className={`flex-1 py-1 rounded-md transition-colors flex items-center justify-center space-x-1 cursor-pointer ${
                        passportSourceType === 'file' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPassportSourceType('link')}
                      className={`flex-1 py-1 rounded-md transition-colors flex items-center justify-center space-x-1 cursor-pointer ${
                        passportSourceType === 'link' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Link className="w-3 h-3" />
                      <span>GitHub Link</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPassportSourceType('mrz')}
                      className={`flex-1 py-1 rounded-md transition-colors flex items-center justify-center space-x-1 cursor-pointer ${
                        passportSourceType === 'mrz' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <ScanLine className="w-3 h-3" />
                      <span>MRZ</span>
                    </button>
                  </div>
                )}

                {!passportAttachment ? (
                  passportSourceType === 'file' ? (
                    <div
                      onClick={() => passportInputRef.current?.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                          handleFileUpload(e.dataTransfer.files[0], 'passport');
                        }
                      }}
                      className="border-2 border-dashed border-blue-200 hover:border-blue-400 bg-blue-50/50 rounded-lg p-2.5 text-center cursor-pointer transition-colors"
                    >
                      <p className="font-bold text-blue-700 text-[11px]">Click or Drop Passport</p>
                      <p className="text-[9px] text-slate-400">JPG, PNG, PDF · Auto ≤ 100 KB</p>
                    </div>
                  ) : passportSourceType === 'link' ? (
                    <div className="space-y-1.5 bg-blue-50/40 p-2 rounded-lg border border-blue-100">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-bold text-slate-700 flex items-center space-x-1">
                          <Globe className="w-3 h-3 text-blue-600" />
                          <span>GitHub or Image URL:</span>
                        </label>
                      </div>
                      <div className="flex space-x-1">
                        <input
                          type="url"
                          value={passportLinkUrl}
                          onChange={(e) => setPassportLinkUrl(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleScanPassportFromUrl();
                            }
                          }}
                          placeholder="https://github.com/.../passport.jpg"
                          className="flex-1 min-w-0 bg-white border border-slate-300 rounded px-2 py-1 text-[10px] font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleScanPassportFromUrl()}
                          disabled={isScanning || !passportLinkUrl.trim()}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[10px] font-bold rounded flex items-center space-x-1 cursor-pointer shrink-0 shadow-2xs"
                        >
                          {isScanning ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>Scan</span>
                        </button>
                      </div>
                      <p className="text-[9px] text-slate-500 leading-tight">
                        Supports GitHub blob, raw, or direct image links.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5 bg-purple-50/40 p-2 rounded-lg border border-purple-100">
                      <label className="text-[10px] font-bold text-purple-900 block">
                        Passport MRZ (2 lines at bottom of passport):
                      </label>
                      <textarea
                        rows={2}
                        value={passportMrzText}
                        onChange={(e) => setPassportMrzText(e.target.value)}
                        placeholder="P<LKASILVA<<ANURADI<<<<<<<<<<<<<<<<<<<\nN1234567<8LKA9208154M3208154<<<<<<<<<<<<<<02"
                        className="w-full bg-white border border-purple-200 rounded p-1.5 text-[9px] font-mono text-purple-950 uppercase tracking-wider focus:outline-none focus:ring-1 focus:ring-purple-500"
                      />
                      <div className="flex justify-between items-center">
                        <span className="text-[8px] text-purple-700">Offline Instant Parsing</span>
                        <button
                          type="button"
                          onClick={handleParseMRZ}
                          disabled={!passportMrzText.trim()}
                          className="px-2 py-0.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-[10px] font-bold rounded cursor-pointer shadow-2xs"
                        >
                          Parse MRZ
                        </button>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="flex items-center space-x-2 bg-slate-50 p-1.5 rounded border border-slate-200">
                    {passportAttachment.startsWith('data:image') ? (
                      <img src={passportAttachment} alt="Passport" className="w-9 h-9 object-cover rounded shrink-0" />
                    ) : (
                      <FileText className="w-6 h-6 text-blue-600 shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-slate-800 text-[10px] truncate">{passportFileName || 'Passport_Copy.png'}</p>
                      <span className="text-[9px] text-emerald-600 font-semibold">
                        Attached{passportAttachment.startsWith('data:') ? ` · ${formatFileSizeKB(getDataUrlByteSize(passportAttachment))}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => {
                        const mime = passportAttachment.match(/^data:([^;]+);base64,/i)?.[1] || 'image/jpeg';
                        extractPassportOrVisaFromDataUrl(passportAttachment, mime);
                      }}
                      className="px-1.5 py-0.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded text-[9px] font-bold cursor-pointer flex items-center space-x-0.5"
                      title="Re-run AI Auto-Extract"
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>Extract</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => passportInputRef.current?.click()}
                      className="px-1.5 py-0.5 bg-white border border-slate-200 text-slate-700 rounded text-[9px] font-semibold cursor-pointer hover:bg-slate-100"
                    >
                      Change
                    </button>
                  </div>
                )}
              </div>

              {/* Visa Document Copy Attachment Box */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 text-[11px] flex items-center space-x-1">
                    <FileText className="w-3.5 h-3.5 text-purple-600" />
                    <span>Visa / E-Visa Copy</span>
                  </span>
                  {visaAttachment && (
                    <button
                      type="button"
                      onClick={handleRemoveVisaAttachment}
                      className="text-red-600 hover:text-red-700 font-semibold text-[10px] flex items-center space-x-0.5 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {/* Source Selection Tabs for Visa Doc */}
                {!visaAttachment && (
                  <div className="flex bg-slate-100 p-0.5 rounded-lg text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setVisaSourceType('file')}
                      className={`flex-1 py-1 rounded-md transition-colors flex items-center justify-center space-x-1 cursor-pointer ${
                        visaSourceType === 'file' ? 'bg-white text-purple-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisaSourceType('link')}
                      className={`flex-1 py-1 rounded-md transition-colors flex items-center justify-center space-x-1 cursor-pointer ${
                        visaSourceType === 'link' ? 'bg-white text-purple-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Link className="w-3 h-3" />
                      <span>GitHub Link</span>
                    </button>
                  </div>
                )}

                {!visaAttachment ? (
                  visaSourceType === 'file' ? (
                    <div
                      onClick={() => visaInputRef.current?.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                          handleFileUpload(e.dataTransfer.files[0], 'visa');
                        }
                      }}
                      className="border-2 border-dashed border-purple-200 hover:border-purple-400 bg-purple-50/50 rounded-lg p-2.5 text-center cursor-pointer transition-colors"
                    >
                      <p className="font-bold text-purple-700 text-[11px]">Click or Drop Visa Document</p>
                      <p className="text-[9px] text-slate-400">JPG, PNG, PDF · Auto ≤ 100 KB</p>
                    </div>
                  ) : (
                    <div className="space-y-1.5 bg-purple-50/40 p-2 rounded-lg border border-purple-100">
                      <label className="text-[10px] font-bold text-slate-700 flex items-center space-x-1">
                        <Globe className="w-3 h-3 text-purple-600" />
                        <span>GitHub or Image URL:</span>
                      </label>
                      <div className="flex space-x-1">
                        <input
                          type="url"
                          value={visaLinkUrl}
                          onChange={(e) => setVisaLinkUrl(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleScanVisaFromUrl();
                            }
                          }}
                          placeholder="https://github.com/.../visa.jpg"
                          className="flex-1 min-w-0 bg-white border border-slate-300 rounded px-2 py-1 text-[10px] font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-purple-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleScanVisaFromUrl()}
                          disabled={isScanning || !visaLinkUrl.trim()}
                          className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-[10px] font-bold rounded flex items-center space-x-1 cursor-pointer shrink-0 shadow-2xs"
                        >
                          {isScanning ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>Scan</span>
                        </button>
                      </div>
                      <p className="text-[9px] text-slate-500 leading-tight">
                        Supports GitHub blob, raw, or direct image links.
                      </p>
                    </div>
                  )
                ) : (
                  <div className="flex items-center space-x-2 bg-slate-50 p-1.5 rounded border border-slate-200">
                    {visaAttachment.startsWith('data:image') ? (
                      <img src={visaAttachment} alt="Visa Doc" className="w-9 h-9 object-cover rounded shrink-0" />
                    ) : (
                      <FileText className="w-6 h-6 text-purple-600 shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-slate-800 text-[10px] truncate">{visaFileName || 'Visa_Document.png'}</p>
                      <span className="text-[9px] text-purple-600 font-semibold">
                        Attached{visaAttachment.startsWith('data:') ? ` · ${formatFileSizeKB(getDataUrlByteSize(visaAttachment))}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => {
                        const mime = visaAttachment.match(/^data:([^;]+);base64,/i)?.[1] || 'image/jpeg';
                        extractPassportOrVisaFromDataUrl(visaAttachment, mime);
                      }}
                      className="px-1.5 py-0.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded text-[9px] font-bold cursor-pointer flex items-center space-x-0.5"
                      title="Re-run AI Auto-Extract"
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>Extract</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => visaInputRef.current?.click()}
                      className="px-1.5 py-0.5 bg-white border border-slate-200 text-slate-700 rounded text-[9px] font-semibold cursor-pointer hover:bg-slate-100"
                    >
                      Change
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Scanning / Result status */}
            {isScanning && (
              <div className="p-2 bg-blue-50 border border-blue-200 rounded-lg flex items-center space-x-2 text-blue-700 font-semibold animate-pulse">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                <span>Extracting passport & visa details using Gemini AI...</span>
              </div>
            )}

            {scanStatus && (
              <div className={`p-2 border rounded-lg flex items-center space-x-2 ${
                scanStatus.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}>
                {scanStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span className="font-medium text-[11px] leading-tight">{scanStatus.message}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Last Name</label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="e.g. WEDIKKARA SAGARIKA"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold uppercase text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                required
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">First Name</label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="e.g. ANURADI SILVA"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold uppercase text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Passport No.</label>
              <input
                type="text"
                value={passportNo}
                onChange={(e) => setPassportNo(e.target.value)}
                placeholder="e.g. P0220820"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono uppercase font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                required
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Passport Expiry (Optional)</label>
              <input
                type="text"
                value={passportExpiry}
                onChange={(e) => setPassportExpiry(e.target.value)}
                placeholder="21/02/2035 or leave blank"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono text-slate-700 font-bold focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Additional Person / Visa Identifiers: Nationality, Date of Birth, Unified Number & ICP File No */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Nationality / Citizenship
              </label>
              <NationalitySelect
                value={nationality}
                onChange={setNationality}
                showQuickPills={true}
                showCustomToggle={true}
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Person Date of Birth (DD/MM/YYYY)</label>
              <input
                type="text"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                placeholder="e.g. 15/08/1992"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Visa Unified Number (UID / UDB)</label>
              <input
                type="text"
                value={unifiedNumber}
                onChange={(e) => setUnifiedNumber(e.target.value)}
                placeholder="e.g. 123456789"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono font-bold text-purple-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">ICP Application / Visa File No.</label>
              <input
                type="text"
                value={icpFileNo}
                onChange={(e) => setIcpFileNo(e.target.value)}
                placeholder="e.g. 201/2025/1/123456"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>
            </>
          )}

          {/* Processing Visa Country & Visa Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Processing Visa Country <span className="text-red-500">*</span>
              </label>
              <div className="space-y-1.5">
                <select
                  value={destinationCountry}
                  onChange={(e) => setDestinationCountry(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-blue-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="United Arab Emirates (UAE)">🇦🇪 United Arab Emirates (UAE)</option>
                  <option value="Saudi Arabia">🇸🇦 Saudi Arabia</option>
                  <option value="Qatar">🇶🇦 Qatar</option>
                  <option value="Oman">🇴🇲 Oman</option>
                  <option value="Kuwait">🇰🇼 Kuwait</option>
                  <option value="Bahrain">🇧🇭 Bahrain</option>
                  <option value="Malaysia">🇲🇾 Malaysia</option>
                  <option value="Singapore">🇸🇬 Singapore</option>
                  <option value="Indonesia">🇮🇩 Indonesia</option>
                  <option value="Thailand">🇹🇭 Thailand</option>
                  <option value="Turkey">🇹🇷 Turkey</option>
                  <option value="Schengen / Europe">🇪🇺 Schengen / Europe</option>
                  <option value="United Kingdom (UK)">🇬🇧 United Kingdom (UK)</option>
                  <option value="United States (USA)">🇺🇸 United States (USA)</option>
                  <option value="Canada">🇨🇦 Canada</option>
                  <option value="Australia">🇦🇺 Australia</option>
                  <option value="India">🇮🇳 India</option>
                  <option value="Sri Lanka">🇱🇰 Sri Lanka</option>
                </select>
                <div className="flex flex-wrap gap-1">
                  {['United Arab Emirates (UAE)', 'Sri Lanka', 'Saudi Arabia', 'Qatar', 'Oman', 'Kuwait', 'Malaysia', 'Singapore', 'Indonesia'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setDestinationCountry(c)}
                      className={`text-[10px] px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer ${
                        destinationCountry === c ? 'bg-blue-600 text-white font-bold' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {c === 'Sri Lanka' ? 'Sri Lanka' : c.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700 block text-xs sm:text-sm">
                  Services / Visa Category
                </label>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                  branch === 'Dubai' ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-blue-100 text-blue-800 border-blue-300'
                }`}>
                  {branch === 'Dubai' ? '🇦🇪 Dubai Services' : '🇱🇰 Sri Lanka Services'}
                </span>
              </div>
              <select
                value={visaCategory}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer text-xs sm:text-sm"
              >
                {getCategoriesForBranch(branch).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap gap-1 mt-1.5 max-h-36 overflow-y-auto p-1.5 bg-slate-50 border border-slate-200 rounded-lg">
                {getCategoriesForBranch(branch).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleCategoryChange(cat)}
                    className={`text-[10px] px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer border ${
                      visaCategory === cat
                        ? branch === 'Dubai'
                          ? 'bg-emerald-600 text-white border-emerald-600 font-extrabold shadow-xs ring-1 ring-emerald-400'
                          : 'bg-blue-600 text-white border-blue-600 font-extrabold shadow-xs ring-1 ring-blue-400'
                        : 'bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 border-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Visa Application Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as VisaStatus | '')}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">-- Skip / Default (Not Confirmed) --</option>
                <option value="In Process">⏳ In Process (Orange)</option>
                <option value="Posted">📩 Posted (Light Blue)</option>
                <option value="Documents Required">📄 Documents Required (Purple)</option>
                <option value="Approved">✅ Approved (Green)</option>
                <option value="Extended">🔄 Extended (Blue)</option>
                <option value="Used">🛬 Used (Teal)</option>
                <option value="Rejected">❌ Rejected (Red)</option>
                <option value="Cancelled">🚫 Cancelled (Slate)</option>
                <option value="Refund">💰 Refund (Purple)</option>
                <option value="Closed">🔒 Closed (Navy)</option>
                <option value="OutPass">🎫 OutPass (Gray)</option>
                <option value="Not Confirmed">❓ Not Confirmed (Gray)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700">Entry Date (DD/MM/YYYY)</label>
                <div className="relative inline-block text-[10px]">
                  <input
                    type="date"
                    value={getNativeEntryDate()}
                    onChange={handleNativeEntryDateChange}
                    className="opacity-0 absolute inset-0 w-full h-full cursor-pointer z-10"
                    title="Select date with calendar"
                  />
                  <button
                    type="button"
                    className="text-blue-600 hover:text-blue-800 font-semibold flex items-center space-x-1"
                  >
                    <Calendar className="w-3 h-3 text-blue-600" />
                    <span>Picker</span>
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={entryDate}
                onChange={(e) => handleEntryDateChange(e.target.value)}
                placeholder="Select date or leave empty"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700">Visa Expiry Date</label>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 flex items-center space-x-1">
                  <Sparkles className="w-2.5 h-2.5 text-emerald-600" />
                  <span>Auto +{getVisaDurationDays(visaCategory)} Days</span>
                </span>
              </div>
              <input
                type="text"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                placeholder="Select date or leave empty"
                className="w-full bg-emerald-50/50 border border-emerald-300 rounded-lg p-2 font-mono text-emerald-800 font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>


          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label className="font-bold text-slate-800 flex items-center space-x-1.5 text-xs">
                <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Primary Account / Entity Option</span>
              </label>
              <div className="flex items-center space-x-1 bg-white p-1 rounded-lg border border-slate-200 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setCustomerType('Agency')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer flex items-center space-x-1 ${
                    customerType === 'Agency'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Building2 className="w-3 h-3" />
                  <span>Agency (B2B)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerType('Customer')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer flex items-center space-x-1 ${
                    customerType === 'Customer'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <User className="w-3 h-3" />
                  <span>Direct Customer (B2C)</span>
                </button>
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                {customerType === 'Agency' ? 'Agency Name' : 'Direct Customer / Traveller Name'}
              </label>
              <input
                type="text"
                list="visa-recorded-agencies"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder={customerType === 'Agency' ? 'Select or type Agency name (e.g. Seagull Global)' : 'Select or type Customer name'}
                className="w-full bg-white border border-slate-300 rounded-lg p-2 font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <datalist id="visa-recorded-agencies">
                {(recordedAgencies && recordedAgencies.length > 0
                  ? recordedAgencies
                  : ['Seagull Global', 'Royal Horizon Agency', 'Al Safa Travels', 'Skyline Tours', 'Global Travel Hub', 'Direct Customer (Walk-in)']
                ).map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            {/* Quick Selection Buttons for Recorded Names */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">Recorded Names:</span>
              {(recordedAgencies && recordedAgencies.length > 0
                ? recordedAgencies
                : ['Seagull Global', 'Royal Horizon Agency', 'Al Safa Travels', 'Skyline Tours', 'Global Travel Hub']
              ).slice(0, 8).map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setCustomer(name)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-all cursor-pointer ${
                    customer === name
                      ? 'bg-blue-600 text-white border-blue-600 font-bold shadow-2xs'
                      : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-300'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          {/* Section: Supplier Name / Issuing Provider (Shared for Single & Group) */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-700 flex items-center space-x-1 text-xs">
                <Building2 className="w-3.5 h-3.5 text-blue-600" />
                <span>Supplier Name / Issuing Provider</span>
              </label>
              <span className="text-[10px] text-slate-400 font-semibold">e.g. Musafir, Rayna Tours, Direct ICP</span>
            </div>
            <input
              type="text"
              list="visa-recorded-suppliers"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Enter or select supplier (e.g. Musafir B2B, Rayna Tours, Regal Travel)"
              className="w-full bg-white border border-slate-300 rounded-lg p-2 font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <datalist id="visa-recorded-suppliers">
              <option value="Musafir B2B" />
              <option value="Rayna Tours" />
              <option value="Regal Travel" />
              <option value="Deira Travel" />
              <option value="Al Rostamani" />
              <option value="Direct ICP / GDRFA Portal" />
              <option value="AeroConnect Ltd" />
              <option value="Travelwings" />
              <option value="Global Visa Services" />
            </datalist>

            {/* Quick Supplier Chips */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Quick Pick:</span>
              {['Musafir B2B', 'Rayna Tours', 'Regal Travel', 'Direct ICP Portal', 'Deira Travel'].map((sup) => (
                <button
                  key={sup}
                  type="button"
                  onClick={() => setSupplier(sup)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-all cursor-pointer ${
                    supplier === sup
                      ? 'bg-blue-600 text-white border-blue-600 font-bold shadow-2xs'
                      : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-300'
                  }`}
                >
                  {sup}
                </button>
              ))}
            </div>
          </div>

          {/* Group Applicants & Group Financials OR Single Financial Card */}
          {isGroup ? (
            <GroupVisaApplicantsSection
              groupApplicants={groupApplicants}
              onAddApplicant={handleAddApplicant}
              onRemoveApplicant={handleRemoveApplicant}
              onUpdateApplicant={handleUpdateApplicant}
              onUpdateApplicantFields={handleUpdateApplicantFields}
              onExtractedSharedFields={applyGroupSharedFields}
              onBatchFilesSelected={handleGroupBatchFilesUpload}
              isBatchScanning={isScanning}
              onOpenBulkPaste={() => setShowBulkPasteModal(true)}
              defaultNationality={nationality || 'SRI LANKAN'}
              pricingMode={pricingMode}
              onChangePricingMode={setPricingMode}
              costPerPax={costPerPax}
              onChangeCostPerPax={setCostPerPax}
              sellingPerPax={sellingPerPax}
              onChangeSellingPerPax={setSellingPerPax}
              purchasingPrice={purchasingPrice}
              onChangePurchasingPrice={setPurchasingPrice}
              sellingPrice={sellingPrice}
              onChangeSellingPrice={setSellingPrice}
              currency={currency}
              onChangeCurrency={setCurrency}
              paymentStatus={paymentStatus}
              onChangePaymentStatus={setPaymentStatus}
            />
          ) : (
            <div className="bg-gradient-to-br from-slate-50 to-blue-50/40 p-4 rounded-xl border border-blue-200/80 space-y-3.5 shadow-2xs">
              <div className="flex items-center justify-between border-b border-blue-200/60 pb-2">
                <div className="flex items-center space-x-2">
                  <div className="p-1 rounded-md bg-blue-600 text-white">
                    <DollarSign className="w-3.5 h-3.5" />
                  </div>
                  <h4 className="font-extrabold text-xs text-slate-900 uppercase tracking-wide">
                    Financial Billing & Rates
                  </h4>
                </div>
                <span className="text-[10px] font-bold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-full">
                  Cost & Profit Tracking
                </span>
              </div>

              {/* Purchasing Price, Selling Price & Currency */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
                  >
                    <option value="AED">AED (UAE Dirham)</option>
                    <option value="LKR">LKR (Sri Lankan Rupee)</option>
                    <option value="USD">USD (US Dollar)</option>
                    <option value="EUR">EUR (Euro)</option>
                    <option value="SAR">SAR (Saudi Riyal)</option>
                    <option value="IDR">IDR (Indonesian Rupiah)</option>
                    <option value="MYR">MYR (Malaysian Ringgit)</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Purchasing Price (Cost)</label>
                    <span className="text-[10px] text-slate-400 font-mono">Net Cost</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 font-mono font-bold text-slate-400 text-xs">
                      {currency}
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={purchasingPrice}
                      onChange={(e) => setPurchasingPrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 pl-12 font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Selling Price</label>
                    <span className="text-[10px] text-slate-400 font-mono">Client Rate</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 font-mono font-bold text-slate-400 text-xs">
                      {currency}
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={sellingPrice}
                      onChange={(e) => setSellingPrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 pl-12 font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Live Profit Margin Calculation Banner */}
              {(purchasingPrice || sellingPrice) && (
                <div className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs shadow-2xs">
                  <div className="flex items-center space-x-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-slate-600 font-semibold">Estimated Margin / Profit:</span>
                  </div>
                  <div className="flex items-center space-x-2 font-mono">
                    <span className={`font-extrabold ${
                      ((parseFloat(sellingPrice) || 0) - (parseFloat(purchasingPrice) || 0)) >= 0
                        ? 'text-emerald-700'
                        : 'text-red-600'
                    }`}>
                      {currency} {((parseFloat(sellingPrice) || 0) - (parseFloat(purchasingPrice) || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    {parseFloat(purchasingPrice) > 0 && parseFloat(sellingPrice) > 0 && (
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        ((parseFloat(sellingPrice) || 0) - (parseFloat(purchasingPrice) || 0)) >= 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}>
                        {((((parseFloat(sellingPrice) || 0) - (parseFloat(purchasingPrice) || 0)) / (parseFloat(purchasingPrice) || 1)) * 100).toFixed(1)}% Margin
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Payment Status Selector */}
              <div>
                <label className="font-bold text-slate-700 block mb-1.5 flex items-center space-x-1">
                  <Wallet className="w-3.5 h-3.5 text-blue-600" />
                  <span>Payment Status</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentStatus('Paid')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer border ${
                      paymentStatus === 'Paid'
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs ring-2 ring-emerald-200'
                        : 'bg-white text-slate-700 hover:bg-emerald-50 border-slate-300'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Paid</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentStatus('Pending')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer border ${
                      paymentStatus === 'Pending'
                        ? 'bg-amber-500 text-white border-amber-600 shadow-xs ring-2 ring-amber-200'
                        : 'bg-white text-slate-700 hover:bg-amber-50 border-slate-300'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Pending</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentStatus('Partially Paid')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer border ${
                      paymentStatus === 'Partially Paid'
                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs ring-2 ring-blue-200'
                        : 'bg-white text-slate-700 hover:bg-blue-50 border-slate-300'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Partially Paid</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Salesperson & Commission Attribution (%) */}
          {currentUser && (() => {
            const pax = isGroup ? Math.max(1, groupApplicants.length) : 1;
            const currentSellVal = isGroup
              ? pricingMode === 'per_pax'
                ? (parseFloat(sellingPerPax) || 0) * pax
                : parseFloat(sellingPrice) || 0
              : parseFloat(sellingPrice) || 0;
            const currentCostVal = isGroup
              ? pricingMode === 'per_pax'
                ? (parseFloat(costPerPax) || 0) * pax
                : parseFloat(purchasingPrice) || 0
              : parseFloat(purchasingPrice) || 0;
            const currentProfitVal = currentSellVal - currentCostVal;

            return (
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="font-bold text-slate-700 block mb-1 text-xs flex items-center gap-1.5">
                    <Percent className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Salesperson</span>
                  </label>
                  {currentUser.role === 'Admin' ? (
                    <select
                      value={salesUserId}
                      onChange={(e) => {
                        const uid = e.target.value;
                        setSalesUserId(uid);
                        if (!uid) {
                          setSalesCommissionPercent('');
                          setSalesCommissionInput('');
                          return;
                        }
                        const u = assignableUsers.find((usr) => usr.uid === uid);
                        const basis: CommissionBasis =
                          u?.commissionBasis && u.commissionBasis !== 'none'
                            ? u.commissionBasis
                            : 'profit_percent';
                        setSalesCommissionBasis(basis);
                        if (u && u.commissionBasis && u.commissionBasis !== 'none' && (u.commissionRate || 0) > 0) {
                          if (basis !== 'fixed') {
                            setSalesCommissionPercent(String(u.commissionRate));
                          } else {
                            setSalesCommissionPercent('');
                          }
                          const calc = calculateCommissionAmount(
                            basis,
                            u.commissionRate,
                            currentSellVal,
                            currentProfitVal
                          );
                          setSalesCommissionInput(String(calc));
                        } else if (salesCommissionPercent !== '' && basis !== 'fixed') {
                          const calc = calculateCommissionAmount(
                            basis,
                            parseFloat(salesCommissionPercent) || 0,
                            currentSellVal,
                            currentProfitVal
                          );
                          setSalesCommissionInput(String(calc));
                        }
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 font-semibold text-slate-900 text-xs cursor-pointer"
                    >
                      <option value="">No Sales Commission</option>
                      {assignableUsers.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName} ({u.role})
                          {u.commissionBasis && u.commissionBasis !== 'none' && (u.commissionRate || 0) > 0
                            ? ` · ${u.commissionRate}${u.commissionBasis === 'fixed' ? ` ${u.commissionCurrency || ''}` : '%'}`
                            : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (salesUserId) {
                          setSalesUserId('');
                          setSalesCommissionPercent('');
                          setSalesCommissionInput('');
                        } else {
                          setSalesUserId(currentUser.uid);
                          const basis: CommissionBasis =
                            currentUser.commissionBasis && currentUser.commissionBasis !== 'none'
                              ? currentUser.commissionBasis
                              : 'profit_percent';
                          setSalesCommissionBasis(basis);
                          if (currentUser.commissionBasis && currentUser.commissionBasis !== 'none' && (currentUser.commissionRate || 0) > 0) {
                            if (basis !== 'fixed') {
                              setSalesCommissionPercent(String(currentUser.commissionRate));
                            }
                            const calc = calculateCommissionAmount(
                              basis,
                              currentUser.commissionRate,
                              currentSellVal,
                              currentProfitVal
                            );
                            setSalesCommissionInput(String(calc));
                          }
                        }
                      }}
                      className={`w-full px-3 py-2 rounded-lg text-xs font-semibold border text-left cursor-pointer ${
                        salesUserId
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {salesUserId ? `✓ Attributed to ${currentUser.displayName}` : `+ Log my commission (${currentUser.displayName})`}
                    </button>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <label className="font-bold text-slate-700 block mb-1 text-xs">
                    Commission %
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      disabled={!salesUserId}
                      value={salesCommissionBasis}
                      onChange={(e) => {
                        const nextBasis = e.target.value as CommissionBasis;
                        setSalesCommissionBasis(nextBasis);
                        if (nextBasis !== 'fixed' && salesCommissionPercent !== '') {
                          const calc = calculateCommissionAmount(
                            nextBasis,
                            parseFloat(salesCommissionPercent) || 0,
                            currentSellVal,
                            currentProfitVal
                          );
                          setSalesCommissionInput(String(calc));
                        }
                      }}
                      className="bg-white border border-slate-300 rounded-lg px-2 py-2 font-semibold text-slate-800 text-[11px] cursor-pointer disabled:bg-slate-100"
                    >
                      <option value="profit_percent">% Profit</option>
                      <option value="sales_percent">% Sale</option>
                      <option value="fixed">Fixed</option>
                    </select>
                    <div className="relative flex-1 min-w-[72px]">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={!salesUserId || salesCommissionBasis === 'fixed'}
                        value={salesCommissionPercent}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSalesCommissionPercent(val);
                          const pct = parseFloat(val);
                          if (val !== '' && !isNaN(pct)) {
                            const calc = calculateCommissionAmount(
                              salesCommissionBasis,
                              pct,
                              currentSellVal,
                              currentProfitVal
                            );
                            setSalesCommissionInput(String(calc));
                          } else if (val === '') {
                            setSalesCommissionInput('');
                          }
                        }}
                        placeholder={salesCommissionBasis === 'fixed' ? '—' : 'e.g. 10'}
                        className="w-full bg-white border border-slate-300 rounded-lg pl-2.5 pr-6 py-2 font-mono font-bold text-emerald-700 text-xs disabled:bg-slate-100"
                      />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                        %
                      </span>
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label className="font-bold text-slate-700 block mb-1 text-xs">
                    Amount ({currency || 'AED'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    disabled={!salesUserId}
                    value={salesCommissionInput}
                    onChange={(e) => setSalesCommissionInput(e.target.value)}
                    placeholder={salesUserId ? '0.00' : 'Select user'}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono font-bold text-emerald-700 text-xs disabled:bg-slate-100"
                  />
                </div>
              </div>
            );
          })()}

          <div>
            <label className="font-bold text-slate-700 block mb-1">Remarks / Internal Note</label>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Extension approved for 60 additional days."
              rows={2}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {duplicateMatch && (
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
              <label className="flex items-center space-x-2 text-slate-700 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideDuplicate}
                  onChange={(e) => {
                    setOverrideDuplicate(e.target.checked);
                    if (e.target.checked) setShowDuplicateError(false);
                  }}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                />
                <span>Allow adding duplicate application anyway (Override System Safety)</span>
              </label>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isScanning}
              className={`px-5 py-2 font-bold rounded-lg shadow-sm transition-colors flex items-center space-x-1 cursor-pointer text-white ${
                duplicateMatch && !overrideDuplicate
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : isGroup
                  ? 'bg-purple-700 hover:bg-purple-800 disabled:bg-slate-300'
                  : 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300'
              }`}
            >
              {isScanning && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {duplicateMatch && !overrideDuplicate
                  ? 'Blocked (Duplicate Record Found)'
                  : isGroup
                  ? editingVisa
                    ? 'Update Group Visa Record'
                    : `Save Group Visa (${groupApplicants.length} Applicants)`
                  : editingVisa
                  ? 'Update Visa Record'
                  : 'Save Visa Entry'}
              </span>
            </button>
          </div>

        </form>

      </div>

      {showBulkPasteModal && (
        <BulkPasteVisaModal
          isOpen={showBulkPasteModal}
          onClose={() => setShowBulkPasteModal(false)}
          defaultNationality={nationality || 'SRI LANKAN'}
          onApplyApplicants={(parsed) => {
            setGroupApplicants(parsed);
          }}
        />
      )}
    </div>
  );
};

