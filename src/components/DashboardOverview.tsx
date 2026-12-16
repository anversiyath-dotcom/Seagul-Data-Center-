import React, { useMemo, useState } from 'react';
import {
  TicketFollowup,
  VisaFollowup,
  VisaStatus,
  VISA_CATEGORIES,
  ExpenseItem,
  BranchFilter,
  SalesCommission,
  UserAccount,
  CommissionStatus,
  CustomerFollowup,
} from '../types';
import {
  Search,
  Plus,
  Plane,
  Layers,
  Check,
  Copy,
  ArrowUpRight,
  ExternalLink,
  CheckCircle2,
  UserCheck,
  BarChart3,
  ChevronDown,
  ChevronUp,
  X,
  Percent,
  Trash2,
  Edit2,
  Contact,
  Send,
  MessageCircle,
  Clock,
} from 'lucide-react';
import { VisaExpirationsChart } from './VisaExpirationsChart';
import { normalizeToFullDate } from '../utils/imageUrlHelpers';
import { getNationalityFlag } from '../data/nationalities';
import { getFollowupDateStatus, isCustomerPendingToSend } from './CustomerFollowupDatabaseView';

interface DashboardOverviewProps {
  tickets: TicketFollowup[];
  visas: VisaFollowup[];
  expenses?: ExpenseItem[];
  commissions?: SalesCommission[];
  customerFollowups?: CustomerFollowup[];
  currentUser?: UserAccount | null;
  allUsers?: UserAccount[];
  selectedBranch?: BranchFilter;
  onSelectVisaStatusFilter: (status: VisaStatus) => void;
  onSelectTicketStatusFilter: (status: string) => void;
  onSelectVisaCategoryFilter?: (category: string) => void;
  onNavigateTab: (tab: 'tickets' | 'visas' | 'customers' | 'accounting' | 'tracker') => void;
  onTrackPassenger?: (query: string) => void;
  onOpenTicketDetails?: (ticket: TicketFollowup) => void;
  onOpenVisaDetails?: (visa: VisaFollowup) => void;
  onAddVisa?: () => void;
  onAddTicket?: () => void;
  onAddCustomer?: () => void;
  onOpenCustomerLog?: (customer: CustomerFollowup) => void;
  onSaveCustomerFollowup?: (customer: CustomerFollowup) => Promise<void> | void;
  onPopulateDubaiData?: () => void;
  onOpenAddCommission?: (preselectedUid?: string) => void;
  onEditCommission?: (commission: SalesCommission) => void;
  onUpdateCommissionStatus?: (id: string, status: CommissionStatus) => void;
  onDeleteCommission?: (id: string) => void;
}

