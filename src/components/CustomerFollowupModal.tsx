import React, { useEffect, useMemo, useState } from 'react';
import {
  BranchOffice,
  CustomerFollowup,
  CustomerInterestedService,
  CustomerLeadPriority,
  CustomerLeadStage,
  CustomerType,
  UserAccount,
} from '../types';
import { X, Save, UserPlus, Phone, Mail, Calendar, Building2, User, Send } from 'lucide-react';
import { NationalitySelect } from './NationalitySelect';

interface CustomerFollowupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (customer: CustomerFollowup) => Promise<void> | void;
  editingCustomer?: CustomerFollowup | null;
  defaultBranch?: BranchOffice;
  currentUser: UserAccount;
  allUsers?: UserAccount[];
}

const LEAD_SOURCES = [
  'WhatsApp',
  'Walk-in',
  'Phone Call',
  'Referral',
  'Social Media',
  'Existing Client',
  'Corporate / Agency',
  'Website / Inquiry',
] as const;

const INTERESTED_SERVICES: CustomerInterestedService[] = [
  'Visa',
  'Air Ticket',
  'Visa & Ticket',
  'Tour Package',
  'Corporate Account',
  'Other',
];

const LEAD_STAGES: CustomerLeadStage[] = [
  'New Lead',
  'Pending to Send',
  'Contacted',
  'Quote Sent',
  'Negotiation',
  'Follow-Up Due',
  'Converted',
  'Lost',
];

const PENDING_SEND_PRESETS = [
  'Quotation',
  'E-Visa Copy',
  'Air Ticket',
  'Tour Itinerary',
  'Invoice / Payment Link',
  'Passport / Docs',
] as const;

const PRIORITIES: CustomerLeadPriority[] = ['Hot', 'Warm', 'Cold'];

function toTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const CustomerFollowupModal: React.FC<CustomerFollowupModalProps> = ({
  isOpen,
  onClose,
  onSave,
  editingCustomer,
  defaultBranch = 'Negombo',
  currentUser,
  allUsers = [],
}) => {
  const assignableUsers = useMemo(() => {
    const active = allUsers.filter((u) => u.status === 'Active');
    if (!active.some((u) => u.uid === currentUser.uid)) {
      return [currentUser, ...active];
    }
    return active.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [allUsers, currentUser]);

  const [fullName, setFullName] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('Customer');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [nationality, setNationality] = useState('SRI LANKAN');
  const [branch, setBranch] = useState<BranchOffice>(defaultBranch);
  const [interestedService, setInterestedService] = useState<CustomerInterestedService>('Visa');
  const [serviceDetails, setServiceDetails] = useState('');
  const [leadSource, setLeadSource] = useState<string>('WhatsApp');
  const [stage, setStage] = useState<CustomerLeadStage>('New Lead');
  const [priority, setPriority] = useState<CustomerLeadPriority>('Warm');
  const [pendingToSend, setPendingToSend] = useState(false);
  const [pendingSendItem, setPendingSendItem] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [currency, setCurrency] = useState(defaultBranch === 'Dubai' ? 'AED' : 'LKR');
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [lastContactedAt, setLastContactedAt] = useState('');
  const [assignedUserId, setAssignedUserId] = useState(currentUser.uid);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setIsSubmitting(false);

    if (editingCustomer) {
      setFullName(editingCustomer.fullName || '');
      setCustomerType(editingCustomer.customerType || 'Customer');
      setCompanyName(editingCustomer.companyName || '');
      setPhone(editingCustomer.phone || '');
      setWhatsapp(editingCustomer.whatsapp || '');
      setEmail(editingCustomer.email || '');
      setNationality(editingCustomer.nationality || 'SRI LANKAN');
      setBranch(editingCustomer.branch || defaultBranch);
      setInterestedService(editingCustomer.interestedService || 'Visa');
      setServiceDetails(editingCustomer.serviceDetails || '');
      setLeadSource(editingCustomer.leadSource || 'WhatsApp');
      setStage(editingCustomer.stage || 'New Lead');
      setPriority(editingCustomer.priority || 'Warm');
      setPendingToSend(Boolean(editingCustomer.pendingToSend || editingCustomer.stage === 'Pending to Send'));
      setPendingSendItem(editingCustomer.pendingSendItem || '');
      setEstimatedValue(
        editingCustomer.estimatedValue !== undefined ? String(editingCustomer.estimatedValue) : ''
      );
      setCurrency(editingCustomer.currency || (editingCustomer.branch === 'Dubai' ? 'AED' : 'LKR'));
      setNextFollowupDate(editingCustomer.nextFollowupDate || '');
      setLastContactedAt(editingCustomer.lastContactedAt || '');
      setAssignedUserId(editingCustomer.assignedUserId || '');
      setNotes(editingCustomer.notes || '');
    } else {
      setFullName('');
      setCustomerType('Customer');
      setCompanyName('');
      setPhone('');
      setWhatsapp('');
      setEmail('');
      setNationality('SRI LANKAN');
      setBranch(defaultBranch);
      setInterestedService('Visa');
      setServiceDetails('');
      setLeadSource('WhatsApp');
      setStage('New Lead');
      setPriority('Warm');
      setPendingToSend(false);
      setPendingSendItem('');
      setEstimatedValue('');
      setCurrency(defaultBranch === 'Dubai' ? 'AED' : 'LKR');
      setNextFollowupDate(toTodayIso());
      setLastContactedAt(toTodayIso());
      setAssignedUserId(currentUser.uid);
      setNotes('');
    }
  }, [isOpen, editingCustomer, defaultBranch, currentUser.uid]);

  if (!isOpen) return null;

  const handleBranchChange = (newBranch: BranchOffice) => {
    setBranch(newBranch);
    if (!editingCustomer) {
      setCurrency(newBranch === 'Dubai' ? 'AED' : 'LKR');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('Customer or contact full name is required.');
      return;
    }
    if (!phone.trim()) {
      setError('Phone / contact number is required.');
      return;
    }

    const parsedValue = estimatedValue.trim() ? parseFloat(estimatedValue) : undefined;
    if (parsedValue !== undefined && (isNaN(parsedValue) || parsedValue < 0)) {
      setError('Estimated deal value must be 0 or greater.');
      return;
    }

    const assignedUser = assignableUsers.find((u) => u.uid === assignedUserId);
    const nowIso = new Date().toISOString();

    const record: CustomerFollowup = {
      id: editingCustomer?.id || `cust-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      fullName: fullName.trim().slice(0, 120),
      ...(companyName.trim() ? { companyName: companyName.trim().slice(0, 120) } : {}),
      customerType,
      phone: phone.trim().slice(0, 40),
      ...(whatsapp.trim() ? { whatsapp: whatsapp.trim().slice(0, 40) } : {}),
      ...(email.trim() ? { email: email.trim().slice(0, 254) } : {}),
      ...(nationality.trim() ? { nationality: nationality.trim().slice(0, 80) } : {}),
      branch,
      interestedService,
      ...(serviceDetails.trim() ? { serviceDetails: serviceDetails.trim().slice(0, 300) } : {}),
      ...(leadSource.trim() ? { leadSource: leadSource.trim().slice(0, 80) } : {}),
      stage,
      priority,
      pendingToSend: pendingToSend || stage === 'Pending to Send',
      ...((pendingToSend || stage === 'Pending to Send') && pendingSendItem.trim()
        ? { pendingSendItem: pendingSendItem.trim().slice(0, 160) }
        : {}),
      ...(parsedValue !== undefined ? { estimatedValue: Math.round(parsedValue * 100) / 100 } : {}),
      currency: currency.trim() || (branch === 'Dubai' ? 'AED' : 'LKR'),
      ...(nextFollowupDate.trim() ? { nextFollowupDate: nextFollowupDate.trim() } : {}),
      ...(lastContactedAt.trim() ? { lastContactedAt: lastContactedAt.trim() } : {}),
      ...(assignedUser ? { assignedUserId: assignedUser.uid, assignedUserName: assignedUser.displayName } : {}),
      ...(notes.trim() ? { notes: notes.trim().slice(0, 2000) } : {}),
      ...(editingCustomer?.followupLogs ? { followupLogs: editingCustomer.followupLogs } : {}),
      ...(editingCustomer?.linkedVisaId ? { linkedVisaId: editingCustomer.linkedVisaId } : {}),
      ...(editingCustomer?.linkedTicketId ? { linkedTicketId: editingCustomer.linkedTicketId } : {}),
      createdAt: editingCustomer?.createdAt || nowIso,
      updatedAt: nowIso,
      createdBy: editingCustomer?.createdBy || currentUser.uid,
    };

    setIsSubmitting(true);
    try {
      await onSave(record);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Unable to save customer follow-up record.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-2xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {editingCustomer ? 'Edit Customer Follow-up' : 'Add Customer to Follow-up Database'}
              </h2>
              <p className="text-[11px] text-slate-500">
                Track inquiries, quotes, WhatsApp/call reminders, and sales pipeline conversion
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4 text-xs">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 font-medium">
              {error}
            </div>
          )}

          {/* Branch & Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Branch Office *</label>
              <div className="grid grid-cols-2 gap-2">
                {(['Negombo', 'Dubai'] as BranchOffice[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => handleBranchChange(b)}
                    className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      branch === b
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {b === 'Dubai' ? '🇦🇪 Dubai (AED)' : '🇱🇰 Negombo (LKR)'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Customer Category *</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCustomerType('Customer')}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    customerType === 'Customer'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Direct Customer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerType('Agency')}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    customerType === 'Agency'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>B2B Agency</span>
                </button>
              </div>
            </div>
          </div>

          {/* Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {customerType === 'Agency' ? 'Contact Person Name *' : 'Customer Full Name *'}
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Mohamed Ashfaq"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {customerType === 'Agency' ? 'Agency / Company Name' : 'Company / Group (Optional)'}
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder={customerType === 'Agency' ? 'e.g. Royal Horizon Travels' : 'e.g. Family / Corporate Group'}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Contact */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Phone className="w-3 h-3 text-slate-400" />
                <span>Phone Number *</span>
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+971 50 123 4567"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-slate-700">WhatsApp</label>
                {phone && whatsapp !== phone && (
                  <button
                    type="button"
                    onClick={() => setWhatsapp(phone)}
                    className="text-[10px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Same as phone
                  </button>
                )}
              </div>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+971 50 123 4567"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Mail className="w-3 h-3 text-slate-400" />
                <span>Email Address</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@example.com"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Nationality & Lead Source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nationality</label>
              <NationalitySelect value={nationality} onChange={setNationality} />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Lead Source</label>
              <select
                value={leadSource}
                onChange={(e) => setLeadSource(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
              >
                {LEAD_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Sales Pipeline Details */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Sales Opportunity &amp; Follow-up Schedule
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Interested Service</label>
                <select
                  value={interestedService}
                  onChange={(e) => setInterestedService(e.target.value as CustomerInterestedService)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  {INTERESTED_SERVICES.map((srv) => (
                    <option key={srv} value={srv}>
                      {srv}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pipeline Stage</label>
                <select
                  value={stage}
                  onChange={(e) => {
                    const next = e.target.value as CustomerLeadStage;
                    setStage(next);
                    if (next === 'Pending to Send') {
                      setPendingToSend(true);
                    } else if (next === 'Quote Sent' || next === 'Converted' || next === 'Lost') {
                      setPendingToSend(false);
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  {LEAD_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as CustomerLeadPriority)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  {PRIORITIES.map((pr) => (
                    <option key={pr} value={pr}>
                      {pr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Requirement / Route / Visa Details
                </label>
                <input
                  type="text"
                  value={serviceDetails}
                  onChange={(e) => setServiceDetails(e.target.value)}
                  placeholder="e.g. 2x 60 Days UAE Visa + CMB-DXB Round Trip next week"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Estimated Deal Value</label>
                <div className="flex">
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="px-2 py-2 border border-r-0 border-slate-300 rounded-l-lg bg-slate-100 font-semibold text-slate-700 focus:outline-none"
                  >
                    <option value="AED">AED</option>
                    <option value="LKR">LKR</option>
                    <option value="USD">USD</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={estimatedValue}
                    onChange={(e) => setEstimatedValue(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-r-lg bg-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-slate-400" />
                  <span>Next Follow-Up Date</span>
                </label>
                <input
                  type="date"
                  value={nextFollowupDate}
                  onChange={(e) => setNextFollowupDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Last Contacted</label>
                <input
                  type="date"
                  value={lastContactedAt}
                  onChange={(e) => setLastContactedAt(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Assigned Salesperson</label>
                <select
                  value={assignedUserId}
                  onChange={(e) => setAssignedUserId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  <option value="">Unassigned</option>
                  {assignableUsers.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Pending to Send Toggle & Item */}
            <div
              className={`p-3 rounded-lg border transition-colors ${
                pendingToSend || stage === 'Pending to Send'
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2 font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={pendingToSend || stage === 'Pending to Send'}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setPendingToSend(checked);
                      if (!checked && stage === 'Pending to Send') {
                        setStage('Quote Sent');
                      }
                    }}
                    className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <Send className="w-3.5 h-3.5 text-amber-600" />
                  <span>Pending to Send to Customer (Alerts User &amp; Admin Dashboards)</span>
                </span>
              </label>

              {(pendingToSend || stage === 'Pending to Send') && (
                <div className="mt-2.5 space-y-2">
                  <input
                    type="text"
                    value={pendingSendItem}
                    onChange={(e) => setPendingSendItem(e.target.value)}
                    placeholder="What needs to be sent? e.g. 60 Days Visa Quote, E-Visa Copy, Air Ticket..."
                    className="w-full px-3 py-1.5 border border-amber-300 rounded-lg bg-white text-xs focus:outline-none focus:border-amber-500"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PENDING_SEND_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPendingSendItem(preset)}
                        className={`px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer ${
                          pendingSendItem === preset
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/60'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Sales Notes &amp; Remarks</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Quote shared, passport pending, preferred travel dates, pricing feedback..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 resize-y"
            />
          </div>

          {/* Footer */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Saving...' : editingCustomer ? 'Save Changes' : 'Save Customer'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
