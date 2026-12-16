import React, { useMemo, useState } from 'react';
import {
  BranchFilter,
  CustomerFollowup,
  CustomerLeadPriority,
  CustomerLeadStage,
  TicketFollowup,
  UserAccount,
  VisaFollowup,
} from '../types';
import {
  Plus,
  Search,
  Phone,
  MessageCircle,
  MessageSquarePlus,
  Edit2,
  Trash2,
  Copy,
  Check,
  Plane,
  FileText,
  RefreshCw,
  Users,
  CalendarClock,
  Flame,
  CheckCircle2,
  Send,
  Clock,
} from 'lucide-react';
import { getNationalityFlag } from '../data/nationalities';

interface CustomerFollowupDatabaseViewProps {
  customers: CustomerFollowup[];
  visas: VisaFollowup[];
  tickets: TicketFollowup[];
  selectedBranch: BranchFilter;
  currentUser: UserAccount;
  allUsers?: UserAccount[];
  onSaveCustomer: (customer: CustomerFollowup) => Promise<void> | void;
  onBatchImportCustomers: (customers: CustomerFollowup[]) => Promise<void> | void;
  onDeleteCustomer: (id: string) => Promise<void> | void;
  onAddCustomer: () => void;
  onEditCustomer: (customer: CustomerFollowup) => void;
  onOpenLogModal: (customer: CustomerFollowup) => void;
  onConvertToVisa: (customer: CustomerFollowup) => void;
  onConvertToTicket: (customer: CustomerFollowup) => void;
}

type StageFilterTab = 'ALL' | 'PENDING_SEND' | 'DUE' | 'HOT' | CustomerLeadStage;

const ALL_STAGES: CustomerLeadStage[] = [
  'New Lead',
  'Pending to Send',
  'Contacted',
  'Quote Sent',
  'Negotiation',
  'Follow-Up Due',
  'Converted',
  'Lost',
];