type QueueTab = 'expiring' | 'flights' | 'followups' | 'unpaid' | 'recent';
type SideTab = 'statuses' | 'services' | 'agencies';

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  tickets,
  visas,
  expenses = [],
  commissions = [],
  customerFollowups = [],
  currentUser,
  allUsers = [],
  selectedBranch = 'All',
  onSelectVisaStatusFilter,
  onSelectTicketStatusFilter,
  onSelectVisaCategoryFilter,
  onNavigateTab,
  onTrackPassenger,
  onOpenTicketDetails,
  onOpenVisaDetails,
  onAddVisa,
  onAddTicket,
  onAddCustomer,
  onOpenCustomerLog,
  onSaveCustomerFollowup,
  onPopulateDubaiData,
  onOpenAddCommission,
  onEditCommission,
  onUpdateCommissionStatus,
  onDeleteCommission,
}) => {
  const [quickQuery, setQuickQuery] = useState('');
  const [selectedQueueTab, setSelectedQueueTab] = useState<QueueTab | null>(null);
  const [sideTab, setSideTab] = useState<SideTab>('statuses');
  const [selectedExpiringDate, setSelectedExpiringDate] = useState<string>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showMonthlyChart, setShowMonthlyChart] = useState(false);
  const [commissionScope, setCommissionScope] = useState<'mine' | 'team'>('mine');
  const [commissionStatusFilter, setCommissionStatusFilter] = useState<'ALL' | CommissionStatus>('ALL');
  const [commissionUserFilter, setCommissionUserFilter] = useState<string>('ALL');
  const [confirmDeleteCommId, setConfirmDeleteCommId] = useState<string | null>(null);

  const branchCurrency = selectedBranch === 'Dubai' ? 'AED' : 'LKR';
  const isAdmin = currentUser?.role === 'Admin';

  const handleCopy = (e: React.MouseEvent, text: string, id: string) => {
    e.stopPropagation();
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  // Parse DD/MM/YYYY or YYYY-MM-DD dates safely
  const parseFlexibleDate = (dateStr?: string): Date | null => {
    if (!dateStr || dateStr === 'N/A' || dateStr === 'Pending') return null;
    const clean = dateStr.trim();
    if (clean.includes('/')) {
      const parts = clean.split('/');
      if (parts.length === 3) {
        const d = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        let y = parseInt(parts[2], 10);
        if (y < 100) y += 2000;
        if (!isNaN(d) && !isNaN(m) && !isNaN(y)) return new Date(y, m, d);
      }
    } else if (clean.includes('-')) {
      const parts = clean.split('-');
      if (parts.length === 3) {
        if (parts[0].length === 4) {
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10) - 1;
          const d = parseInt(parts[2], 10);
          if (!isNaN(d) && !isNaN(m) && !isNaN(y)) return new Date(y, m, d);
        } else {
          const d = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10) - 1;
          let y = parseInt(parts[2], 10);
          if (y < 100) y += 2000;
          if (!isNaN(d) && !isNaN(m) && !isNaN(y)) return new Date(y, m, d);
        }
      }
    }
    return null;
  };

  // 1. Expiring Visas (next 15 days or overdue; UAE monitors Used / Extended inside country)
  const expiring15DaysVisas = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return (visas || [])
      .map((v) => {
        if (!v.expiryDate || v.expiryDate === 'N/A') return null;

        const dest = (v.destinationCountry || 'United Arab Emirates (UAE)').toLowerCase();
        const isUae =
          dest.includes('uae') ||
          dest.includes('emirates') ||
          dest.includes('dubai') ||
          dest.includes('abu dhabi') ||
          dest.includes('sharjah') ||
          dest.trim() === '';

        if (isUae) {
          if (v.status !== 'Used' && v.status !== 'Extended') return null;
        } else if (
          v.status === 'Cancelled' ||
          v.status === 'Refund' ||
          v.status === 'Rejected' ||
          v.status === 'Closed'
        ) {
          return null;
        }

        const normalizedExp = normalizeToFullDate(v.expiryDate);
        const expDate = parseFlexibleDate(normalizedExp);
        if (!expDate || isNaN(expDate.getTime())) return null;

        const daysLeft = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        return { visa: v, daysLeft, expDate };
      })
      .filter((item): item is { visa: VisaFollowup; daysLeft: number; expDate: Date } => {
        return item !== null && item.daysLeft <= 15;
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [visas]);

  const urgencyCounts = useMemo(() => {
    let overdue = 0;
    let today = 0;
    expiring15DaysVisas.forEach(({ daysLeft }) => {
      if (daysLeft < 0) overdue++;
      else if (daysLeft === 0) today++;
    });
    return { overdue, today };
  }, [expiring15DaysVisas]);

  const expiringDateGroups = useMemo(() => {
    const map: Record<string, { dateStr: string; daysLeft: number; count: number }> = {};
    expiring15DaysVisas.forEach(({ visa, daysLeft }) => {
      const dateStr = normalizeToFullDate(visa.expiryDate || visa.passportExpiry);
      if (!map[dateStr]) {
        map[dateStr] = { dateStr, daysLeft, count: 0 };
      }
      map[dateStr].count += 1;
    });
    return Object.values(map).sort((a, b) => a.daysLeft - b.daysLeft);
  }, [expiring15DaysVisas]);

  const displayedExpiringVisas = useMemo(() => {
    if (selectedExpiringDate === 'ALL') return expiring15DaysVisas;
    return expiring15DaysVisas.filter(
      (item) => normalizeToFullDate(item.visa.expiryDate || item.visa.passportExpiry) === selectedExpiringDate
    );
  }, [expiring15DaysVisas, selectedExpiringDate]);

  // 2. Upcoming Flights (next 5 days)
  const upcomingFlights = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return (tickets || [])
      .map((t) => {
        const flyDateStr = t.flyDate || (t.itinerary && t.itinerary[0]?.dateTime?.split(' ')[0]);
        const depDate = parseFlexibleDate(flyDateStr);
        if (!depDate) return null;
        const daysLeft = Math.ceil((depDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        return { ticket: t, daysLeft, depDate };
      })
      .filter((item): item is { ticket: TicketFollowup; daysLeft: number; depDate: Date } => {
        return item !== null && item.daysLeft >= -1 && item.daysLeft <= 5;
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [tickets]);

  const flightUrgency = useMemo(() => {
    let today = 0;
    let tomorrow = 0;
    upcomingFlights.forEach(({ daysLeft }) => {
      if (daysLeft === 0) today++;
      else if (daysLeft === 1) tomorrow++;
    });
    return { today, tomorrow };
  }, [upcomingFlights]);

  // 3. Pending Collection (Unpaid / Partially Paid Visas & Tickets)
  const pendingCollections = useMemo(() => {
    type PendingItem =
      | { kind: 'visa'; id: string; title: string; subtitle: string; ref: string; amount: number; currency: string; paymentStatus: string; record: VisaFollowup }
      | { kind: 'ticket'; id: string; title: string; subtitle: string; ref: string; amount: number; currency: string; paymentStatus: string; record: TicketFollowup };

    const items: PendingItem[] = [];

    (visas || []).forEach((v) => {
      if (v.status === 'Cancelled' || v.status === 'Refund' || v.status === 'Rejected') return;
      const ps = v.paymentStatus || 'Pending';
      if (ps === 'Paid') return;
      const amount = Number(v.sellingPrice) || 0;
      items.push({
        kind: 'visa',
        id: `v-${v.id}`,
        title: `${v.lastName || ''} ${v.firstName || ''}`.trim() || v.groupName || 'Visa Applicant',
        subtitle: `${v.customer || 'Direct Customer'} · ${v.visaCategory}`,
        ref: v.passportNo || 'No Passport',
        amount,
        currency: v.currency || branchCurrency,
        paymentStatus: ps,
        record: v,
      });
    });

    (tickets || []).forEach((t) => {
      if (t.status === 'Cancelled') return;
      const ps = t.paymentStatus || 'Pending';
      if (ps === 'Paid' || ps === 'Fully Paid') return;
      const amount =
        t.sellingPrice !== undefined
          ? Number(t.sellingPrice) || 0
          : Number(t.totalRefundable) || 0;
      const lead = t.travelers?.[0]?.name || t.customer || 'Passenger';
      items.push({
        kind: 'ticket',
        id: `t-${t.id}`,
        title: t.isGroupBooking && t.groupName ? `${t.groupName} (${t.travelers?.length || t.groupSize || 1} pax)` : lead,
        subtitle: `${t.customer || 'Direct Customer'} · ${t.airline || 'Air Ticket'}`,
        ref: t.pnr || 'No PNR',
        amount,
        currency: t.currency || branchCurrency,
        paymentStatus: ps,
        record: t,
      });
    });

    const totalDue = items.reduce((sum, item) => sum + item.amount, 0);
    return { items: items.sort((a, b) => b.amount - a.amount), totalDue };
  }, [visas, tickets, branchCurrency]);

  // 4. Recent Records (latest Visas & Tickets combined)
  const recentRecords = useMemo(() => {
    type RecentItem =
      | { kind: 'visa'; id: string; sortTime: number; dateLabel: string; title: string; subtitle: string; ref: string; status: string; amount: number; currency: string; record: VisaFollowup }
      | { kind: 'ticket'; id: string; sortTime: number; dateLabel: string; title: string; subtitle: string; ref: string; status: string; amount: number; currency: string; record: TicketFollowup };

    const list: RecentItem[] = [];

    (visas || []).forEach((v) => {
      const d = parseFlexibleDate(v.submissionDate || v.createdAt);
      const sortTime = d ? d.getTime() : 0;
      list.push({
        kind: 'visa',
        id: `rv-${v.id}`,
        sortTime,
        dateLabel: v.submissionDate || v.createdAt || '—',
        title: `${v.lastName || ''} ${v.firstName || ''}`.trim() || v.groupName || 'Visa Entry',
        subtitle: `${v.visaCategory} · ${v.customer || 'Direct Customer'}`,
        ref: v.passportNo || '—',
        status: v.status,
        amount: Number(v.sellingPrice) || 0,
        currency: v.currency || branchCurrency,
        record: v,
      });
    });

    (tickets || []).forEach((t) => {
      const d = parseFlexibleDate(t.requestDate || t.createdAt || t.flyDate);
      const sortTime = d ? d.getTime() : 0;
      const route =
        t.departureLocation && t.arrivalLocation
          ? `${t.departureLocation} → ${t.arrivalLocation}`
          : t.itinerary?.[0]?.route || t.airline || 'Air Ticket';
      const lead = t.travelers?.[0]?.name || t.customer || 'Ticket Entry';
      list.push({
        kind: 'ticket',
        id: `rt-${t.id}`,
        sortTime,
        dateLabel: t.flyDate || t.requestDate || t.createdAt || '—',
        title: t.isGroupBooking && t.groupName ? `${t.groupName} (${t.travelers?.length || t.groupSize || 1} pax)` : lead,
        subtitle: `${route} · ${t.customer || 'Direct Customer'}`,
        ref: t.pnr || '—',
        status: t.status,
        amount: t.sellingPrice !== undefined ? Number(t.sellingPrice) || 0 : Number(t.totalRefundable) || 0,
        currency: t.currency || branchCurrency,
        record: t,
      });
    });

    return list.sort((a, b) => b.sortTime - a.sortTime).slice(0, 15);
  }, [visas, tickets, branchCurrency]);

  // 5. Financial Snapshot
  const financialSummary = useMemo(() => {
    let revenue = 0;
    let grossProfit = 0;

    (tickets || []).forEach((t) => {
      const s = t.sellingPrice !== undefined ? t.sellingPrice : t.totalRefundable || 0;
      const c = t.costPrice !== undefined ? t.costPrice : 0;
      revenue += s;
      grossProfit += t.profit !== undefined ? t.profit : s - c;
    });

    (visas || []).forEach((v) => {
      const s = Number(v.sellingPrice) || 0;
      const c = Number(v.purchasingPrice) || 0;
      revenue += s;
      grossProfit += s - c;
    });

    const totalExpenses = (expenses || []).reduce((sum, e) => sum + (e.amount || 0), 0);
    const netProfit = grossProfit - totalExpenses;
    const margin = revenue > 0 ? ((netProfit / revenue) * 100).toFixed(1) : '0.0';
    return { revenue, totalExpenses, netProfit, margin };
  }, [tickets, visas, expenses]);

  // 6. Instant Live Quick-Search Results across Visas & Tickets
  const liveMatches = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return [];

    type MatchItem =
      | { kind: 'visa'; id: string; title: string; detail: string; ref: string; status: string; record: VisaFollowup }
      | { kind: 'ticket'; id: string; title: string; detail: string; ref: string; status: string; record: TicketFollowup };

    const results: MatchItem[] = [];

    for (const v of visas || []) {
      const fullName = `${v.firstName || ''} ${v.lastName || ''} ${v.lastName || ''} ${v.firstName || ''}`.toLowerCase();
      const hay = `${fullName} ${v.passportNo || ''} ${v.customer || ''} ${v.groupName || ''} ${v.visaCategory || ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          kind: 'visa',
          id: `sv-${v.id}`,
          title: `${v.lastName || ''} ${v.firstName || ''}`.trim() || v.groupName || 'Visa Record',
          detail: `${v.visaCategory} · ${v.customer || 'Direct Customer'}`,
          ref: v.passportNo || '—',
          status: v.status,
          record: v,
        });
      }
      if (results.length >= 8) break;
    }

    if (results.length < 8) {
      for (const t of tickets || []) {
        const travelersStr = (t.travelers || []).map((tr) => `${tr.name} ${tr.passportNo || ''} ${tr.ticketNo || ''}`).join(' ');
        const hay = `${t.customer || ''} ${t.pnr || ''} ${t.airline || ''} ${t.groupName || ''} ${travelersStr}`.toLowerCase();
        if (hay.includes(q)) {
          results.push({
            kind: 'ticket',
            id: `st-${t.id}`,
            title: t.travelers?.[0]?.name || t.groupName || t.customer || 'Air Ticket',
            detail: `${t.airline || 'Flight'} · ${t.flyDate || 'Date N/A'} · ${t.customer || 'Direct'}`,
            ref: t.pnr || '—',
            status: t.status,
            record: t,
          });
        }
        if (results.length >= 8) break;
      }
    }

    return results;
  }, [quickQuery, visas, tickets]);

  // 7. Sidebar Breakdowns (Status, Services, Agencies)
  const statusItems = useMemo(() => {
    const statuses: VisaStatus[] = [
      'In Process',
      'Documents Required',
      'Posted',
      'Approved',
      'Used',
      'Extended',
      'Not Confirmed',
      'Rejected',
      'Cancelled',
      'Refund',
      'OutPass',
      'Closed',
    ];
    return statuses
      .map((label) => ({
        label,
        count: (visas || []).filter((v) => v.status === label).length,
      }))
      .sort((a, b) => b.count - a.count);
  }, [visas]);

  const categoryItems = useMemo(() => {
    const map = new Map<string, number>();
    (visas || []).forEach((v) => {
      const cat = (v.visaCategory || '').trim();
      if (cat) map.set(cat, (map.get(cat) || 0) + 1);
    });
    VISA_CATEGORIES.forEach((cat) => {
      if (!map.has(cat)) map.set(cat, 0);
    });
    return Array.from(map.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.label.localeCompare(b.label)));
  }, [visas]);

  const agencyStatsList = useMemo(() => {
    const map: Record<string, { visas: number; tickets: number; pending: number }> = {};
    (visas || []).forEach((v) => {
      const name = (v.customer || 'Direct Customer').trim();
      if (!map[name]) map[name] = { visas: 0, tickets: 0, pending: 0 };
      map[name].visas += 1;
      if (v.paymentStatus !== 'Paid') map[name].pending += 1;
    });
    (tickets || []).forEach((t) => {
      const name = (t.customer || 'Direct Customer').trim();
      if (!map[name]) map[name] = { visas: 0, tickets: 0, pending: 0 };
      map[name].tickets += 1;
      if (t.paymentStatus !== 'Paid' && t.paymentStatus !== 'Fully Paid') map[name].pending += 1;
    });
    return Object.entries(map)
      .map(([agency, stats]) => ({ agency, ...stats }))
      .sort((a, b) => b.visas + b.tickets - (a.visas + a.tickets));
  }, [visas, tickets]);

  const pendingToSendCustomers = useMemo(() => {
    const priorityRank: Record<string, number> = { Hot: 0, Warm: 1, Cold: 2 };
    return (customerFollowups || [])
      .filter((c) => isCustomerPendingToSend(c))
      .sort((a, b) => {
        const aDue = getFollowupDateStatus(a.nextFollowupDate, a.stage);
        const bDue = getFollowupDateStatus(b.nextFollowupDate, b.stage);
        if (aDue.isOverdue !== bDue.isOverdue) return aDue.isOverdue ? -1 : 1;
        const pDiff = (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2);
        if (pDiff !== 0) return pDiff;
        return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
      });
  }, [customerFollowups]);

  const handleMarkCustomerSent = (customer: CustomerFollowup) => {
    if (!onSaveCustomerFollowup) return;
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const todayIso = `${y}-${m}-${day}`;
    const dateStamp = `${todayIso} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const itemDesc = customer.pendingSendItem?.trim() || customer.interestedService;
    const updated: CustomerFollowup = {
      ...customer,
      stage: customer.stage === 'Pending to Send' ? 'Quote Sent' : customer.stage,
      pendingToSend: false,
      lastContactedAt: todayIso,
      followupLogs: [
        {
          id: `log-${Date.now()}`,
          date: dateStamp,
          channel: 'WhatsApp' as const,
          summary: `Sent ${itemDesc} to customer.`,
          byUserId: currentUser?.uid || '',
          byUserName: currentUser?.displayName || 'Staff',
        },
        ...(customer.followupLogs || []),
      ].slice(0, 100),
      updatedAt: now.toISOString(),
    };
    delete updated.pendingSendItem;
    onSaveCustomerFollowup(updated);
  };

  const dueCustomerFollowups = useMemo(() => {
    return (customerFollowups || [])
      .map((c) => ({
        customer: c,
        due: getFollowupDateStatus(c.nextFollowupDate, c.stage),
        pendingSend: isCustomerPendingToSend(c),
      }))
      .filter(
        ({ customer, due, pendingSend }) =>
          pendingSend || due.isDueOrOverdue || customer.stage === 'New Lead' || customer.stage === 'Follow-Up Due'
      )
      .sort((a, b) => {
        if (a.pendingSend !== b.pendingSend) return a.pendingSend ? -1 : 1;
        if (a.due.isOverdue !== b.due.isOverdue) return a.due.isOverdue ? -1 : 1;
        if (a.due.isDueOrOverdue !== b.due.isDueOrOverdue) return a.due.isDueOrOverdue ? -1 : 1;
        return (b.customer.updatedAt || b.customer.createdAt).localeCompare(a.customer.updatedAt || a.customer.createdAt);
      });
  }, [customerFollowups]);

  // Smart default active queue tab so staff immediately see the most useful list
  const effectiveQueueTab: QueueTab =
    selectedQueueTab ??
    (expiring15DaysVisas.length > 0
      ? 'expiring'
      : upcomingFlights.length > 0
      ? 'flights'
      : dueCustomerFollowups.length > 0
      ? 'followups'
      : pendingCollections.items.length > 0
      ? 'unpaid'
      : 'recent');

  const branchLabel =
    selectedBranch === 'Dubai'
      ? 'Dubai Branch · AED'
      : selectedBranch === 'Negombo'
      ? 'Negombo Branch · LKR'
      : 'All Branches · LKR / AED';

  // 8. Sales Commissions scoped to current user (or team for Admin) and selected branch
  const scopedCommissions = useMemo(() => {
    const branchFiltered = (commissions || []).filter((c) => {
      if (selectedBranch === 'Dubai') return c.branch === 'Dubai';
      if (selectedBranch === 'Negombo') return c.branch === 'Negombo';
      return true;
    });

    if (!isAdmin || commissionScope === 'mine') {
      return currentUser ? branchFiltered.filter((c) => c.userId === currentUser.uid) : [];
    }

    if (commissionUserFilter !== 'ALL') {
      return branchFiltered.filter((c) => c.userId === commissionUserFilter);
    }
    return branchFiltered;
  }, [commissions, selectedBranch, isAdmin, commissionScope, currentUser, commissionUserFilter]);

  const filteredCommissions = useMemo(() => {
    if (commissionStatusFilter === 'ALL') return scopedCommissions;
    return scopedCommissions.filter((c) => c.status === commissionStatusFilter);
  }, [scopedCommissions, commissionStatusFilter]);

  const commissionStats = useMemo(() => {
    const formatCurrencyTotals = (list: SalesCommission[]) => {
      if (list.length === 0) return `${branchCurrency} 0`;
      const byCur: Record<string, number> = {};
      list.forEach((item) => {
        const cur = item.currency || branchCurrency;
        byCur[cur] = (byCur[cur] || 0) + (Number(item.commissionAmount) || 0);
      });
      return Object.entries(byCur)
        .map(([cur, amt]) => `${cur} ${amt.toLocaleString(undefined, { maximumFractionDigits: 2 })}`)
        .join(' · ');
    };

    const pending = scopedCommissions.filter((c) => c.status === 'Pending');
    const approved = scopedCommissions.filter((c) => c.status === 'Approved');
    const paid = scopedCommissions.filter((c) => c.status === 'Paid');

    return {
      totalText: formatCurrencyTotals(scopedCommissions),
      totalCount: scopedCommissions.length,
      pendingText: formatCurrencyTotals(pending),
      pendingCount: pending.length,
      approvedText: formatCurrencyTotals(approved),
      approvedCount: approved.length,
      paidText: formatCurrencyTotals(paid),
      paidCount: paid.length,
    };
  }, [scopedCommissions, branchCurrency]);

  const currentUserRateLabel = useMemo(() => {
    if (!currentUser?.commissionBasis || currentUser.commissionBasis === 'none' || !currentUser.commissionRate) {
      return null;
    }
    if (currentUser.commissionBasis === 'profit_percent') return `${currentUser.commissionRate}% of net profit`;
    if (currentUser.commissionBasis === 'sales_percent') return `${currentUser.commissionRate}% of selling price`;
    return `${currentUser.commissionCurrency || branchCurrency} ${currentUser.commissionRate.toLocaleString()} / sale`;
  }, [currentUser, branchCurrency]);

  return (
    <div className="space-y-5">
      {/* 1. Top Command & Instant Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900 tracking-tight">
              Operations Overview
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {branchLabel} · {visas.length} Visas · {tickets.length} Air Tickets
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-2xl lg:justify-end">
            {/* Instant Live Search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (quickQuery.trim()) {
                  onTrackPassenger?.(quickQuery.trim());
                  onNavigateTab('tracker');
                }
              }}
              className="relative flex-1 max-w-md"
            >
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Quick find passenger, passport, PNR, or agency..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-8 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
              />
              {quickQuery && (
                <button
                  type="button"
                  onClick={() => setQuickQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {/* Primary 1-Click Actions */}
            <div className="flex items-center gap-2 shrink-0">
              {onAddVisa && (
                <button
                  type="button"
                  onClick={onAddVisa}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Visa</span>
                </button>
              )}
              {onAddTicket && (
                <button
                  type="button"
                  onClick={onAddTicket}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Ticket</span>
                </button>
              )}
              {onAddCustomer && (
                <button
                  type="button"
                  onClick={onAddCustomer}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  title="Add customer lead to sales follow-up database"
                >
                  <Contact className="w-3.5 h-3.5 text-amber-600" />
                  <span className="hidden sm:inline">Add Lead</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigateTab('tracker')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                title="Open full passenger dossier tracker"
              >
                <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">Tracker</span>
              </button>
            </div>
          </div>
        </div>

        {/* Instant Live Search Results */}
        {quickQuery.trim() !== '' && (
          <div className="mt-4 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                Matching Records ({liveMatches.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  onTrackPassenger?.(quickQuery.trim());
                  onNavigateTab('tracker');
                }}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open Full Tracker</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {liveMatches.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No visa or air ticket matched "{quickQuery}". Press Enter to search full historical dossier tracker.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {liveMatches.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => {
                      if (m.kind === 'visa') {
                        onOpenVisaDetails ? onOpenVisaDetails(m.record) : onNavigateTab('visas');
                      } else {
                        onOpenTicketDetails ? onOpenTicketDetails(m.record) : onNavigateTab('tickets');
                      }
                    }}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0 flex items-center gap-3">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                          m.kind === 'visa'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {m.kind === 'visa' ? 'Visa' : 'Ticket'}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {m.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{m.detail}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-xs text-slate-700">{m.ref}</span>
                      <span className="text-[11px] font-medium text-slate-600 hidden sm:inline">
                        {m.status}
                      </span>
                      <span className="text-xs font-semibold text-blue-600">Open</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dubai Branch Empty State Prompt */}
      {selectedBranch === 'Dubai' && tickets.length === 0 && visas.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Dubai Branch — No Records Loaded Yet
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Start by creating a Dubai Visa or Air Ticket above, or load initial branch records.
            </p>
          </div>
          {onPopulateDubaiData && (
            <button
              type="button"
              onClick={onPopulateDubaiData}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              Load Dubai Branch Datasets
            </button>
          )}
        </div>
      )}

      {/* 2. 4-Metric Essential KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setSelectedQueueTab('expiring')}
          className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Expiring Visas (15 Days)</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span
              className={`text-2xl font-bold font-mono ${
                urgencyCounts.overdue > 0 || urgencyCounts.today > 0
                  ? 'text-red-600'
                  : expiring15DaysVisas.length > 0
                  ? 'text-amber-600'
                  : 'text-slate-900'
              }`}
            >
              {expiring15DaysVisas.length}
            </span>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {urgencyCounts.overdue > 0 || urgencyCounts.today > 0
                ? `${urgencyCounts.overdue} overdue · ${urgencyCounts.today} today`
                : expiring15DaysVisas.length > 0
                ? 'Inside UAE watchlist'
                : 'All clear'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedQueueTab('flights')}
          className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Departing Flights (5 Days)</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span
              className={`text-2xl font-bold font-mono ${
                flightUrgency.today > 0
                  ? 'text-amber-600'
                  : upcomingFlights.length > 0
                  ? 'text-blue-600'
                  : 'text-slate-900'
              }`}
            >
              {upcomingFlights.length}
            </span>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {upcomingFlights.length > 0
                ? `${flightUrgency.today} today · ${flightUrgency.tomorrow} tomorrow`
                : 'No departures in 5d'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedQueueTab('unpaid')}
          className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Pending Collection</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono text-slate-900">
              {pendingCollections.items.length}
            </span>
            <span className="text-[11px] font-mono font-semibold text-amber-700 truncate">
              {branchCurrency} {pendingCollections.totalDue.toLocaleString()}
            </span>
          </div>
        </button>

        {isAdmin ? (
          <button
            type="button"
            onClick={() => onNavigateTab('accounting')}
            className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
              <span>Net Profit</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span
                className={`text-xl font-bold font-mono truncate ${
                  financialSummary.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
                }`}
              >
                {branchCurrency} {financialSummary.netProfit.toLocaleString()}
              </span>
              <span className="text-[11px] font-mono text-slate-500 shrink-0">
                {financialSummary.margin}% margin
              </span>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigateTab('customers')}
            className="p-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
              <span>Sales Follow-ups</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span
                className={`text-2xl font-bold font-mono ${
                  pendingToSendCustomers.length > 0 || dueCustomerFollowups.some((item) => item.due.isOverdue)
                    ? 'text-red-600'
                    : dueCustomerFollowups.length > 0
                    ? 'text-amber-600'
                    : 'text-slate-900'
                }`}
              >
                {dueCustomerFollowups.length}
              </span>
              <span className="text-[11px] font-medium text-slate-500 shrink-0 tabular-nums">
                {pendingToSendCustomers.length > 0
                  ? `${pendingToSendCustomers.length} pending to send`
                  : dueCustomerFollowups.length > 0
                  ? 'Due & new leads'
                  : 'All caught up'}
              </span>
            </div>
          </button>
        )}
      </div>

      {/* 2.2 Pending to Send Customers Alert Panel (Visible on BOTH User & Admin Dashboards) */}
      {pendingToSendCustomers.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Send className="w-4 h-4 text-amber-700 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-xs font-bold text-amber-950">
                  Customer Follow-up Database · Pending to Send ({pendingToSendCustomers.length})
                </h2>
                <p className="text-[11px] text-amber-800">
                  Action required — customers waiting for a quotation, visa copy, ticket, or document.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('customers')}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open Customer Database</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-amber-200/70 max-h-64 overflow-y-auto bg-white">
            {pendingToSendCustomers.map((customer) => {
              const cleanWa = (customer.whatsapp || customer.phone || '').replace(/[^0-9]/g, '');
              return (
                <div
                  key={`dash-pend-${customer.id}`}
                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-amber-50/50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-bold text-slate-900">{customer.fullName}</span>
                      {customer.companyName && (
                        <span className="text-slate-500">· {customer.companyName}</span>
                      )}
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-100 border border-amber-300 text-amber-900 rounded text-[10px] font-bold">
                        <Clock className="w-2.5 h-2.5" />
                        <span>To Send: {customer.pendingSendItem || customer.interestedService}</span>
                      </span>
                      <span className="text-[11px] text-slate-500">· {customer.branch}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      Owner:{' '}
                      <span className="font-medium text-slate-700">
                        {customer.assignedUserName || 'Unassigned'}
                      </span>
                      {customer.phone && customer.phone !== 'Add phone' ? ` · ${customer.phone}` : ''}
                      {customer.serviceDetails ? ` · ${customer.serviceDetails}` : ''}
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
                      onClick={() =>
                        onOpenCustomerLog ? onOpenCustomerLog(customer) : onNavigateTab('customers')
                      }
                      className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-md text-[11px] font-semibold cursor-pointer"
                    >
                      Follow Up
                    </button>
                    {onSaveCustomerFollowup && (
                      <button
                        type="button"
                        onClick={() => handleMarkCustomerSent(customer)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-[11px] font-semibold cursor-pointer"
                        title="Mark pending item as sent to customer"
                      >
                        <Check className="w-3 h-3" />
                        <span>Mark Sent</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2.5 Sales Commission Panel (Visible to every user for their own commission + Team view for Admin) */}
      {currentUser && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Percent className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {isAdmin && commissionScope === 'team' ? 'Team Sales Commissions' : 'My Sales Commission'}
                  </span>
                </h2>
                {currentUserRateLabel && (!isAdmin || commissionScope === 'mine') && (
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                    · Default rate: <strong className="text-slate-700">{currentUserRateLabel}</strong>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {isAdmin && commissionScope === 'team'
                  ? `Showing commissions across ${scopedCommissions.length} recorded sales`
                  : `Personal commission ledger for ${currentUser.displayName} · ${commissionStats.totalCount} entries`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isAdmin && (
                <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setCommissionScope('mine')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      commissionScope === 'mine'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    My Commission
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommissionScope('team')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      commissionScope === 'team'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Team ({commissions.length})
                  </button>
                </div>
              )}

              {isAdmin && onOpenAddCommission && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenAddCommission(
                      commissionScope === 'team' && commissionUserFilter !== 'ALL'
                        ? commissionUserFilter
                        : undefined
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Commission</span>
                </button>
              )}
            </div>
          </div>

          {/* 4-column Commission Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Total Commission</div>
              <div className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums truncate">
                {commissionStats.totalText}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {commissionStats.totalCount} {commissionStats.totalCount === 1 ? 'record' : 'records'}
              </div>
            </div>

            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Pending Approval</div>
              <div className="mt-1 font-mono text-base font-bold text-amber-600 tabular-nums truncate">
                {commissionStats.pendingText}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {commissionStats.pendingCount} pending
              </div>
            </div>

            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Approved Payable</div>
              <div className="mt-1 font-mono text-base font-bold text-blue-600 tabular-nums truncate">
                {commissionStats.approvedText}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {commissionStats.approvedCount} approved
              </div>
            </div>

            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Paid Out</div>
              <div className="mt-1 font-mono text-base font-bold text-emerald-600 tabular-nums truncate">
                {commissionStats.paidText}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {commissionStats.paidCount} paid
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto">
              {(['ALL', 'Pending', 'Approved', 'Paid'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCommissionStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    commissionStatusFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? `All (${scopedCommissions.length})` : st}
                </button>
              ))}
            </div>

            {isAdmin && commissionScope === 'team' && allUsers.length > 0 && (
              <select
                value={commissionUserFilter}
                onChange={(e) => setCommissionUserFilter(e.target.value)}
                className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 cursor-pointer"
              >
                <option value="ALL">All Staff Users</option>
                {allUsers
                  .filter((u) => u.status === 'Active')
                  .map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName}
                    </option>
                  ))}
              </select>
            )}
          </div>

          {/* Commission Rows */}
          {filteredCommissions.length === 0 ? (
            <div className="py-8 px-4 text-center space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">
                No sales commission entries yet
              </div>
              <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                {isAdmin
                  ? 'Click "Add Commission" above or assign a salesperson when creating a Visa or Air Ticket.'
                  : 'Commissions awarded by your administrator or attributed to your sales will appear here.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-slate-500 sticky top-0">
                  <tr>
                    <th className="py-2 px-4">Date</th>
                    {isAdmin && commissionScope === 'team' && <th className="py-2 px-3">Sales User</th>}
                    <th className="py-2 px-3">Sale / Reference</th>
                    <th className="py-2 px-3 text-right">{isAdmin ? 'Sale / Profit' : 'Sale Amount'}</th>
                    <th className="py-2 px-3 text-right">Commission</th>
                    <th className="py-2 px-3">Status</th>
                    {isAdmin && <th className="py-2 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCommissions.map((comm) => {
                    const statusColor =
                      comm.status === 'Paid'
                        ? 'text-emerald-700'
                        : comm.status === 'Approved'
                        ? 'text-blue-700'
                        : 'text-amber-700';

                    return (
                      <tr key={comm.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                          {comm.date}
                        </td>
                        {isAdmin && commissionScope === 'team' && (
                          <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                            {comm.userName}
                          </td>
                        )}
                        <td className="py-2.5 px-3 min-w-[200px]">
                          <div className="font-semibold text-slate-900 truncate max-w-xs">
                            {comm.description}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-xs">
                            {comm.sourceType === 'visa' ? 'Visa' : comm.sourceType === 'ticket' ? 'Ticket' : 'Manual'}
                            {comm.reference ? ` · ${comm.reference}` : ''}
                            {comm.customer ? ` · ${comm.customer}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                          {comm.saleAmount !== undefined
                            ? `${comm.currency} ${Number(comm.saleAmount).toLocaleString()}`
                            : '—'}
                          {isAdmin && comm.profitAmount !== undefined && (
                            <div className="text-[10px] text-slate-400">
                              Profit {comm.currency} {Number(comm.profitAmount).toLocaleString()}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap tabular-nums">
                          <div>
                            {comm.currency} {Number(comm.commissionAmount).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </div>
                          {(comm.commissionBasis === 'profit_percent' || comm.commissionBasis === 'sales_percent') &&
                            comm.commissionRate !== undefined &&
                            comm.commissionRate > 0 && (
                              <div className="text-[10px] font-sans font-medium text-slate-500">
                                {comm.commissionRate}% of {comm.commissionBasis === 'profit_percent' ? 'Profit' : 'Sale'}
                              </div>
                            )}
                        </td>
                        <td className={`py-2.5 px-3 font-semibold whitespace-nowrap ${statusColor}`}>
                          {comm.status}
                        </td>
                        {isAdmin && (
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {comm.status === 'Pending' && onUpdateCommissionStatus && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateCommissionStatus(comm.id, 'Approved')}
                                  className="px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                                >
                                  Approve
                                </button>
                              )}
                              {comm.status !== 'Paid' && onUpdateCommissionStatus && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateCommissionStatus(comm.id, 'Paid')}
                                  className="px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                                >
                                  Mark Paid
                                </button>
                              )}
                              {onEditCommission && (
                                <button
                                  type="button"
                                  onClick={() => onEditCommission(comm)}
                                  className="p-1 text-slate-400 hover:text-slate-800 rounded cursor-pointer"
                                  title="Edit commission"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {onDeleteCommission &&
                                (confirmDeleteCommId === comm.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onDeleteCommission(comm.id);
                                        setConfirmDeleteCommId(null);
                                      }}
                                      className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-bold rounded cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCommId(null)}
                                      className="px-1.5 py-0.5 bg-slate-200 text-slate-700 text-[10px] font-semibold rounded cursor-pointer"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCommId(comm.id)}
                                    className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                    title="Delete commission"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ))}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 3. Main Split Workspace: Today's Work Queue (8 cols) + Quick Filters (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Today's Operations Queue */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Queue Tab Bar */}
          <div className="px-4 pt-3 pb-0 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto">
              <button
                type="button"
                onClick={() => setSelectedQueueTab('expiring')}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveQueueTab === 'expiring'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Expiring Visas ({expiring15DaysVisas.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedQueueTab('flights')}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveQueueTab === 'flights'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Upcoming Flights ({upcomingFlights.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedQueueTab('followups')}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveQueueTab === 'followups'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Sales Follow-ups ({dueCustomerFollowups.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedQueueTab('unpaid')}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveQueueTab === 'unpaid'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Unpaid Bills ({pendingCollections.items.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedQueueTab('recent')}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveQueueTab === 'recent'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Recent Records ({recentRecords.length})
              </button>
            </div>

            <div className="flex items-center gap-3 pb-2 text-xs">
              {effectiveQueueTab === 'expiring' && (
                <a
                  href="https://smartservices.icp.gov.ae/echannels/web/client/default.html#/fileValidity"
                  target="_blank"
                  rel="noreferrer"
                  className="text-slate-600 hover:text-blue-600 font-medium inline-flex items-center gap-1"
                >
                  <span>ICP Check</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button
                type="button"
                onClick={() =>
                  onNavigateTab(
                    effectiveQueueTab === 'flights'
                      ? 'tickets'
                      : effectiveQueueTab === 'followups'
                      ? 'customers'
                      : 'visas'
                  )
                }
                className="text-blue-600 hover:text-blue-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>
                  {effectiveQueueTab === 'flights'
                    ? 'All Air Tickets'
                    : effectiveQueueTab === 'followups'
                    ? 'Customer Database'
                    : 'All Visas'}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Tab 1: Expiring Visas */}
          {effectiveQueueTab === 'expiring' && (
            <div>
              {expiringDateGroups.length > 1 && (
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setSelectedExpiringDate('ALL')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors shrink-0 cursor-pointer ${
                      selectedExpiringDate === 'ALL'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    All Dates ({expiring15DaysVisas.length})
                  </button>
                  {expiringDateGroups.map((grp) => (
                    <button
                      key={grp.dateStr}
                      type="button"
                      onClick={() => setSelectedExpiringDate(grp.dateStr)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-medium transition-colors shrink-0 cursor-pointer ${
                        selectedExpiringDate === grp.dateStr
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {grp.dateStr} ({grp.count})
                    </button>
                  ))}
                </div>
              )}

              {displayedExpiringVisas.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900">
                    No expiring UAE visas in the next 15 days
                  </div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    All Used and Extended visas inside the UAE are within valid duration limits.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                  {displayedExpiringVisas.map(({ visa, daysLeft }) => {
                    const isOverdue = daysLeft < 0;
                    const isToday = daysLeft === 0;
                    const isCopied = copiedId === `vp-${visa.id}`;

                    return (
                      <div
                        key={visa.id}
                        onClick={() =>
                          onOpenVisaDetails ? onOpenVisaDetails(visa) : onNavigateTab('visas')
                        }
                        className="px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900 uppercase truncate">
                              {`${visa.lastName || ''} ${visa.firstName || ''}`.trim() || 'Passenger'}
                            </span>
                            <span className="text-[11px] text-slate-500 shrink-0">
                              {getNationalityFlag(visa.nationality)} {visa.nationality || 'SRI LANKAN'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                            <span className="font-mono text-slate-700 font-medium">
                              {visa.passportNo}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => handleCopy(e, visa.passportNo, `vp-${visa.id}`)}
                              className="inline-flex items-center gap-0.5 text-slate-400 hover:text-blue-600 cursor-pointer"
                              title="Copy passport number"
                            >
                              {isCopied ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                            <span>·</span>
                            <span className="truncate max-w-[180px]">{visa.visaCategory}</span>
                            <span>·</span>
                            <span className="font-medium text-slate-700 truncate max-w-[160px]">
                              {visa.customer || 'Direct Customer'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="text-left sm:text-right">
                            <div className="font-mono text-xs font-semibold text-slate-900">
                              {normalizeToFullDate(visa.expiryDate || visa.passportExpiry)}
                            </div>
                            <div
                              className={`text-[11px] font-semibold tabular-nums ${
                                isOverdue || isToday
                                  ? 'text-red-600'
                                  : daysLeft <= 3
                                  ? 'text-amber-600'
                                  : 'text-slate-500'
                              }`}
                            >
                              {isOverdue
                                ? `Expired ${Math.abs(daysLeft)}d ago`
                                : isToday
                                ? 'Expires today'
                                : `${daysLeft}d remaining`}
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-blue-600">Open</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Upcoming Flights */}
          {effectiveQueueTab === 'flights' && (
            <div>
              {upcomingFlights.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <Plane className="w-7 h-7 text-slate-300 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900">
                    No flights departing within 5 days
                  </div>
                  <p className="text-xs text-slate-500">
                    Upcoming flight departures will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                  {upcomingFlights.map(({ ticket, daysLeft }) => {
                    const route =
                      ticket.departureLocation && ticket.arrivalLocation
                        ? `${ticket.departureLocation} → ${ticket.arrivalLocation}`
                        : ticket.itinerary?.[0]?.route || 'Route N/A';
                    const lead = ticket.travelers?.[0]?.name || 'Passenger';
                    const extra = ticket.travelers && ticket.travelers.length > 1 ? ticket.travelers.length - 1 : 0;

                    return (
                      <div
                        key={ticket.id}
                        onClick={() =>
                          onOpenTicketDetails ? onOpenTicketDetails(ticket) : onNavigateTab('tickets')
                        }
                        className="px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {lead}
                              {extra > 0 && (
                                <span className="text-slate-500 font-medium"> +{extra} pax</span>
                              )}
                            </span>
                            <span className="text-[11px] text-slate-500 shrink-0">
                              {ticket.airline} {ticket.flightNo || ''}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                            <span className="font-mono text-slate-700 font-medium">
                              PNR {ticket.pnr || 'N/A'}
                            </span>
                            <span>·</span>
                            <span className="truncate max-w-[200px]">{route}</span>
                            <span>·</span>
                            <span className="font-medium text-slate-700 truncate max-w-[150px]">
                              {ticket.customer || 'Direct Customer'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="text-left sm:text-right">
                            <div className="font-mono text-xs font-semibold text-slate-900">
                              {normalizeToFullDate(ticket.flyDate) || 'N/A'}
                            </div>
                            <div
                              className={`text-[11px] font-semibold tabular-nums ${
                                daysLeft === 0
                                  ? 'text-red-600'
                                  : daysLeft === 1
                                  ? 'text-amber-600'
                                  : 'text-slate-500'
                              }`}
                            >
                              {daysLeft === 0
                                ? 'Departs today'
                                : daysLeft === 1
                                ? 'Departs tomorrow'
                                : daysLeft < 0
                                ? 'Departed yesterday'
                                : `In ${daysLeft} days`}
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-blue-600">Open</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 2.5: Sales Follow-ups Due */}
          {effectiveQueueTab === 'followups' && (
            <div>
              {dueCustomerFollowups.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2.5">
                  <Contact className="w-7 h-7 text-slate-300 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900">
                    No pending sales follow-ups
                  </div>
                  <p className="text-xs text-slate-500">
                    Add new leads or open the Customer Database to schedule calls and quotes.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {onAddCustomer && (
                      <button
                        type="button"
                        onClick={onAddCustomer}
                        className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        + Add Customer Lead
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigateTab('customers')}
                      className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Open Customer Database
                    </button>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                  {dueCustomerFollowups.slice(0, 25).map(({ customer, due, pendingSend }) => (
                    <div
                      key={customer.id}
                      onClick={() =>
                        onOpenCustomerLog ? onOpenCustomerLog(customer) : onNavigateTab('customers')
                      }
                      className={`px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        pendingSend ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900">
                          <span className="truncate">
                            {customer.fullName}
                            {customer.companyName ? ` · ${customer.companyName}` : ''}
                          </span>
                          {pendingSend && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-100 border border-amber-300 text-amber-900 rounded text-[10px] font-bold shrink-0">
                              Pending to Send{customer.pendingSendItem ? `: ${customer.pendingSendItem}` : ''}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {customer.interestedService}
                          {customer.serviceDetails ? ` · ${customer.serviceDetails}` : ''}
                          {customer.phone && customer.phone !== 'Add phone' ? ` · ${customer.phone}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 text-right">
                        <div>
                          <div className={`font-mono text-[11px] tabular-nums ${due.toneClass}`}>
                            {due.label}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {customer.stage} · {customer.priority}
                          </div>
                        </div>
                        {pendingSend && onSaveCustomerFollowup && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkCustomerSent(customer);
                            }}
                            className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold cursor-pointer"
                          >
                            Mark Sent
                          </button>
                        )}
                        <span className="text-xs font-semibold text-blue-600">Follow Up</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Unpaid Bills */}
          {effectiveQueueTab === 'unpaid' && (
            <div>
              {pendingCollections.items.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900">
                    All bills are settled
                  </div>
                  <p className="text-xs text-slate-500">
                    No unpaid or partially paid visas or tickets right now.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                  {pendingCollections.items.slice(0, 30).map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (item.kind === 'visa') {
                          onOpenVisaDetails ? onOpenVisaDetails(item.record) : onNavigateTab('visas');
                        } else {
                          onOpenTicketDetails ? onOpenTicketDetails(item.record) : onNavigateTab('tickets');
                        }
                      }}
                      className="px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex items-center gap-3">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                            item.kind === 'visa'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {item.kind === 'visa' ? 'Visa' : 'Ticket'}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {item.subtitle} · <span className="font-mono">{item.ref}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 text-right">
                        <div>
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {item.currency} {item.amount.toLocaleString()}
                          </div>
                          <div className="text-[11px] font-medium text-amber-600">
                            {item.paymentStatus}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-blue-600">Open</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Recent Records */}
          {effectiveQueueTab === 'recent' && (
            <div>
              {recentRecords.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-3">
                  <Layers className="w-7 h-7 text-slate-300 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900">No records yet</div>
                  <p className="text-xs text-slate-500">
                    Create your first Visa or Air Ticket entry to start tracking.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {onAddVisa && (
                      <button
                        type="button"
                        onClick={onAddVisa}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        + New Visa
                      </button>
                    )}
                    {onAddTicket && (
                      <button
                        type="button"
                        onClick={onAddTicket}
                        className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        + New Ticket
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                  {recentRecords.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (item.kind === 'visa') {
                          onOpenVisaDetails ? onOpenVisaDetails(item.record) : onNavigateTab('visas');
                        } else {
                          onOpenTicketDetails ? onOpenTicketDetails(item.record) : onNavigateTab('tickets');
                        }
                      }}
                      className="px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex items-center gap-3">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                            item.kind === 'visa'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {item.kind === 'visa' ? 'Visa' : 'Ticket'}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {item.subtitle} · <span className="font-mono">{item.ref}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 text-right">
                        <div>
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {item.amount > 0 ? `${item.currency} ${item.amount.toLocaleString()}` : item.dateLabel}
                          </div>
                          <div className="text-[11px] text-slate-500">{item.status}</div>
                        </div>
                        <span className="text-xs font-semibold text-blue-600">Open</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Compact Quick Filters (Statuses | Services | Agencies) */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 pt-3 pb-0 border-b border-slate-200 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSideTab('statuses')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                sideTab === 'statuses'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Visa Status
            </button>
            <button
              type="button"
              onClick={() => setSideTab('services')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                sideTab === 'services'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Services
            </button>
            <button
              type="button"
              onClick={() => setSideTab('agencies')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                sideTab === 'agencies'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Agencies ({agencyStatsList.length})
            </button>
          </div>

          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
            {sideTab === 'statuses' &&
              statusItems.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    onSelectVisaStatusFilter(item.label);
                    onNavigateTab('visas');
                  }}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-slate-700">{item.label}</span>
                  <span
                    className={`font-mono text-xs font-semibold ${
                      item.count > 0 ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              ))}

            {sideTab === 'services' &&
              categoryItems.map((cat) => (
                <button
                  key={cat.label}
                  type="button"
                  onClick={() => {
                    onSelectVisaCategoryFilter?.(cat.label);
                    onNavigateTab('visas');
                  }}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-slate-700 truncate">{cat.label}</span>
                  <span
                    className={`font-mono text-xs font-semibold shrink-0 ${
                      cat.count > 0 ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              ))}

            {sideTab === 'agencies' &&
              (agencyStatsList.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-500">
                  No agency or customer records yet.
                </div>
              ) : (
                agencyStatsList.map((item) => (
                  <button
                    key={item.agency}
                    type="button"
                    onClick={() => {
                      if (onTrackPassenger) {
                        onTrackPassenger(item.agency);
                        onNavigateTab('tracker');
                      } else {
                        onNavigateTab('visas');
                      }
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {item.agency}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {item.visas} visas · {item.tickets} tickets
                        {item.pending > 0 ? ` · ${item.pending} unpaid` : ''}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-700 shrink-0">
                      {item.visas + item.tickets}
                    </span>
                  </button>
                ))
              ))}
          </div>

          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
            <span>Click any item to filter</span>
            <button
              type="button"
              onClick={() => onNavigateTab('tickets')}
              className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              Group Invoices &rarr;
            </button>
          </div>
        </div>
      </div>

      {/* 4. Optional Collapsible Monthly Expiration Chart */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setShowMonthlyChart((prev) => !prev)}
          className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-4 h-4 text-slate-500" />
            <span className="text-xs font-semibold text-slate-800">
              Monthly Visa Expiration Timeline
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600">
            <span>{showMonthlyChart ? 'Hide Chart' : 'Show Chart'}</span>
            {showMonthlyChart ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {showMonthlyChart && (
          <VisaExpirationsChart
            visas={visas}
            onNavigateTab={onNavigateTab}
            onSelectVisaStatusFilter={onSelectVisaStatusFilter}
            onOpenVisaDetails={onOpenVisaDetails}
          />
        )}
      </div>
    </div>
  );
};
