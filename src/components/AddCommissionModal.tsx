import React, { useState, useEffect, useMemo } from 'react';
import {
  SalesCommission,
  UserAccount,
  TicketFollowup,
  VisaFollowup,
  BranchOffice,
  CommissionBasis,
  CommissionStatus,
  CommissionSourceType,
} from '../types';
import { calculateCommissionAmount } from '../lib/firestoreService';
import { X, Percent, DollarSign, Calendar, User, Plane, FileText, Save, Sparkles } from 'lucide-react';

interface AddCommissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAccount;
  users: UserAccount[];
  tickets: TicketFollowup[];
  visas: VisaFollowup[];
  preselectedUserId?: string | null;
  editingCommission?: SalesCommission | null;
  defaultBranch?: BranchOffice;
  onSaveCommission: (commission: SalesCommission) => Promise<void> | void;
}

export const AddCommissionModal: React.FC<AddCommissionModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  users,
  tickets,
  visas,
  preselectedUserId,
  editingCommission,
  defaultBranch = 'Negombo',
  onSaveCommission,
}) => {
  const activeUsers = useMemo(() => {
    const list = users.filter((u) => u.status === 'Active');
    if (list.length === 0) return [currentUser];
    if (!list.some((u) => u.uid === currentUser.uid)) {
      return [currentUser, ...list];
    }
    return list.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [users, currentUser]);

  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [branch, setBranch] = useState<BranchOffice>(defaultBranch);
  const [sourceType, setSourceType] = useState<CommissionSourceType>('manual');
  const [sourceId, setSourceId] = useState<string>('');
  const [reference, setReference] = useState<string>('');
  const [customer, setCustomer] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [saleAmount, setSaleAmount] = useState<string>('');
  const [profitAmount, setProfitAmount] = useState<string>('');
  const [commissionBasis, setCommissionBasis] = useState<CommissionBasis>('profit_percent');
  const [commissionRate, setCommissionRate] = useState<string>('');
  const [commissionAmount, setCommissionAmount] = useState<string>('');
  const [currency, setCurrency] = useState<string>(defaultBranch === 'Dubai' ? 'AED' : 'LKR');
  const [status, setStatus] = useState<CommissionStatus>('Approved');
  const [date, setDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedUser = useMemo(
    () => activeUsers.find((u) => u.uid === selectedUserId) || activeUsers[0],
    [activeUsers, selectedUserId]
  );

  // Initialize form state when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);

    if (editingCommission) {
      setSelectedUserId(editingCommission.userId);
      setBranch(editingCommission.branch);
      setSourceType(editingCommission.sourceType);
      setSourceId(editingCommission.sourceId || '');
      setReference(editingCommission.reference || '');
      setCustomer(editingCommission.customer || '');
      setDescription(editingCommission.description || '');
      setSaleAmount(editingCommission.saleAmount !== undefined ? String(editingCommission.saleAmount) : '');
      setProfitAmount(editingCommission.profitAmount !== undefined ? String(editingCommission.profitAmount) : '');
      setCommissionBasis(editingCommission.commissionBasis || 'fixed');
      setCommissionRate(editingCommission.commissionRate !== undefined ? String(editingCommission.commissionRate) : '');
      setCommissionAmount(String(editingCommission.commissionAmount));
      setCurrency(editingCommission.currency || 'AED');
      setStatus(editingCommission.status);
      setDate(editingCommission.date || new Date().toISOString().split('T')[0]);
      setNotes(editingCommission.notes || '');
      return;
    }

    const initialUser =
      (preselectedUserId && activeUsers.find((u) => u.uid === preselectedUserId)) ||
      activeUsers[0];

    const userBranch: BranchOffice =
      initialUser?.branchAccess === 'Dubai'
        ? 'Dubai'
        : initialUser?.branchAccess === 'Negombo'
        ? 'Negombo'
        : defaultBranch;

    setSelectedUserId(initialUser?.uid || currentUser.uid);
    setBranch(userBranch);
    setSourceType('manual');
    setSourceId('');
    setReference('');
    setCustomer('');
    setDescription('');
    setSaleAmount('');
    setProfitAmount('');

    const defaultBasis: CommissionBasis =
      initialUser?.commissionBasis && initialUser.commissionBasis !== 'none'
        ? initialUser.commissionBasis
        : 'profit_percent';
    const defaultRate = initialUser?.commissionRate ? String(initialUser.commissionRate) : '';

    setCommissionBasis(defaultBasis);
    setCommissionRate(defaultRate);
    setCommissionAmount(
      defaultBasis === 'fixed' && initialUser?.commissionRate
        ? String(initialUser.commissionRate)
        : ''
    );
    setCurrency(
      initialUser?.commissionCurrency || (userBranch === 'Dubai' ? 'AED' : 'LKR')
    );
    setStatus(currentUser.role === 'Admin' ? 'Approved' : 'Pending');
    setDate(new Date().toISOString().split('T')[0]);
    setNotes('');
  }, [isOpen, editingCommission, preselectedUserId, activeUsers, currentUser, defaultBranch]);

  // Apply user default commission profile when user changes in Create mode
  const handleSelectUser = (uid: string) => {
    setSelectedUserId(uid);
    const u = activeUsers.find((usr) => usr.uid === uid);
    if (!u || editingCommission) return;

    const uBranch: BranchOffice =
      u.branchAccess === 'Dubai' ? 'Dubai' : u.branchAccess === 'Negombo' ? 'Negombo' : branch;
    setBranch(uBranch);

    const basis: CommissionBasis =
      u.commissionBasis && u.commissionBasis !== 'none' ? u.commissionBasis : 'profit_percent';
    const rateNum = u.commissionRate || 0;
    setCommissionBasis(basis);
    setCommissionRate(rateNum > 0 ? String(rateNum) : '');

    if (u.commissionCurrency) {
      setCurrency(u.commissionCurrency);
    } else if (sourceType === 'manual') {
      setCurrency(uBranch === 'Dubai' ? 'AED' : 'LKR');
    }

    if (rateNum > 0) {
      const calc = calculateCommissionAmount(
        basis,
        rateNum,
        parseFloat(saleAmount) || 0,
        parseFloat(profitAmount) || 0
      );
      if (calc > 0) setCommissionAmount(String(calc));
    }
  };

  // Recalculate when basis/rate/amounts change via helper button or live input
  const recomputeCommission = (
    nextBasis: CommissionBasis,
    nextRateStr: string,
    nextSaleStr: string,
    nextProfitStr: string
  ) => {
    const rateNum = parseFloat(nextRateStr) || 0;
    const saleNum = parseFloat(nextSaleStr) || 0;
    const profitNum = parseFloat(nextProfitStr) || 0;
    if (nextBasis !== 'none' && rateNum > 0) {
      const amt = calculateCommissionAmount(nextBasis, rateNum, saleNum, profitNum);
      setCommissionAmount(String(amt));
    }
  };

  // Auto-fill from linked Ticket
  const handleSelectLinkedTicket = (ticketId: string) => {
    setSourceId(ticketId);
    const t = tickets.find((item) => item.id === ticketId);
    if (!t) return;

    const sell = t.sellingPrice !== undefined ? Number(t.sellingPrice) : Number(t.totalRefundable) || 0;
    const cost = Number(t.costPrice) || 0;
    const profit = t.profit !== undefined ? Number(t.profit) : sell - cost;
    const lead = t.travelers?.[0]?.name || t.groupName || t.customer || 'Passenger';
    const route =
      t.departureLocation && t.arrivalLocation
        ? `${t.departureLocation} → ${t.arrivalLocation}`
        : t.airline || 'Air Ticket';

    setBranch(t.branch === 'Dubai' ? 'Dubai' : 'Negombo');
    setCurrency(t.currency || (t.branch === 'Dubai' ? 'AED' : 'LKR'));
    setReference(t.pnr || (t.tickets?.[0] ?? t.id));
    setCustomer(t.customer || 'Direct Customer');
    setDescription(`Air Ticket · ${lead} (${route})`);
    setSaleAmount(String(sell));
    setProfitAmount(String(profit));

    const rateNum = parseFloat(commissionRate) || 0;
    if (commissionBasis !== 'none' && rateNum > 0) {
      const amt = calculateCommissionAmount(commissionBasis, rateNum, sell, profit);
      setCommissionAmount(String(amt));
    }
  };

  // Auto-fill from linked Visa
  const handleSelectLinkedVisa = (visaId: string) => {
    setSourceId(visaId);
    const v = visas.find((item) => item.id === visaId);
    if (!v) return;

    const paxCount = v.isGroup && v.groupSize ? v.groupSize : 1;
    const sell = (Number(v.sellingPrice) || 0) * (v.isGroup && v.pricingMode === 'per_pax' ? paxCount : 1);
    const cost = (Number(v.purchasingPrice) || 0) * (v.isGroup && v.pricingMode === 'per_pax' ? paxCount : 1);
    const profit = sell - cost;
    const fullName = `${v.firstName || ''} ${v.lastName || ''}`.trim() || v.groupName || 'Applicant';

    setBranch(v.branch === 'Dubai' ? 'Dubai' : 'Negombo');
    setCurrency(v.currency || (v.branch === 'Dubai' ? 'AED' : 'LKR'));
    setReference(v.passportNo || v.icpFileNo || v.id);
    setCustomer(v.customer || 'Direct Customer');
    setDescription(
      v.isGroup
        ? `Group Visa (${paxCount} pax) · ${v.groupName || fullName} · ${v.visaCategory}`
        : `Visa · ${fullName} · ${v.visaCategory}`
    );
    setSaleAmount(String(sell));
    setProfitAmount(String(profit));

    const rateNum = parseFloat(commissionRate) || 0;
    if (commissionBasis !== 'none' && rateNum > 0) {
      const amt = calculateCommissionAmount(commissionBasis, rateNum, sell, profit);
      setCommissionAmount(String(amt));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedUser) {
      setErrorMsg('Please select a user.');
      return;
    }
    const parsedCommission = parseFloat(commissionAmount);
    if (isNaN(parsedCommission) || parsedCommission < 0) {
      setErrorMsg('Please enter a valid commission amount (0 or higher).');
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Please enter a brief description for this sales commission.');
      return;
    }

    const now = new Date().toISOString();
    const record: SalesCommission = {
      id: editingCommission?.id || `comm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: selectedUser.uid,
      userEmail: selectedUser.email,
      userName: selectedUser.displayName,
      branch,
      sourceType,
      ...(sourceId.trim() ? { sourceId: sourceId.trim().slice(0, 128) } : {}),
      ...(reference.trim() ? { reference: reference.trim().slice(0, 120) } : {}),
      ...(customer.trim() ? { customer: customer.trim().slice(0, 200) } : {}),
      description: description.trim().slice(0, 300),
      ...(saleAmount !== '' && !isNaN(parseFloat(saleAmount)) ? { saleAmount: parseFloat(saleAmount) } : {}),
      ...(profitAmount !== '' && !isNaN(parseFloat(profitAmount)) ? { profitAmount: parseFloat(profitAmount) } : {}),
      commissionBasis,
      ...(commissionRate !== '' && !isNaN(parseFloat(commissionRate)) ? { commissionRate: parseFloat(commissionRate) } : {}),
      commissionAmount: Math.round(parsedCommission * 100) / 100,
      currency: currency.trim() || 'AED',
      status: currentUser.role === 'Admin' ? status : 'Pending',
      date: date || new Date().toISOString().split('T')[0],
      ...(notes.trim() ? { notes: notes.trim().slice(0, 1000) } : {}),
      createdAt: editingCommission?.createdAt || now,
      updatedAt: now,
      createdBy: editingCommission?.createdBy || currentUser.uid,
    };

    setIsSaving(true);
    try {
      await onSaveCommission(record);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save sales commission.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto">
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg border border-emerald-500/30">
              <Percent className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {editingCommission ? 'Edit Sales Commission' : 'Add Sales Commission to User'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Assign commission from a Visa, Air Ticket, or direct sales bonus
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg font-medium">
              {errorMsg}
            </div>
          )}

          {/* User & Branch */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Sales User / Staff Member *
              </label>
              <div className="relative">
                <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <select
                  value={selectedUserId}
                  disabled={currentUser.role !== 'Admin'}
                  onChange={(e) => handleSelectUser(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer disabled:bg-slate-50"
                >
                  {activeUsers.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.role} · {u.branchAccess})
                      {u.commissionRate && u.commissionBasis && u.commissionBasis !== 'none'
                        ? ` · Default ${u.commissionRate}${u.commissionBasis === 'fixed' ? ` ${u.commissionCurrency || ''}` : '%'}`
                        : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Branch *</label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value as BranchOffice)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
              >
                <option value="Dubai">Dubai (AED)</option>
                <option value="Negombo">Negombo (LKR)</option>
              </select>
            </div>
          </div>

          {/* Source Type Selector */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-700">Commission Source</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSourceType('manual');
                  setSourceId('');
                }}
                className={`py-2 px-3 rounded-lg font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  sourceType === 'manual'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Manual / Bonus</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceType('visa')}
                className={`py-2 px-3 rounded-lg font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  sourceType === 'visa'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>From Visa</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceType('ticket')}
                className={`py-2 px-3 rounded-lg font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  sourceType === 'ticket'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Plane className="w-3.5 h-3.5" />
                <span>From Ticket</span>
              </button>
            </div>

            {sourceType === 'visa' && (
              <select
                value={sourceId}
                onChange={(e) => handleSelectLinkedVisa(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-medium focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
              >
                <option value="">— Select a Visa Application to auto-fill —</option>
                {visas.slice(0, 60).map((v) => {
                  const name = `${v.firstName || ''} ${v.lastName || ''}`.trim() || v.groupName || 'Visa';
                  return (
                    <option key={v.id} value={v.id}>
                      {name} · {v.passportNo} · {v.visaCategory} ({v.currency || 'AED'} {Number(v.sellingPrice || 0).toLocaleString()})
                    </option>
                  );
                })}
              </select>
            )}

            {sourceType === 'ticket' && (
              <select
                value={sourceId}
                onChange={(e) => handleSelectLinkedTicket(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-medium focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
              >
                <option value="">— Select an Air Ticket to auto-fill —</option>
                {tickets.slice(0, 60).map((t) => {
                  const lead = t.travelers?.[0]?.name || t.groupName || t.customer || 'Passenger';
                  const sell = t.sellingPrice !== undefined ? t.sellingPrice : t.totalRefundable || 0;
                  return (
                    <option key={t.id} value={t.id}>
                      {lead} · PNR {t.pnr || 'N/A'} · {t.airline} ({t.currency || 'LKR'} {Number(sell).toLocaleString()})
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          {/* Description, Reference, Customer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Sale / Commission Description *
              </label>
              <input
                type="text"
                required
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. 60 Days UAE Visa Sale · Dubai Group Booking"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Reference (PNR / Passport / Ref)
              </label>
              <input
                type="text"
                maxLength={120}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. PNR 6BHYAW or PPT N123456"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Customer / Agency</label>
              <input
                type="text"
                maxLength={200}
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="e.g. Seagull Global or Direct Customer"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Financial Calculation Panel */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                <span>Commission Calculation</span>
              </span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="px-2 py-1 bg-white border border-slate-300 rounded-md font-bold text-slate-800 cursor-pointer"
              >
                <option value="AED">AED</option>
                <option value="LKR">LKR</option>
                <option value="USD">USD</option>
                <option value="SAR">SAR</option>
                <option value="EUR">EUR</option>
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sale Price
                </label>
                <input
                  type="number"
                  step="any"
                  value={saleAmount}
                  onChange={(e) => {
                    setSaleAmount(e.target.value);
                    recomputeCommission(commissionBasis, commissionRate, e.target.value, profitAmount);
                  }}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Net Profit
                </label>
                <input
                  type="number"
                  step="any"
                  value={profitAmount}
                  onChange={(e) => {
                    setProfitAmount(e.target.value);
                    recomputeCommission(commissionBasis, commissionRate, saleAmount, e.target.value);
                  }}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Commission Basis
                </label>
                <select
                  value={commissionBasis}
                  onChange={(e) => {
                    const nextBasis = e.target.value as CommissionBasis;
                    setCommissionBasis(nextBasis);
                    recomputeCommission(nextBasis, commissionRate, saleAmount, profitAmount);
                  }}
                  className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 cursor-pointer"
                >
                  <option value="profit_percent">% of Net Profit</option>
                  <option value="sales_percent">% of Sale Price</option>
                  <option value="fixed">Fixed Amount</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {commissionBasis === 'fixed' ? `Fixed (${currency})` : 'Commission (%)'}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={commissionRate}
                    onChange={(e) => {
                      setCommissionRate(e.target.value);
                      recomputeCommission(commissionBasis, e.target.value, saleAmount, profitAmount);
                    }}
                    placeholder={commissionBasis === 'fixed' ? 'e.g. 50' : 'e.g. 10'}
                    className={`w-full py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-slate-900 tabular-nums ${
                      commissionBasis !== 'fixed' ? 'pl-2.5 pr-6' : 'px-2.5'
                    }`}
                  />
                  {commissionBasis !== 'fixed' && (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                      %
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Commission Amount ({currency}) *
                  {commissionBasis !== 'fixed' && commissionRate && parseFloat(commissionRate) > 0 && (
                    <span className="ml-1 text-[10px] font-semibold text-emerald-700">
                      ({commissionRate}% of {commissionBasis === 'profit_percent' ? 'Profit' : 'Sale'})
                    </span>
                  )}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={commissionAmount}
                  onChange={(e) => setCommissionAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 bg-white border-2 border-emerald-500 rounded-lg font-mono font-bold text-emerald-700 text-sm tabular-nums focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Date *</label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-2 bg-white border border-slate-300 rounded-lg font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payout Status</label>
                <select
                  value={status}
                  disabled={currentUser.role !== 'Admin'}
                  onChange={(e) => setStatus(e.target.value as CommissionStatus)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 cursor-pointer disabled:bg-slate-100"
                >
                  <option value="Pending">Pending Approval</option>
                  <option value="Approved">Approved</option>
                  <option value="Paid">Paid Out</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Notes (Optional)</label>
            <input
              type="text"
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any payout notes or booking remarks..."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : editingCommission ? 'Update Commission' : 'Save Commission'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