export function isCustomerPendingToSend(c: CustomerFollowup): boolean {
  if (c.stage === 'Converted' || c.stage === 'Lost') {
    return Boolean(c.pendingToSend);
  }
  return Boolean(c.pendingToSend) || c.stage === 'Pending to Send';
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getFollowupDateStatus(dateStr?: string, stage?: CustomerLeadStage): {
  label: string;
  isDueOrOverdue: boolean;
  isOverdue: boolean;
  toneClass: string;
} {
  if (stage === 'Converted' || stage === 'Lost') {
    return {
      label: dateStr || 'Closed',
      isDueOrOverdue: false,
      isOverdue: false,
      toneClass: 'text-slate-400',
    };
  }
  if (!dateStr) {
    return {
      label: 'Not scheduled',
      isDueOrOverdue: false,
      isOverdue: false,
      toneClass: 'text-slate-400',
    };
  }
  const today = getTodayIso();
  if (dateStr < today) {
    return {
      label: `${dateStr} · Overdue`,
      isDueOrOverdue: true,
      isOverdue: true,
      toneClass: 'text-red-600 font-semibold',
    };
  }
  if (dateStr === today) {
    return {
      label: `${dateStr} · Due Today`,
      isDueOrOverdue: true,
      isOverdue: false,
      toneClass: 'text-amber-600 font-semibold',
    };
  }
  return {
    label: dateStr,
    isDueOrOverdue: false,
    isOverdue: false,
    toneClass: 'text-slate-700',
  };
}

export const CustomerFollowupDatabaseView: React.FC<CustomerFollowupDatabaseViewProps> = ({
  customers,
  visas,
  tickets,
  selectedBranch,
  currentUser,
  allUsers = [],
  onSaveCustomer,
  onBatchImportCustomers,
  onDeleteCustomer,
  onAddCustomer,
  onEditCustomer,
  onOpenLogModal,
  onConvertToVisa,
  onConvertToTicket,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [stageTab, setStageTab] = useState<StageFilterTab>('ALL');
  const [ownerFilter, setOwnerFilter] = useState<'ALL' | 'MINE' | string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | CustomerLeadPriority>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSyncingExisting, setIsSyncingExisting] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const isAdmin = currentUser.role === 'Admin';

  const branchScopedCustomers = useMemo(() => {
    if (selectedBranch === 'All') return customers;
    return customers.filter((c) => c.branch === selectedBranch);
  }, [customers, selectedBranch]);

  const pendingToSendCustomers = useMemo(() => {
    return branchScopedCustomers
      .filter((c) => isCustomerPendingToSend(c))
      .sort((a, b) => {
        const aDue = getFollowupDateStatus(a.nextFollowupDate, a.stage);
        const bDue = getFollowupDateStatus(b.nextFollowupDate, b.stage);
        if (aDue.isOverdue !== bDue.isOverdue) return aDue.isOverdue ? -1 : 1;
        return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
      });
  }, [branchScopedCustomers]);

  const metrics = useMemo(() => {
    let dueCount = 0;
    let overdueCount = 0;
    let hotCount = 0;
    let convertedCount = 0;
    let activeCount = 0;
    let pendingToSendCount = 0;
    const pipelineByCurrency: Record<string, number> = {};

    branchScopedCustomers.forEach((c) => {
      if (isCustomerPendingToSend(c)) pendingToSendCount++;
      const due = getFollowupDateStatus(c.nextFollowupDate, c.stage);
      if (due.isDueOrOverdue) dueCount++;
      if (due.isOverdue) overdueCount++;
      if (c.stage === 'Converted') {
        convertedCount++;
      } else if (c.stage !== 'Lost') {
        activeCount++;
        if (c.priority === 'Hot') hotCount++;
        if (c.estimatedValue && c.estimatedValue > 0) {
          const cur = c.currency || (c.branch === 'Dubai' ? 'AED' : 'LKR');
          pipelineByCurrency[cur] = (pipelineByCurrency[cur] || 0) + Number(c.estimatedValue);
        }
      }
    });

    const pipelineEntries = Object.entries(pipelineByCurrency);
    const pipelineText =
      pipelineEntries.length === 0
        ? `${selectedBranch === 'Dubai' ? 'AED' : 'LKR'} 0`
        : pipelineEntries
            .map(([cur, val]) => `${cur} ${Math.round(val).toLocaleString()}`)
            .join(' + ');

    return {
      total: branchScopedCustomers.length,
      activeCount,
      pendingToSendCount,
      dueCount,
      overdueCount,
      hotCount,
      convertedCount,
      pipelineText,
    };
  }, [branchScopedCustomers, selectedBranch]);

  // Discover existing clients in Visas & Tickets not yet in customerFollowups
  const importableClients = useMemo(() => {
    const existingKeys = new Set<string>();
    customers.forEach((c) => {
      if (c.fullName) existingKeys.add(c.fullName.trim().toLowerCase());
      if (c.companyName) existingKeys.add(c.companyName.trim().toLowerCase());
    });

    const candidates: CustomerFollowup[] = [];
    const seenKeys = new Set<string>();
    const nowIso = new Date().toISOString();
    const todayIso = getTodayIso();

    visas.forEach((v) => {
      if (selectedBranch !== 'All' && (v.branch || 'Negombo') !== selectedBranch) return;
      const passengerName = `${v.firstName || ''} ${v.lastName || ''}`.trim();
      const agencyName = (v.customer || '').trim();
      const displayName = passengerName || agencyName;
      if (!displayName) return;

      const key = displayName.toLowerCase();
      if (existingKeys.has(key) || seenKeys.has(key)) return;
      seenKeys.add(key);

      const b: 'Dubai' | 'Negombo' = v.branch === 'Dubai' ? 'Dubai' : 'Negombo';
      candidates.push({
        id: `cust-imp-v-${v.id}`.slice(0, 128),
        fullName: displayName.slice(0, 120),
        ...(agencyName && agencyName.toLowerCase() !== key ? { companyName: agencyName.slice(0, 120) } : {}),
        customerType: v.customerType === 'Agency' ? 'Agency' : 'Customer',
        phone: 'Add phone',
        ...(v.nationality ? { nationality: v.nationality.slice(0, 80) } : {}),
        branch: b,
        interestedService: 'Visa',
        serviceDetails: `${v.visaCategory || 'Visa'}${v.destinationCountry ? ` · ${v.destinationCountry}` : ''}`.slice(0, 300),
        leadSource: 'Existing Client',
        stage: 'Converted',
        priority: 'Warm',
        ...(v.sellingPrice && v.sellingPrice > 0 ? { estimatedValue: v.sellingPrice } : {}),
        currency: v.currency || (b === 'Dubai' ? 'AED' : 'LKR'),
        lastContactedAt: todayIso,
        assignedUserId: v.salesUserId || currentUser.uid,
        assignedUserName: v.salesUserName || currentUser.displayName,
        notes: `Imported from Visa ${v.passportNo || v.id}`,
        linkedVisaId: v.id,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: currentUser.uid,
      });
    });

    tickets.forEach((t) => {
      if (selectedBranch !== 'All' && (t.branch || 'Negombo') !== selectedBranch) return;
      const paxName = t.travelers?.[0]?.name?.trim() || '';
      const customerName = (t.customer || '').trim();
      const displayName = paxName || customerName;
      if (!displayName) return;

      const key = displayName.toLowerCase();
      if (existingKeys.has(key) || seenKeys.has(key)) return;
      seenKeys.add(key);

      const b: 'Dubai' | 'Negombo' = t.branch === 'Dubai' ? 'Dubai' : 'Negombo';
      const val = t.sellingPrice ?? t.totalRefundable;
      candidates.push({
        id: `cust-imp-t-${t.id}`.slice(0, 128),
        fullName: displayName.slice(0, 120),
        ...(customerName && customerName.toLowerCase() !== key ? { companyName: customerName.slice(0, 120) } : {}),
        customerType: t.customerType === 'Agency' ? 'Agency' : 'Customer',
        phone: 'Add phone',
        branch: b,
        interestedService: 'Air Ticket',
        serviceDetails: `${t.airline || 'Flight'} ${t.departureLocation || ''} → ${t.arrivalLocation || ''}`.trim().slice(0, 300),
        leadSource: 'Existing Client',
        stage: 'Converted',
        priority: 'Warm',
        ...(val && val > 0 ? { estimatedValue: val } : {}),
        currency: t.currency || (b === 'Dubai' ? 'AED' : 'LKR'),
        lastContactedAt: todayIso,
        assignedUserId: t.salesUserId || currentUser.uid,
        assignedUserName: t.salesUserName || currentUser.displayName,
        notes: `Imported from Air Ticket PNR ${t.pnr || t.id}`,
        linkedTicketId: t.id,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: currentUser.uid,
      });
    });

    return candidates;
  }, [customers, visas, tickets, selectedBranch, currentUser]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return branchScopedCustomers
      .filter((c) => {
        if (stageTab === 'PENDING_SEND') {
          if (!isCustomerPendingToSend(c)) return false;
        } else if (stageTab === 'DUE') {
          if (!getFollowupDateStatus(c.nextFollowupDate, c.stage).isDueOrOverdue) return false;
        } else if (stageTab === 'HOT') {
          if (c.priority !== 'Hot' || c.stage === 'Lost' || c.stage === 'Converted') return false;
        } else if (stageTab !== 'ALL') {
          if (c.stage !== stageTab) return false;
        }

        if (priorityFilter !== 'ALL' && c.priority !== priorityFilter) return false;

        if (ownerFilter === 'MINE') {
          if (c.assignedUserId !== currentUser.uid && c.createdBy !== currentUser.uid) return false;
        } else if (ownerFilter !== 'ALL') {
          if (c.assignedUserId !== ownerFilter) return false;
        }

        if (!q) return true;
        const haystack = [
          c.fullName,
          c.companyName,
          c.phone,
          c.whatsapp,
          c.email,
          c.nationality,
          c.interestedService,
          c.serviceDetails,
          c.pendingSendItem,
          c.assignedUserName,
          c.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        const aPend = isCustomerPendingToSend(a);
        const bPend = isCustomerPendingToSend(b);
        if (aPend !== bPend) return aPend ? -1 : 1;
        const aDue = getFollowupDateStatus(a.nextFollowupDate, a.stage);
        const bDue = getFollowupDateStatus(b.nextFollowupDate, b.stage);
        if (aDue.isOverdue !== bDue.isOverdue) return aDue.isOverdue ? -1 : 1;
        if (aDue.isDueOrOverdue !== bDue.isDueOrOverdue) return aDue.isDueOrOverdue ? -1 : 1;
        return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
      });
  }, [branchScopedCustomers, stageTab, priorityFilter, ownerFilter, searchQuery, currentUser.uid]);

  const handleCopyPhone = (phoneStr: string, id: string) => {
    if (!phoneStr || phoneStr === 'Add phone') return;
    navigator.clipboard?.writeText(phoneStr);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleInlineStageChange = (c: CustomerFollowup, newStage: CustomerLeadStage) => {
    onSaveCustomer({
      ...c,
      stage: newStage,
      pendingToSend:
        newStage === 'Pending to Send'
          ? true
          : newStage === 'Quote Sent' || newStage === 'Converted' || newStage === 'Lost'
          ? false
          : c.pendingToSend,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleMarkSent = (c: CustomerFollowup) => {
    const now = new Date();
    const todayIso = getTodayIso();
    const dateStamp = `${todayIso} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const itemDesc = c.pendingSendItem?.trim() || c.interestedService;
    const sentLog = {
      id: `log-${Date.now()}`,
      date: dateStamp,
      channel: 'WhatsApp' as const,
      summary: `Sent ${itemDesc} to customer.`,
      byUserId: currentUser.uid,
      byUserName: currentUser.displayName,
    };
    const nextStage: CustomerLeadStage =
      c.stage === 'Pending to Send' ? 'Quote Sent' : c.stage;
    const updated: CustomerFollowup = {
      ...c,
      stage: nextStage,
      pendingToSend: false,
      lastContactedAt: todayIso,
      followupLogs: [sentLog, ...(c.followupLogs || [])].slice(0, 100),
      updatedAt: now.toISOString(),
    };
    delete updated.pendingSendItem;
    onSaveCustomer(updated);
  };

  const handleMarkPendingToSend = (c: CustomerFollowup) => {
    onSaveCustomer({
      ...c,
      pendingToSend: true,
      pendingSendItem: c.pendingSendItem || `${c.interestedService} Quote / Document`,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSyncClients = async () => {
    if (importableClients.length === 0) {
      setSyncMessage('All visa and ticket clients are already in your follow-up database.');
      setTimeout(() => setSyncMessage(null), 3500);
      return;
    }
    setIsSyncingExisting(true);
    try {
      const toImport = importableClients.slice(0, 100);
      await onBatchImportCustomers(toImport);
      setSyncMessage(`Imported ${toImport.length} client${toImport.length === 1 ? '' : 's'} into the follow-up database.`);
      setTimeout(() => setSyncMessage(null), 4000);
    } finally {
      setIsSyncingExisting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" />
            <span>Customer Follow-up Database</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track inquiries, schedule sales follow-up reminders, log WhatsApp/calls, and convert leads into Visas or Air Tickets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSyncClients}
            disabled={isSyncingExisting}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            title="Import customers from existing Visa & Air Ticket bookings"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isSyncingExisting ? 'animate-spin' : ''}`} />
            <span>
              Sync Clients{importableClients.length > 0 ? ` (${importableClients.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={onAddCustomer}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {syncMessage && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{syncMessage}</span>
        </div>
      )}

      {/* Pending to Send Highlight Banner (Always visible to both User & Admin when any exist) */}
      {pendingToSendCustomers.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-amber-700 shrink-0" />
              <div>
                <h2 className="text-xs font-bold text-amber-950">
                  Pending to Send to Customer ({pendingToSendCustomers.length})
                </h2>
                <p className="text-[11px] text-amber-800">
                  These customers are waiting for a quote, visa copy, ticket, or document to be sent.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStageTab(stageTab === 'PENDING_SEND' ? 'ALL' : 'PENDING_SEND')}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {stageTab === 'PENDING_SEND' ? 'Show All Customers' : `View All Pending (${pendingToSendCustomers.length})`}
            </button>
          </div>
          <div className="divide-y divide-amber-200/60 max-h-56 overflow-y-auto bg-white/80">
            {pendingToSendCustomers.slice(0, 6).map((c) => {
              const cleanWa = (c.whatsapp || c.phone || '').replace(/[^0-9]/g, '');
              return (
                <div
                  key={`pend-${c.id}`}
                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-amber-50/50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-bold text-slate-900">{c.fullName}</span>
                      {c.companyName && <span className="text-slate-500">· {c.companyName}</span>}
                      <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                        To Send: {c.pendingSendItem || c.interestedService}
                      </span>
                      <span className="text-[11px] text-slate-500">· {c.branch}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      Owner: <span className="font-medium text-slate-700">{c.assignedUserName || 'Unassigned'}</span>
                      {c.phone && c.phone !== 'Add phone' ? ` · ${c.phone}` : ''}
                      {c.serviceDetails ? ` · ${c.serviceDetails}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {cleanWa.length >= 7 && (
                      <a
                        href={`https://wa.me/${cleanWa}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-semibold"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenLogModal(c)}
                      className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-md text-[11px] font-semibold cursor-pointer"
                    >
                      Log
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMarkSent(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-[11px] font-semibold cursor-pointer"
                      title="Mark pending item as sent to customer"
                    >
                      <Check className="w-3 h-3" />
                      <span>Mark Sent</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <button
          type="button"
          onClick={() => setStageTab('ALL')}
          className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Total Database</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
              {metrics.total}
            </span>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {metrics.activeCount} active leads
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStageTab('PENDING_SEND')}
          className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
            <span>Pending to Send</span>
            <Send className={`w-3.5 h-3.5 ${metrics.pendingToSendCount > 0 ? 'text-amber-600' : 'text-slate-400'}`} />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                metrics.pendingToSendCount > 0 ? 'text-amber-600' : 'text-slate-900'
              }`}
            >
              {metrics.pendingToSendCount}
            </span>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {metrics.pendingToSendCount > 0 ? 'Waiting to send' : 'All sent'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStageTab('DUE')}
          className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
            <span>Follow-ups Due</span>
            <CalendarClock className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                metrics.overdueCount > 0
                  ? 'text-red-600'
                  : metrics.dueCount > 0
                  ? 'text-amber-600'
                  : 'text-slate-900'
              }`}
            >
              {metrics.dueCount}
            </span>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {metrics.overdueCount > 0 ? `${metrics.overdueCount} overdue` : `${metrics.hotCount} hot leads`}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStageTab('Converted')}
          className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
            <span>Open Pipeline / Converted</span>
            <Flame className="w-3.5 h-3.5 text-orange-500" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-lg font-bold font-mono text-emerald-700 tabular-nums truncate">
              {metrics.pipelineText}
            </span>
            <span className="text-[11px] font-medium text-slate-500 shrink-0 tabular-nums">
              {metrics.convertedCount} won
            </span>
          </div>
        </button>
      </div>

      {/* Main Database Card */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Stage Filter Tabs */}
        <div className="px-4 pt-3 pb-0 border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'ALL', label: `All (${branchScopedCustomers.length})` },
              { id: 'PENDING_SEND', label: `Pending to Send (${metrics.pendingToSendCount})` },
              { id: 'DUE', label: `Due Today & Overdue (${metrics.dueCount})` },
              { id: 'HOT', label: `Hot (${metrics.hotCount})` },
              ...ALL_STAGES.map((st) => ({
                id: st,
                label: `${st} (${branchScopedCustomers.filter((c) => c.stage === st).length})`,
              })),
            ] as { id: StageFilterTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStageTab(tab.id)}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                stageTab === tab.id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search & Secondary Filters */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, company, phone, WhatsApp, service or notes..."
              className="w-full bg-white text-xs text-slate-800 placeholder-slate-400 pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | CustomerLeadPriority)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="ALL">All Priorities</option>
              <option value="Hot">Hot Priority</option>
              <option value="Warm">Warm Priority</option>
              <option value="Cold">Cold Priority</option>
            </select>

            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="ALL">All Sales Owners</option>
              <option value="MINE">My Follow-ups ({currentUser.displayName})</option>
              {isAdmin &&
                allUsers
                  .filter((u) => u.status === 'Active' && u.uid !== currentUser.uid)
                  .map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName}
                    </option>
                  ))}
            </select>
          </div>
        </div>

        {/* Records Table */}
        {filteredCustomers.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2.5">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-900">
              {branchScopedCustomers.length === 0
                ? 'Your Customer Follow-up Database is empty'
                : 'No matching customer follow-ups'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {branchScopedCustomers.length === 0
                ? 'Add a new sales prospect or import existing customers from your Visa & Air Ticket bookings to start tracking follow-ups.'
                : 'Try adjusting your search query, stage filter, or salesperson filter.'}
            </p>
            {branchScopedCustomers.length === 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onAddCustomer}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  + Add Customer
                </button>
                {importableClients.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSyncClients}
                    className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Sync {importableClients.length} Existing Clients
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Customer / Agency</th>
                  <th className="py-2.5 px-3">Contact</th>
                  <th className="py-2.5 px-3">Interested Service &amp; Value</th>
                  <th className="py-2.5 px-3">Stage &amp; Priority</th>
                  <th className="py-2.5 px-3">Next Follow-Up</th>
                  <th className="py-2.5 px-3">Owner</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCustomers.map((c) => {
                  const dueInfo = getFollowupDateStatus(c.nextFollowupDate, c.stage);
                  const pendingSend = isCustomerPendingToSend(c);
                  const cleanWa = (c.whatsapp || c.phone || '').replace(/[^0-9]/g, '');
                  const logsCount = c.followupLogs?.length || 0;
                  const latestLog = logsCount > 0 ? c.followupLogs![0] : null;
                  const priorityColor =
                    c.priority === 'Hot'
                      ? 'text-orange-600 font-semibold'
                      : c.priority === 'Warm'
                      ? 'text-amber-700 font-medium'
                      : 'text-slate-500';

                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-slate-50/70 transition-colors align-top ${
                        pendingSend ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <td className="py-3 px-4 min-w-[200px]">
                        <div className="flex items-start gap-2">
                          <span className="text-sm leading-none mt-0.5">
                            {c.nationality ? getNationalityFlag(c.nationality) : c.branch === 'Dubai' ? '🇦🇪' : '🇱🇰'}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate max-w-[220px]">
                              {c.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                              {c.customerType}
                              {c.companyName ? ` · ${c.companyName}` : ''}
                              {` · ${c.branch}`}
                            </div>
                            {pendingSend && (
                              <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-100 border border-amber-300 text-amber-900 rounded text-[10px] font-bold">
                                <Clock className="w-2.5 h-2.5 shrink-0" />
                                <span>Pending to Send{c.pendingSendItem ? `: ${c.pendingSendItem}` : ''}</span>
                              </div>
                            )}
                            {c.leadSource && (
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                Source: {c.leadSource}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {c.phone !== 'Add phone' ? (
                            <a
                              href={`tel:${c.phone}`}
                              className="font-mono text-slate-800 hover:text-blue-600 font-medium inline-flex items-center gap-1 tabular-nums"
                            >
                              <Phone className="w-3 h-3 text-slate-400" />
                              <span>{c.phone}</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onEditCustomer(c)}
                              className="text-[11px] text-amber-700 hover:underline cursor-pointer"
                            >
                              + Add phone
                            </button>
                          )}

                          {c.phone !== 'Add phone' && (
                            <button
                              type="button"
                              onClick={() => handleCopyPhone(c.phone, c.id)}
                              className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                              title="Copy phone number"
                            >
                              {copiedId === c.id ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>

                        <div className="mt-1 flex items-center gap-2 text-[11px]">
                          {cleanWa.length >= 7 && (
                            <a
                              href={`https://wa.me/${cleanWa}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          {c.email && (
                            <a
                              href={`mailto:${c.email}`}
                              className="text-slate-500 hover:text-blue-600 truncate max-w-[140px]"
                            >
                              {c.email}
                            </a>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 min-w-[190px] max-w-[260px]">
                        <div className="font-semibold text-slate-900">{c.interestedService}</div>
                        {c.serviceDetails && (
                          <div className="text-[11px] text-slate-600 truncate">
                            {c.serviceDetails}
                          </div>
                        )}
                        {c.estimatedValue !== undefined && c.estimatedValue > 0 && (
                          <div className="text-[11px] font-mono font-semibold text-slate-800 mt-0.5 tabular-nums">
                            Est. {c.currency} {Number(c.estimatedValue).toLocaleString()}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          value={c.stage}
                          onChange={(e) => handleInlineStageChange(c, e.target.value as CustomerLeadStage)}
                          className={`px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold cursor-pointer ${
                            c.stage === 'Converted'
                              ? 'text-emerald-700 border-emerald-200 bg-emerald-50/40'
                              : c.stage === 'Lost'
                              ? 'text-slate-500'
                              : 'text-slate-800'
                          }`}
                        >
                          {ALL_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <div className={`text-[11px] mt-1 ${priorityColor}`}>
                          {c.priority} priority
                        </div>
                      </td>

                      <td className="py-3 px-3 min-w-[165px]">
                        <div className={`font-mono text-[11px] tabular-nums ${dueInfo.toneClass}`}>
                          {dueInfo.label}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                          {c.lastContactedAt ? `Last: ${c.lastContactedAt}` : 'Not contacted yet'}
                          {logsCount > 0 ? ` · ${logsCount} log${logsCount === 1 ? '' : 's'}` : ''}
                        </div>
                        {latestLog && (
                          <div className="text-[10px] text-slate-400 truncate max-w-[180px] mt-0.5">
                            {latestLog.channel}: {latestLog.summary}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap text-[11px] text-slate-700">
                        {c.assignedUserName || 'Unassigned'}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {pendingSend ? (
                            <button
                              type="button"
                              onClick={() => handleMarkSent(c)}
                              className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
                              title="Mark pending quote/document as sent to customer"
                            >
                              <Check className="w-3 h-3" />
                              <span>Mark Sent</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleMarkPendingToSend(c)}
                              className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
                              title="Flag this customer as Pending to Send so it alerts on User & Admin dashboards"
                            >
                              <Send className="w-3 h-3" />
                              <span>To Send</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onOpenLogModal(c)}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
                            title="Log call / WhatsApp / follow-up note"
                          >
                            <MessageSquarePlus className="w-3 h-3" />
                            <span>Log</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onConvertToVisa(c)}
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                            title="Create Visa application for this customer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onConvertToTicket(c)}
                            className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                            title="Create Air Ticket booking for this customer"
                          >
                            <Plane className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onEditCustomer(c)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                            title="Edit customer details"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          {(isAdmin || c.createdBy === currentUser.uid || c.assignedUserId === currentUser.uid) &&
                            (confirmDeleteId === c.id ? (
                              <div className="inline-flex items-center gap-1 ml-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteCustomer(c.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-bold rounded cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1.5 py-0.5 bg-slate-200 text-slate-700 text-[10px] font-semibold rounded cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(c.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                title="Delete customer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
