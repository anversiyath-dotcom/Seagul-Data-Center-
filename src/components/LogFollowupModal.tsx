import React, { useEffect, useState } from 'react';
import {
  CustomerFollowup,
  CustomerFollowupChannel,
  CustomerFollowupLog,
  CustomerLeadPriority,
  CustomerLeadStage,
  UserAccount,
} from '../types';
import { X, MessageSquarePlus, Clock, Phone, MessageCircle, Mail, Calendar, Send } from 'lucide-react';

interface LogFollowupModalProps {
  customer: CustomerFollowup | null;
  onClose: () => void;
  onSaveUpdate: (updatedCustomer: CustomerFollowup) => Promise<void> | void;
  currentUser: UserAccount;
}

const CHANNELS: CustomerFollowupChannel[] = [
  'WhatsApp',
  'Phone Call',
  'Email',
  'Walk-in',
  'Meeting',
  'Note',
];

const STAGES: CustomerLeadStage[] = [
  'New Lead',
  'Pending to Send',
  'Contacted',
  'Quote Sent',
  'Negotiation',
  'Follow-Up Due',
  'Converted',
  'Lost',
];

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getTodayIso(): string {
  return addDaysIso(0);
}

export const LogFollowupModal: React.FC<LogFollowupModalProps> = ({
  customer,
  onClose,
  onSaveUpdate,
  currentUser,
}) => {
  const [channel, setChannel] = useState<CustomerFollowupChannel>('WhatsApp');
  const [summary, setSummary] = useState('');
  const [outcome, setOutcome] = useState('');
  const [stage, setStage] = useState<CustomerLeadStage>('Contacted');
  const [priority, setPriority] = useState<CustomerLeadPriority>('Warm');
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [pendingToSend, setPendingToSend] = useState(false);
  const [pendingSendItem, setPendingSendItem] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!customer) return;
    setChannel('WhatsApp');
    setSummary('');
    setOutcome('');
    setStage(customer.stage === 'New Lead' ? 'Contacted' : customer.stage);
    setPriority(customer.priority);
    setPendingToSend(Boolean(customer.pendingToSend || customer.stage === 'Pending to Send'));
    setPendingSendItem(customer.pendingSendItem || '');
    setNextFollowupDate(customer.nextFollowupDate || addDaysIso(2));
    setError(null);
    setIsSaving(false);
  }, [customer]);

  if (!customer) return null;

  const cleanWa = (customer.whatsapp || customer.phone || '').replace(/[^0-9]/g, '');
  const logs = [...(customer.followupLogs || [])].sort((a, b) => b.date.localeCompare(a.date));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim()) {
      setError('Please enter a brief note about this follow-up.');
      return;
    }

    const now = new Date();
    const dateStamp = `${getTodayIso()} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    const newLog: CustomerFollowupLog = {
      id: `log-${Date.now()}`,
      date: dateStamp,
      channel,
      summary: summary.trim().slice(0, 500),
      ...(outcome.trim() ? { outcome: outcome.trim().slice(0, 200) } : {}),
      ...(nextFollowupDate.trim() ? { nextFollowupDate: nextFollowupDate.trim() } : {}),
      byUserId: currentUser.uid,
      byUserName: currentUser.displayName,
    };

    const isPending = pendingToSend || stage === 'Pending to Send';
    const updatedLogs = [newLog, ...(customer.followupLogs || [])].slice(0, 100);
    const updated: CustomerFollowup = {
      ...customer,
      stage,
      priority,
      pendingToSend: isPending,
      ...(isPending && pendingSendItem.trim() ? { pendingSendItem: pendingSendItem.trim().slice(0, 160) } : {}),
      lastContactedAt: getTodayIso(),
      ...(nextFollowupDate.trim() ? { nextFollowupDate: nextFollowupDate.trim() } : {}),
      followupLogs: updatedLogs,
      updatedAt: now.toISOString(),
    };
    if (!isPending) {
      delete updated.pendingSendItem;
    }
    if (!nextFollowupDate.trim()) {
      delete updated.nextFollowupDate;
    }

    setIsSaving(true);
    setError(null);
    try {
      await onSaveUpdate(updated);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Unable to log follow-up.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-2xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 truncate">
              Follow-up History &amp; Log · {customer.fullName}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
              {customer.companyName && <span>{customer.companyName}</span>}
              {customer.companyName && <span>·</span>}
              <span className="font-mono">{customer.phone}</span>
              <span>·</span>
              <span>{customer.interestedService}</span>
              {customer.serviceDetails && (
                <>
                  <span>·</span>
                  <span className="truncate max-w-xs">{customer.serviceDetails}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {cleanWa.length >= 7 && (
              <a
                href={`https://wa.me/${cleanWa}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold rounded-lg whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            )}
            <a
              href={`tel:${customer.phone}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold rounded-lg whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Call</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5 space-y-5 text-xs">
          {/* New Log Form */}
          <form onSubmit={handleSubmit} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <MessageSquarePlus className="w-4 h-4 text-blue-600" />
                <span>Log New Follow-up Activity</span>
              </div>
              <span className="text-[11px] text-slate-500">By {currentUser.displayName}</span>
            </div>

            {error && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 font-medium">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {CHANNELS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                    channel === ch
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Conversation Summary / Action Taken *
              </label>
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="e.g. Sent AED 650 quote for 60 days visa via WhatsApp. Client reviewing with family."
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Update Stage</label>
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
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  {STAGES.map((st) => (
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
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-500"
                >
                  <option value="Hot">Hot</option>
                  <option value="Warm">Warm</option>
                  <option value="Cold">Cold</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-slate-400" />
                  <span>Next Follow-Up</span>
                </label>
                <input
                  type="date"
                  value={nextFollowupDate}
                  onChange={(e) => setNextFollowupDate(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-mono focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-2">
              <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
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
                  className="w-3.5 h-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <Send className="w-3 h-3 text-amber-600" />
                <span>Pending to Send to Customer (Show on User &amp; Admin Dashboards)</span>
              </label>
              {(pendingToSend || stage === 'Pending to Send') && (
                <input
                  type="text"
                  value={pendingSendItem}
                  onChange={(e) => setPendingSendItem(e.target.value)}
                  placeholder="Item pending to send (e.g. Quote, E-Visa Copy, Air Ticket)..."
                  className="w-full px-2.5 py-1.5 border border-amber-300 rounded-md bg-amber-50/40 text-xs focus:outline-none focus:border-amber-500"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-500">Quick schedule:</span>
                <button
                  type="button"
                  onClick={() => setNextFollowupDate(addDaysIso(1))}
                  className="px-2 py-0.5 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => setNextFollowupDate(addDaysIso(3))}
                  className="px-2 py-0.5 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  +3 Days
                </button>
                <button
                  type="button"
                  onClick={() => setNextFollowupDate(addDaysIso(7))}
                  className="px-2 py-0.5 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  +1 Week
                </button>
                <button
                  type="button"
                  onClick={() => setNextFollowupDate('')}
                  className="px-2 py-0.5 bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  Clear date
                </button>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {isSaving ? 'Saving Log...' : 'Save Follow-up Log'}
              </button>
            </div>
          </form>

          {/* Chronological Timeline */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>Previous Follow-ups ({logs.length})</span>
              </h3>
              {customer.email && (
                <a
                  href={`mailto:${customer.email}`}
                  className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline"
                >
                  <Mail className="w-3 h-3" />
                  <span>{customer.email}</span>
                </a>
              )}
            </div>

            {logs.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-slate-200 rounded-xl text-slate-500">
                No follow-up calls or messages logged for this customer yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {logs.map((log) => (
                  <div key={log.id} className="p-3.5 bg-white hover:bg-slate-50/70">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{log.channel}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">{log.byUserName}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {log.date}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700 leading-relaxed">{log.summary}</p>
                    {log.nextFollowupDate && (
                      <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                        Scheduled next: {log.nextFollowupDate}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
