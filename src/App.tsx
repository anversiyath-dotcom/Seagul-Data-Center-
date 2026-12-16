import React, { useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { auth } from './lib/firebase';
import { 
  TicketFollowup, 
  VisaFollowup, 
  ActivityComment, 
  VisaStatus, 
  TicketStatus, 
  CompanyProfile, 
  DEFAULT_COMPANY_PROFILE, 
  VisaPaymentStatus, 
  TicketPaymentStatus, 
  BranchFilter, 
  BranchOffice, 
  BRANCH_CONFIG,
  ExpenseItem,
  UserAccount,
  UserInvite,
  SalesCommission,
  CommissionStatus,
  CustomerFollowup
} from './types';
import { INITIAL_TICKETS, INITIAL_VISAS, INITIAL_COMMENTS } from './data/initialData';
import { 
  subscribeToTickets, 
  subscribeToVisas, 
  subscribeToComments, 
  subscribeToCompanyProfile, 
  subscribeToExpenses,
  subscribeToCurrentUserAccount,
  subscribeToAllUserAccounts,
  subscribeToAllUserInvites,
  subscribeToUserSalesCommissions,
  subscribeToAllSalesCommissions,
  subscribeToCustomerFollowups,
  saveCustomerFollowupToFirestore,
  deleteCustomerFollowupFromFirestore,
  saveSalesCommissionToFirestore,
  updateSalesCommissionStatus,
  deleteSalesCommissionFromFirestore,
  ensureOrCreateUserAccount,
  formatReadableFirestoreError,
  isQuotaExceededError,
  RegistrationFormData,
  saveTicketToFirestore, 
  deleteTicketFromFirestore, 
  saveVisaToFirestore, 
  deleteVisaFromFirestore, 
  saveCommentToFirestore, 
  saveCompanyProfileToFirestore, 
  saveExpenseToFirestore,
  deleteExpenseFromFirestore,
  clearAllFirestoreData, 
  seedDemoFirestoreData,
  checkAndSeedInitialDataIfNeeded
} from './lib/firestoreService';
import { safeGetItem, safeSetItem, safeRemoveItem, sanitizeVisasForLocalCache } from './utils/safeStorage';
import { Header } from './components/Header';
import { DashboardOverview } from './components/DashboardOverview';
import { TicketFollowupTable } from './components/TicketFollowupTable';
import { VisaFollowupTable } from './components/VisaFollowupTable';
import { TicketDetailModal } from './components/TicketDetailModal';
import { VisaDetailModal } from './components/VisaDetailModal';
import { CommentsModal } from './components/CommentsModal';
import { AddTicketModal } from './components/AddTicketModal';
import { AddVisaModal } from './components/AddVisaModal';
import { ConfirmModal } from './components/ConfirmModal';
import { LoginScreen } from './components/LoginScreen';
import { CompanySettingsModal } from './components/CompanySettingsModal';
import { UserAccountsModal } from './components/UserAccountsModal';
import { FinancialAccountingView } from './components/FinancialAccountingView';
import { PassengerDossierTracker } from './components/PassengerDossierTracker';
import { AddCommissionModal } from './components/AddCommissionModal';
import { CustomerFollowupDatabaseView, getFollowupDateStatus, isCustomerPendingToSend } from './components/CustomerFollowupDatabaseView';
import { CustomerFollowupModal } from './components/CustomerFollowupModal';
import { LogFollowupModal } from './components/LogFollowupModal';

export default function App() {
  // Firebase Auth & User Account state
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [currentUserAccount, setCurrentUserAccount] = useState<UserAccount | null>(null);
  const [allUserAccounts, setAllUserAccounts] = useState<UserAccount[]>([]);
  const [allUserInvites, setAllUserInvites] = useState<UserInvite[]>([]);
  const [commissions, setCommissions] = useState<SalesCommission[]>([]);
  const [customerFollowups, setCustomerFollowups] = useState<CustomerFollowup[]>([]);
  const [isUserAccountsOpen, setIsUserAccountsOpen] = useState(false);
  const [isAddCommissionOpen, setIsAddCommissionOpen] = useState(false);
  const [preselectedCommissionUserId, setPreselectedCommissionUserId] = useState<string | null>(null);
  const [editingCommission, setEditingCommission] = useState<SalesCommission | null>(null);
  const [isAddCustomerOpen, setIsAddCustomerOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerFollowup | null>(null);
  const [loggingCustomer, setLoggingCustomer] = useState<CustomerFollowup | null>(null);
  const [convertingCustomerForVisa, setConvertingCustomerForVisa] = useState<CustomerFollowup | null>(null);
  const [convertingCustomerForTicket, setConvertingCustomerForTicket] = useState<CustomerFollowup | null>(null);
  const pendingRegistrationRef = useRef<RegistrationFormData | null>(null);
  const unsubAccountRef = useRef<(() => void) | null>(null);

  const isAuthenticated = Boolean(
    authReady && firebaseUser && currentUserAccount && currentUserAccount.status === 'Active'
  );

  const handleLogout = async () => {
    try {
      sessionStorage.removeItem('tf_is_authenticated');
    } catch {
      // ignore
    }
    safeRemoveItem('tf_is_authenticated');
    setCurrentUserAccount(null);
    setAllUserAccounts([]);
    setAllUserInvites([]);
    setCommissions([]);
    setCustomerFollowups([]);
    setTickets([]);
    setVisas([]);
    setComments([]);
    setExpenses([]);
    await signOut(auth);
  };

  // Navigation & View state
  const [activeTab, setActiveTab] = useState<'dashboard' | 'tickets' | 'visas' | 'customers' | 'accounting' | 'tracker'>('dashboard');
  const [searchTerm, setSearchTerm] = useState('');
  const [trackerSearchQuery, setTrackerSearchQuery] = useState('');

  // Branch Office Filter state (All / Dubai / Negombo)
  const [selectedBranch, setSelectedBranch] = useState<BranchFilter>(() => {
    return safeGetItem<BranchFilter>('tf_selected_branch', 'All');
  });

  useEffect(() => {
    safeSetItem('tf_selected_branch', selectedBranch);
  }, [selectedBranch]);

  // Main Datasets with Safe Storage persistence
  const [tickets, setTickets] = useState<TicketFollowup[]>(() => {
    const saved = safeGetItem<TicketFollowup[]>('tf_tickets', []);
    return Array.isArray(saved) ? saved : [];
  });

  const [visas, setVisas] = useState<VisaFollowup[]>(() => {
    const saved = safeGetItem<VisaFollowup[]>('tf_visas', []);
    return Array.isArray(saved) ? saved : [];
  });

  const [comments, setComments] = useState<ActivityComment[]>(() => {
    return safeGetItem<ActivityComment[]>('tf_comments', []);
  });

  const [expenses, setExpenses] = useState<ExpenseItem[]>(() => {
    const saved = safeGetItem<ExpenseItem[]>('tf_expenses', []);
    return Array.isArray(saved) ? saved : [];
  });

  // Status Notification Toast
  const [toastNotification, setToastNotification] = useState<string | null>(null);

  // Company Profile state with Safe Storage persistence
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile>(() => {
    const saved = safeGetItem<CompanyProfile | null>('tf_company_profile', null);
    if (saved && typeof saved === 'object' && saved.companyName) {
      return saved;
    }
    return DEFAULT_COMPANY_PROFILE;
  });

  // Save changes to safe local storage as backup (sanitizing heavy attachments)
  useEffect(() => {
    safeSetItem('tf_tickets', tickets);
  }, [tickets]);

  useEffect(() => {
    // Strip large base64 attachments when writing to local browser cache
    const lightVisas = sanitizeVisasForLocalCache(visas);
    safeSetItem('tf_visas', lightVisas);
  }, [visas]);

  useEffect(() => {
    safeSetItem('tf_comments', comments);
  }, [comments]);

  useEffect(() => {
    safeSetItem('tf_expenses', expenses);
  }, [expenses]);

  useEffect(() => {
    safeSetItem('tf_company_profile', companyProfile);
  }, [companyProfile]);

  const provisionSignedInUser = async (user: FirebaseUser, regData?: RegistrationFormData) => {
    if (unsubAccountRef.current) {
      unsubAccountRef.current();
      unsubAccountRef.current = null;
    }

    setAuthError(null);
    setAuthLoading(true);
    try {
      const account = await ensureOrCreateUserAccount(user, regData);
      setCurrentUserAccount(account);

      unsubAccountRef.current = subscribeToCurrentUserAccount(
        user.uid,
        (updatedAccount) => {
          if (updatedAccount) {
            setCurrentUserAccount(updatedAccount);
          }
        },
        (err) => {
          if (isQuotaExceededError(err)) {
            setQuotaExceeded(true);
            return;
          }
          setAuthError(formatReadableFirestoreError(err));
        }
      );
    } catch (err) {
      console.error('Failed to load or create user account:', err);
      if (isQuotaExceededError(err)) {
        setQuotaExceeded(true);
      }
      setAuthError(formatReadableFirestoreError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  // Firebase Auth listener & User Account provisioning
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubAccountRef.current) {
        unsubAccountRef.current();
        unsubAccountRef.current = null;
      }

      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setCurrentUserAccount(null);
        setAuthError(null);
        setAuthLoading(false);
        return;
      }

      const regData = pendingRegistrationRef.current || undefined;
      pendingRegistrationRef.current = null;
      await provisionSignedInUser(user, regData);
    });

    return () => {
      unsubAuth();
      if (unsubAccountRef.current) {
        unsubAccountRef.current();
        unsubAccountRef.current = null;
      }
    };
  }, []);

  // Enforce assigned branch for non-admin branch-specific accounts
  useEffect(() => {
    if (
      currentUserAccount &&
      currentUserAccount.role !== 'Admin' &&
      currentUserAccount.branchAccess !== 'All' &&
      selectedBranch !== currentUserAccount.branchAccess
    ) {
      setSelectedBranch(currentUserAccount.branchAccess);
    }
  }, [currentUserAccount, selectedBranch]);

  // Admin subscriptions for User Accounts & Invites
  useEffect(() => {
    if (!authReady || !currentUserAccount || currentUserAccount.status !== 'Active' || currentUserAccount.role !== 'Admin') {
      setAllUserAccounts([]);
      setAllUserInvites([]);
      return;
    }

    const unsubUsers = subscribeToAllUserAccounts(
      (list) => {
        setAllUserAccounts(list);
      },
      (err) => {
        console.warn('Unable to list all user accounts:', formatReadableFirestoreError(err));
      }
    );
    const unsubInvites = subscribeToAllUserInvites(
      (list) => {
        setAllUserInvites(list);
      },
      (err) => {
        console.warn('Unable to list all user invites:', formatReadableFirestoreError(err));
      }
    );

    return () => {
      unsubUsers();
      unsubInvites();
    };
  }, [authReady, currentUserAccount?.uid, currentUserAccount?.role, currentUserAccount?.status]);

  // Sales Commissions Real-time Subscription (User sees own commissions; Admin sees all)
  useEffect(() => {
    if (!authReady || !firebaseUser || !currentUserAccount || currentUserAccount.status !== 'Active') {
      setCommissions([]);
      return;
    }

    const onCommissionError = (err: Error) => {
      if (isQuotaExceededError(err)) {
        setQuotaExceeded(true);
      }
    };

    if (currentUserAccount.role === 'Admin') {
      return subscribeToAllSalesCommissions((list) => setCommissions(list), onCommissionError);
    }
    return subscribeToUserSalesCommissions(
      currentUserAccount.uid,
      (list) => setCommissions(list),
      onCommissionError
    );
  }, [authReady, firebaseUser?.uid, currentUserAccount?.uid, currentUserAccount?.role, currentUserAccount?.status]);

  // Firestore Real-time Live Sync (attached ONLY when auth is ready and user is Active)
  useEffect(() => {
    if (!authReady || !firebaseUser || !currentUserAccount || currentUserAccount.status !== 'Active') {
      return;
    }

    // Check if initial seeding is needed ONLY for brand-new uninitialized database
    checkAndSeedInitialDataIfNeeded(INITIAL_TICKETS, INITIAL_VISAS, INITIAL_COMMENTS);

    const handleSyncError = (err: Error) => {
      if (isQuotaExceededError(err)) {
        setQuotaExceeded(true);
      }
    };

    const unsubTickets = subscribeToTickets((fireTickets) => {
      if (Array.isArray(fireTickets)) {
        setTickets(fireTickets);
      }
    }, handleSyncError);

    const unsubVisas = subscribeToVisas((fireVisas) => {
      if (Array.isArray(fireVisas)) {
        setVisas(fireVisas);
      }
    }, handleSyncError);

    const unsubComments = subscribeToComments((fireComments) => {
      setComments(fireComments);
    }, handleSyncError);

    const unsubExpenses = subscribeToExpenses((fireExpenses) => {
      if (Array.isArray(fireExpenses)) {
        setExpenses(fireExpenses);
      }
    }, handleSyncError);

    const unsubProfile = subscribeToCompanyProfile((fireProfile) => {
      if (fireProfile && fireProfile.companyName) {
        setCompanyProfile(fireProfile);
      }
    }, handleSyncError);

    const unsubCustomerFollowups = subscribeToCustomerFollowups((fireCustomers) => {
      if (Array.isArray(fireCustomers)) {
        setCustomerFollowups(fireCustomers);
      }
    }, handleSyncError);

    return () => {
      unsubTickets();
      unsubVisas();
      unsubComments();
      unsubExpenses();
      unsubProfile();
      unsubCustomerFollowups();
    };
  }, [authReady, firebaseUser?.uid, currentUserAccount?.status]);

  // Dynamic list of recorded Agency / Customer names
  const recordedAgencies = React.useMemo(() => {
    const names = new Set<string>();
    if (companyProfile.companyName) names.add(companyProfile.companyName.trim());
    names.add('Royal Horizon Agency');
    names.add('Al Safa Travels');
    names.add('Skyline Tours');
    names.add('Global Travel Hub');
    names.add('Direct Customer (Walk-in)');

    visas.forEach(v => {
      if (v.customer && v.customer.trim()) names.add(v.customer.trim());
    });
    tickets.forEach(t => {
      if (t.customer && t.customer.trim()) names.add(t.customer.trim());
    });
    customerFollowups.forEach(c => {
      if (c.companyName && c.companyName.trim()) names.add(c.companyName.trim());
      else if (c.fullName && c.fullName.trim()) names.add(c.fullName.trim());
    });

    return Array.from(names).sort();
  }, [visas, tickets, customerFollowups, companyProfile]);

  // Branch Office Datasets and counts
  // All historical data entered belongs exclusively to Sri Lanka (Negombo) branch.
  // Dubai branch contains ONLY records explicitly created under Dubai branch.
  const dubaiVisas = React.useMemo(() => {
    return (visas || []).filter(v => v.branch === 'Dubai');
  }, [visas]);

  const negomboVisas = React.useMemo(() => {
    return (visas || []).filter(v => v.branch !== 'Dubai');
  }, [visas]);

  const dubaiTickets = React.useMemo(() => {
    return (tickets || []).filter(t => t.branch === 'Dubai');
  }, [tickets]);

  const negomboTickets = React.useMemo(() => {
    return (tickets || []).filter(t => t.branch !== 'Dubai');
  }, [tickets]);

  const dubaiExpenses = React.useMemo(() => {
    return (expenses || []).filter(e => e.branch === 'Dubai');
  }, [expenses]);

  const negomboExpenses = React.useMemo(() => {
    return (expenses || []).filter(e => e.branch !== 'Dubai');
  }, [expenses]);

  const branchScopedCustomerFollowups = React.useMemo(() => {
    if (selectedBranch === 'Dubai') return customerFollowups.filter(c => c.branch === 'Dubai');
    if (selectedBranch === 'Negombo') return customerFollowups.filter(c => c.branch === 'Negombo');
    return customerFollowups;
  }, [customerFollowups, selectedBranch]);

  const dueFollowupsCount = React.useMemo(() => {
    return branchScopedCustomerFollowups.filter(
      (c) => getFollowupDateStatus(c.nextFollowupDate, c.stage).isDueOrOverdue
    ).length;
  }, [branchScopedCustomerFollowups]);

  const pendingToSendCount = React.useMemo(() => {
    return branchScopedCustomerFollowups.filter((c) => isCustomerPendingToSend(c)).length;
  }, [branchScopedCustomerFollowups]);

  // Filters
  const [selectedTicketStatusFilter, setSelectedTicketStatusFilter] = useState<string>('ALL');
  const [selectedVisaStatusFilter, setSelectedVisaStatusFilter] = useState<string>('ALL');
  const [selectedVisaCategoryFilter, setSelectedVisaCategoryFilter] = useState<string>('ALL');

  // Modals state
  const [detailModalTicket, setDetailModalTicket] = useState<TicketFollowup | null>(null);
  const [detailModalVisa, setDetailModalVisa] = useState<VisaFollowup | null>(null);
  
  const [commentsModalItem, setCommentsModalItem] = useState<TicketFollowup | VisaFollowup | null>(null);
  const [commentsTargetType, setCommentsTargetType] = useState<'ticket' | 'visa'>('ticket');

  const [isAddTicketOpen, setIsAddTicketOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<TicketFollowup | null>(null);
  
  const [isAddVisaOpen, setIsAddVisaOpen] = useState(false);
  const [editingVisa, setEditingVisa] = useState<VisaFollowup | null>(null);

  const [isCompanySettingsOpen, setIsCompanySettingsOpen] = useState(false);

  // Custom confirmation modal state
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });

  // Clear all data to start completely fresh
  const handleClearAllData = () => {
    setIsCompanySettingsOpen(false);
    setConfirmModal({
      isOpen: true,
      title: 'Clear All Data & Start Fresh',
      message: 'Are you sure you want to delete ALL tickets, visas, and comment entries from the server database? This will give you a clean, empty dataset so you can feed your company details without any sample data.',
      confirmLabel: 'Clear Everything Now',
      onConfirm: async () => {
        setTickets([]);
        setVisas([]);
        setComments([]);
        safeRemoveItem('tf_tickets');
        safeRemoveItem('tf_visas');
        safeRemoveItem('tf_comments');
        await clearAllFirestoreData();
      }
    });
  };

  // Reset to clean dataset
  const handleResetToDemoData = handleClearAllData;
  const handleResetData = handleClearAllData;

  // Ticket CRUD operations
  const handleAddTicket = (newTicket: TicketFollowup) => {
    setTickets(prev => [newTicket, ...(Array.isArray(prev) ? prev : [])]);
    saveTicketToFirestore(newTicket);
    if (convertingCustomerForTicket && currentUserAccount) {
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.split('T')[0];
      const converted: CustomerFollowup = {
        ...convertingCustomerForTicket,
        stage: 'Converted',
        pendingToSend: false,
        linkedTicketId: newTicket.id,
        lastContactedAt: todayIso,
        followupLogs: [
          {
            id: `log-${Date.now()}`,
            date: `${todayIso} ${new Date().toTimeString().slice(0, 5)}`,
            channel: 'Note' as const,
            summary: `Converted to Air Ticket booking (PNR ${newTicket.pnr || newTicket.id}).`,
            byUserId: currentUserAccount.uid,
            byUserName: currentUserAccount.displayName,
          },
          ...(convertingCustomerForTicket.followupLogs || []),
        ].slice(0, 100),
        updatedAt: nowIso,
      };
      handleSaveCustomerFollowup(converted);
      setConvertingCustomerForTicket(null);
    }
  };

  const handleUpdateTicket = (updatedTicket: TicketFollowup) => {
    setTickets(prev => (Array.isArray(prev) ? prev : []).map(t => t.id === updatedTicket.id ? updatedTicket : t));
    if (detailModalTicket?.id === updatedTicket.id) {
      setDetailModalTicket(updatedTicket);
    }
    saveTicketToFirestore(updatedTicket);
  };

  const handleDeleteTicket = (id: string) => {
    const targetTicket = (tickets || []).find(t => t.id === id);
    const label = targetTicket ? `PNR ${targetTicket.pnr}` : 'this ticket entry';
    setConfirmModal({
      isOpen: true,
      title: 'Delete Ticket Reissue Entry',
      message: `Are you sure you want to delete ${label}? This action cannot be undone.`,
      confirmLabel: 'Delete Ticket Entry',
      onConfirm: () => {
        setTickets(prev => (Array.isArray(prev) ? prev : []).filter(t => t.id !== id));
        deleteTicketFromFirestore(id);
      }
    });
  };

  const handleUpdateTicketStatus = (id: string, newStatus: TicketStatus) => {
    let targetUpdated: TicketFollowup | undefined;
    setTickets(prev => (Array.isArray(prev) ? prev : []).map(t => {
      if (t.id === id) {
        targetUpdated = { ...t, status: newStatus };
        return targetUpdated;
      }
      return t;
    }));
    if (targetUpdated) {
      saveTicketToFirestore(targetUpdated);
    }
  };

  const handleUpdateTicketPaymentStatus = (id: string, paymentStatus: TicketPaymentStatus) => {
    let targetUpdated: TicketFollowup | undefined;
    setTickets(prev => (Array.isArray(prev) ? prev : []).map(t => {
      if (t.id === id) {
        targetUpdated = { ...t, paymentStatus };
        return targetUpdated;
      }
      return t;
    }));
    if (targetUpdated) {
      if (detailModalTicket && detailModalTicket.id === id) {
        setDetailModalTicket(targetUpdated);
      }
      saveTicketToFirestore(targetUpdated);
    }
  };

  // Visa CRUD operations
  const markCustomerConvertedToVisa = (visaRecord: VisaFollowup) => {
    if (!convertingCustomerForVisa || !currentUserAccount) return;
    const nowIso = new Date().toISOString();
    const todayIso = nowIso.split('T')[0];
    const converted: CustomerFollowup = {
      ...convertingCustomerForVisa,
      stage: 'Converted',
      pendingToSend: false,
      linkedVisaId: visaRecord.id,
      lastContactedAt: todayIso,
      followupLogs: [
        {
          id: `log-${Date.now()}`,
          date: `${todayIso} ${new Date().toTimeString().slice(0, 5)}`,
          channel: 'Note' as const,
          summary: `Converted to Visa application (${visaRecord.visaCategory} · ${visaRecord.passportNo || visaRecord.id}).`,
          byUserId: currentUserAccount.uid,
          byUserName: currentUserAccount.displayName,
        },
        ...(convertingCustomerForVisa.followupLogs || []),
      ].slice(0, 100),
      updatedAt: nowIso,
    };
    handleSaveCustomerFollowup(converted);
    setConvertingCustomerForVisa(null);
  };

  const handleAddVisa = (newVisa: VisaFollowup) => {
    setVisas(prev => [newVisa, ...(Array.isArray(prev) ? prev : [])]);
    saveVisaToFirestore(newVisa);
    markCustomerConvertedToVisa(newVisa);
  };

  const handleAddBatchVisas = (newVisas: VisaFollowup[]) => {
    if (!newVisas || newVisas.length === 0) return;
    setVisas(prev => [...newVisas, ...(Array.isArray(prev) ? prev : [])]);
    newVisas.forEach(v => saveVisaToFirestore(v));
    markCustomerConvertedToVisa(newVisas[0]);
  };

  const handleUpdateVisa = (updatedVisa: VisaFollowup) => {
    setVisas(prev => (Array.isArray(prev) ? prev : []).map(v => v.id === updatedVisa.id ? updatedVisa : v));
    if (detailModalVisa && detailModalVisa.id === updatedVisa.id) {
      setDetailModalVisa(updatedVisa);
    }
    setEditingVisa(null);
    saveVisaToFirestore(updatedVisa);
  };

  const handleDeleteVisa = (id: string) => {
    const targetVisa = visas.find(v => v.id === id);
    const nameLabel = targetVisa ? `${targetVisa.firstName} ${targetVisa.lastName}`.trim() : 'this visa record';
    const passportLabel = targetVisa?.passportNo ? ` (${targetVisa.passportNo})` : '';
    setConfirmModal({
      isOpen: true,
      title: 'Delete Visa Application',
      message: `Are you sure you want to delete the visa entry for ${nameLabel}${passportLabel}? This action cannot be undone.`,
      confirmLabel: 'Delete Visa Record',
      onConfirm: () => {
        setVisas(prev => prev.filter(v => v.id !== id));
        if (detailModalVisa && detailModalVisa.id === id) {
          setDetailModalVisa(null);
        }
        deleteVisaFromFirestore(id);
      }
    });
  };

  const handleUpdateVisaStatus = (
    id: string,
    newStatus: VisaStatus,
    icpFileNo?: string,
    lastCheckedAt?: string,
    expiryDate?: string,
    entryDate?: string
  ) => {
    let targetUpdated: VisaFollowup | undefined;
    setVisas(visas.map(v => {
      if (v.id === id) {
        targetUpdated = {
          ...v,
          status: newStatus,
          ...(icpFileNo ? { icpFileNo } : {}),
          ...(lastCheckedAt ? { lastCheckedAt } : {}),
          ...(expiryDate ? { expiryDate } : {}),
          ...(entryDate ? { entryDate } : {})
        };
        return targetUpdated;
      }
      return v;
    }));
    if (targetUpdated) {
      if (detailModalVisa && detailModalVisa.id === id) {
        setDetailModalVisa(targetUpdated);
      }
      saveVisaToFirestore(targetUpdated);
    }
  };

  const handleUpdateVisaPaymentStatus = (id: string, paymentStatus: VisaPaymentStatus) => {
    let targetUpdated: VisaFollowup | undefined;
    setVisas(visas.map(v => {
      if (v.id === id) {
        targetUpdated = {
          ...v,
          paymentStatus
        };
        return targetUpdated;
      }
      return v;
    }));
    if (targetUpdated) {
      if (detailModalVisa && detailModalVisa.id === id) {
        setDetailModalVisa(targetUpdated);
      }
      saveVisaToFirestore(targetUpdated);
    }
  };

  // Comment Handlers
  const handleAddComment = (text: string, author: string) => {
    if (!commentsModalItem) return;
    const newComment: ActivityComment = {
      id: `c-${Date.now()}`,
      targetType: commentsTargetType,
      targetId: commentsModalItem.id,
      author,
      text,
      timestamp: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    };
    setComments([newComment, ...comments]);
    saveCommentToFirestore(newComment);
  };

  // Expense Handlers
  const handleAddExpense = (newExpense: ExpenseItem) => {
    setExpenses(prev => [newExpense, ...prev]);
    saveExpenseToFirestore(newExpense);
  };

  const handleUpdateExpense = (updatedExpense: ExpenseItem) => {
    setExpenses(prev => prev.map(e => e.id === updatedExpense.id ? updatedExpense : e));
    saveExpenseToFirestore(updatedExpense);
  };

  const handleDeleteExpense = (id: string) => {
    setExpenses(prev => prev.filter(e => e.id !== id));
    deleteExpenseFromFirestore(id);
  };

  // Sales Commission Handlers
  const handleSaveCommission = async (
    commission: SalesCommission,
    options?: { preserveStatusIfExists?: boolean }
  ) => {
    const isAdminUser = currentUserAccount?.role === 'Admin';
    const existing = commissions.find(c => c.id === commission.id);
    if (existing && !isAdminUser && existing.status !== 'Pending') {
      return;
    }
    const mergedCommission: SalesCommission = existing
      ? {
          ...commission,
          createdAt: existing.createdAt,
          createdBy: existing.createdBy,
          status:
            options?.preserveStatusIfExists && existing.status
              ? existing.status
              : commission.status,
        }
      : commission;

    setCommissions(prev => {
      const exists = prev.some(c => c.id === mergedCommission.id);
      const next = exists
        ? prev.map(c => (c.id === mergedCommission.id ? mergedCommission : c))
        : [mergedCommission, ...prev];
      return next.sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
    });
    await saveSalesCommissionToFirestore(mergedCommission, {
      preserveStatusIfExists: options?.preserveStatusIfExists,
      isAdmin: isAdminUser,
    });
  };

  const handleUpdateCommissionStatus = async (id: string, status: CommissionStatus) => {
    setCommissions(prev =>
      prev.map(c => (c.id === id ? { ...c, status, updatedAt: new Date().toISOString() } : c))
    );
    await updateSalesCommissionStatus(id, status);
  };

  const handleDeleteCommission = async (id: string) => {
    setCommissions(prev => prev.filter(c => c.id !== id));
    await deleteSalesCommissionFromFirestore(id);
  };

  // Customer Follow-up Database Handlers
  const handleSaveCustomerFollowup = async (customer: CustomerFollowup) => {
    setCustomerFollowups(prev => {
      const exists = prev.some(c => c.id === customer.id);
      const next = exists
        ? prev.map(c => (c.id === customer.id ? customer : c))
        : [customer, ...prev];
      return next.sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
    });
    await saveCustomerFollowupToFirestore(customer);
  };

  const handleBatchImportCustomers = async (batchList: CustomerFollowup[]) => {
    if (!batchList.length) return;
    setCustomerFollowups(prev => {
      const existingIds = new Set(prev.map(c => c.id));
      const newItems = batchList.filter(c => !existingIds.has(c.id));
      return [...newItems, ...prev].sort((a, b) =>
        (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
      );
    });
    await Promise.all(batchList.map(c => saveCustomerFollowupToFirestore(c)));
  };

  const handleDeleteCustomerFollowup = async (id: string) => {
    setCustomerFollowups(prev => prev.filter(c => c.id !== id));
    await deleteCustomerFollowupFromFirestore(id);
  };

  // Map comment count
  const commentsCountMap = comments.reduce((acc, c) => {
    acc[c.targetId] = (acc[c.targetId] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  if (!authReady || (firebaseUser && authLoading && !currentUserAccount)) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs font-semibold text-slate-300">Verifying account session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginScreen
        pendingAccount={currentUserAccount}
        authLoading={authLoading}
        authError={authError}
        signedInEmail={firebaseUser?.email || null}
        onClearAuthError={() => setAuthError(null)}
        onPrepareRegistration={(data) => {
          pendingRegistrationRef.current = data;
        }}
        onRetryAccountSetup={async (data) => {
          if (auth.currentUser) {
            pendingRegistrationRef.current = null;
            await provisionSignedInUser(auth.currentUser, data || undefined);
          }
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 flex flex-col font-sans">
      
      {/* Top Application Bar */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        onAddTicket={() => {
          setEditingTicket(null);
          setIsAddTicketOpen(true);
        }}
        onAddVisa={() => {
          setEditingVisa(null);
          setConvertingCustomerForVisa(null);
          setIsAddVisaOpen(true);
        }}
        onResetData={handleResetData}
        ticketCount={tickets.length}
        visaCount={visas.length}
        customerCount={branchScopedCustomerFollowups.length}
        dueFollowupsCount={dueFollowupsCount}
        pendingToSendCount={pendingToSendCount}
        onLogout={handleLogout}
        onOpenCompanySettings={() => setIsCompanySettingsOpen(true)}
        onOpenUserAccounts={() => setIsUserAccountsOpen(true)}
        currentUser={currentUserAccount}
        pendingUsersCount={allUserAccounts.filter(u => u.status === 'Pending').length}
        companyProfile={companyProfile}
        selectedBranch={selectedBranch}
        setSelectedBranch={setSelectedBranch}
        dubaiVisaCount={dubaiVisas.length}
        dubaiTicketCount={dubaiTickets.length}
        negomboVisaCount={negomboVisas.length}
        negomboTicketCount={negomboTickets.length}
      />

      {/* Toast Notification */}
      {toastNotification && (
        <div className="bg-emerald-600 text-white px-4 py-2.5 text-xs font-bold text-center shadow-md animate-fade-in flex items-center justify-center space-x-2 border-b border-emerald-500">
          <span>{toastNotification}</span>
        </div>
      )}

      {/* Firestore Free-Tier Quota Notice */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-xs text-amber-950">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <strong className="font-bold">Firestore Daily Free Read Quota Reached:</strong>{' '}
              Showing locally cached records. Free daily read limits reset automatically tomorrow, or you can upgrade this database in Firebase Console.
            </div>
            <div className="flex items-center space-x-2 shrink-0">
              <a
                href="https://console.firebase.google.com/project/eternal-mark-404716/firestore/databases/ai-studio-travelticketvisa-5ba60ab9-0e51-4e0c-bef2-282568d52a0f/data?openUpgradeDialog=true"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg transition-colors"
              >
                Upgrade Database
              </a>
              <button
                type="button"
                onClick={() => setQuotaExceeded(false)}
                className="px-2 py-1 text-amber-800 hover:bg-amber-200/60 rounded-lg font-semibold cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Branch Context Bar */}
      {selectedBranch === 'Dubai' && (
        <div className="bg-emerald-950 text-white border-b border-emerald-800/70 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2.5">
              <span className="text-lg">🇦🇪</span>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-bold text-emerald-300">Dubai Branch</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-300">Coastal building, Al tawar center Dubai · AED</span>
              </div>
            </div>

            <div className="flex items-center space-x-2 shrink-0">
              <span className="text-[11px] font-mono text-emerald-200 tabular-nums">
                {dubaiVisas.length} Visas · {dubaiTickets.length} Tickets · {dubaiExpenses.length} Expenses
              </span>
              <button
                onClick={() => setSelectedBranch('All')}
                className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-md text-[11px] font-medium transition-colors cursor-pointer"
              >
                All Branches
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedBranch === 'Negombo' && (
        <div className="bg-slate-900 text-white border-b border-blue-900/70 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2.5">
              <span className="text-lg">🇱🇰</span>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-bold text-blue-300">Negombo Branch</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-300">45/1/1 Meerigama Road, Negombo · LKR</span>
              </div>
            </div>

            <div className="flex items-center space-x-2 shrink-0">
              <span className="text-[11px] font-mono text-blue-200 tabular-nums">
                {negomboVisas.length} Visas · {negomboTickets.length} Tickets
              </span>
              <button
                onClick={() => setSelectedBranch('All')}
                className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-md text-[11px] font-medium transition-colors cursor-pointer"
              >
                All Branches
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Screen Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-5">
        
        {activeTab === 'dashboard' && (
          <DashboardOverview
            tickets={selectedBranch === 'Dubai' ? dubaiTickets : selectedBranch === 'Negombo' ? negomboTickets : tickets}
            visas={selectedBranch === 'Dubai' ? dubaiVisas : selectedBranch === 'Negombo' ? negomboVisas : visas}
            expenses={selectedBranch === 'Dubai' ? dubaiExpenses : selectedBranch === 'Negombo' ? negomboExpenses : expenses}
            commissions={commissions}
            customerFollowups={branchScopedCustomerFollowups}
            currentUser={currentUserAccount}
            allUsers={allUserAccounts}
            selectedBranch={selectedBranch}
            onSelectVisaStatusFilter={(st) => setSelectedVisaStatusFilter(st)}
            onSelectTicketStatusFilter={(st) => setSelectedTicketStatusFilter(st)}
            onSelectVisaCategoryFilter={(cat) => setSelectedVisaCategoryFilter(cat)}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onTrackPassenger={(query) => {
              setTrackerSearchQuery(query);
              setActiveTab('tracker');
            }}
            onOpenTicketDetails={(t) => setDetailModalTicket(t)}
            onOpenVisaDetails={(v) => setDetailModalVisa(v)}
            onAddVisa={() => {
              setEditingVisa(null);
              setConvertingCustomerForVisa(null);
              setIsAddVisaOpen(true);
            }}
            onAddTicket={() => {
              setEditingTicket(null);
              setConvertingCustomerForTicket(null);
              setIsAddTicketOpen(true);
            }}
            onAddCustomer={() => {
              setEditingCustomer(null);
              setIsAddCustomerOpen(true);
            }}
            onOpenCustomerLog={(cust) => setLoggingCustomer(cust)}
            onSaveCustomerFollowup={handleSaveCustomerFollowup}
            onOpenAddCommission={(preselectedUid) => {
              setEditingCommission(null);
              setPreselectedCommissionUserId(preselectedUid || null);
              setIsAddCommissionOpen(true);
            }}
            onEditCommission={(comm) => {
              setEditingCommission(comm);
              setPreselectedCommissionUserId(comm.userId);
              setIsAddCommissionOpen(true);
            }}
            onUpdateCommissionStatus={handleUpdateCommissionStatus}
            onDeleteCommission={handleDeleteCommission}
          />
        )}

        {activeTab === 'customers' && currentUserAccount && (
          <CustomerFollowupDatabaseView
            customers={customerFollowups}
            visas={visas}
            tickets={tickets}
            selectedBranch={selectedBranch}
            currentUser={currentUserAccount}
            allUsers={allUserAccounts}
            onSaveCustomer={handleSaveCustomerFollowup}
            onBatchImportCustomers={handleBatchImportCustomers}
            onDeleteCustomer={handleDeleteCustomerFollowup}
            onAddCustomer={() => {
              setEditingCustomer(null);
              setIsAddCustomerOpen(true);
            }}
            onEditCustomer={(cust) => {
              setEditingCustomer(cust);
              setIsAddCustomerOpen(true);
            }}
            onOpenLogModal={(cust) => setLoggingCustomer(cust)}
            onConvertToVisa={(cust) => {
              setEditingVisa(null);
              setConvertingCustomerForVisa(cust);
              setIsAddVisaOpen(true);
            }}
            onConvertToTicket={(cust) => {
              setEditingTicket(null);
              setConvertingCustomerForTicket(cust);
              setIsAddTicketOpen(true);
            }}
          />
        )}

        {activeTab === 'tracker' && (
          <PassengerDossierTracker
            visas={visas}
            tickets={tickets}
            initialSearchQuery={trackerSearchQuery || searchTerm}
            selectedBranchFilter={selectedBranch}
            companyProfile={companyProfile}
            onOpenVisaDetails={(v) => setDetailModalVisa(v)}
            onOpenTicketDetails={(t) => setDetailModalTicket(t)}
            onAddNewVisaForPassenger={(name, passport) => {
              const parts = name.trim().split(' ');
              const firstName = parts[0] || '';
              const lastName = parts.slice(1).join(' ') || '';
              setEditingVisa({
                id: `v-${Date.now()}`,
                firstName,
                lastName,
                passportNo: passport,
                passportExpiry: '',
                nationality: 'SRI LANKAN',
                visaCategory: selectedBranch === 'Dubai' ? '60 Days Single Entry' : '30 Days Single Entry',
                entryDate: 'N/A',
                status: 'In Process',
                submissionDate: new Date().toLocaleDateString('en-GB'),
                createdAt: new Date().toLocaleDateString('en-GB'),
                branch: selectedBranch === 'Dubai' ? 'Dubai' : 'Negombo',
              } as any);
              setIsAddVisaOpen(true);
            }}
            onAddNewTicketForPassenger={(name, passport) => {
              setEditingTicket({
                id: `t-${Date.now()}`,
                tickets: [],
                customer: name,
                supplier: selectedBranch === 'Dubai' ? 'Musafir B2B' : 'AeroConnect Ltd',
                airline: selectedBranch === 'Dubai' ? 'Emirates' : 'SriLankan Airlines',
                flightNo: selectedBranch === 'Dubai' ? 'EK 653' : 'UL 225',
                status: 'Issued / Confirmed',
                reissueCategory: 'Standard Reissue',
                comment: 'New Flight Ticket issued for passenger',
                requestDate: new Date().toLocaleDateString('en-GB'),
                pnr: '',
                totalRefundable: selectedBranch === 'Dubai' ? 1450 : 125000,
                refundAmount: 0,
                serviceFee: 0,
                currency: selectedBranch === 'Dubai' ? 'AED' : 'LKR',
                timeline: [],
                refundReason: 'Flight Ticket Booking',
                createdAt: new Date().toLocaleDateString('en-GB'),
                travelers: [{
                  id: `trv-${Date.now()}`,
                  name: name,
                  ticketNo: '',
                  passportNo: passport
                }],
                itinerary: [],
                branch: selectedBranch === 'Dubai' ? 'Dubai' : 'Negombo'
              });
              setIsAddTicketOpen(true);
            }}
          />
        )}

        {activeTab === 'tickets' && (
          <TicketFollowupTable
            tickets={tickets}
            searchTerm={searchTerm}
            selectedStatusFilter={selectedTicketStatusFilter}
            setSelectedStatusFilter={setSelectedTicketStatusFilter}
            selectedBranchFilter={selectedBranch}
            setSelectedBranchFilter={setSelectedBranch}
            onOpenDetails={(t) => setDetailModalTicket(t)}
            onOpenComments={(t) => {
              setCommentsModalItem(t);
              setCommentsTargetType('ticket');
            }}
            onAddNewTicket={() => {
              setEditingTicket(null);
              setIsAddTicketOpen(true);
            }}
            onEditTicket={(t) => {
              setEditingTicket(t);
              setIsAddTicketOpen(true);
            }}
            onDeleteTicket={handleDeleteTicket}
            onUpdateStatus={handleUpdateTicketStatus}
            onUpdatePaymentStatus={handleUpdateTicketPaymentStatus}
            commentsCountMap={commentsCountMap}
            companyProfile={companyProfile}
          />
        )}

        {activeTab === 'visas' && (
          <VisaFollowupTable
            visas={visas}
            searchTerm={searchTerm}
            selectedStatusFilter={selectedVisaStatusFilter}
            setSelectedStatusFilter={setSelectedVisaStatusFilter}
            selectedCategoryFilter={selectedVisaCategoryFilter}
            setSelectedCategoryFilter={setSelectedVisaCategoryFilter}
            selectedBranchFilter={selectedBranch}
            setSelectedBranchFilter={setSelectedBranch}
            onOpenDetails={(v) => setDetailModalVisa(v)}
            onOpenComments={(v) => {
              setCommentsModalItem(v);
              setCommentsTargetType('visa');
            }}
            onAddNewVisa={() => {
              setEditingVisa(null);
              setIsAddVisaOpen(true);
            }}
            onEditVisa={(v) => {
              setEditingVisa(v);
              setIsAddVisaOpen(true);
            }}
            onDeleteVisa={handleDeleteVisa}
            onUpdateStatus={handleUpdateVisaStatus}
            onUpdatePaymentStatus={handleUpdateVisaPaymentStatus}
            onUpdateVisa={handleUpdateVisa}
            commentsCountMap={commentsCountMap}
            companyProfile={companyProfile}
          />
        )}

        {activeTab === 'accounting' && (
          <FinancialAccountingView
            tickets={selectedBranch === 'Dubai' ? dubaiTickets : selectedBranch === 'Negombo' ? negomboTickets : tickets}
            visas={selectedBranch === 'Dubai' ? dubaiVisas : selectedBranch === 'Negombo' ? negomboVisas : visas}
            expenses={selectedBranch === 'Dubai' ? dubaiExpenses : selectedBranch === 'Negombo' ? negomboExpenses : expenses}
            selectedBranch={selectedBranch}
            companyProfile={companyProfile}
            onOpenTicketDetails={(t) => setDetailModalTicket(t)}
            onOpenVisaDetails={(v) => setDetailModalVisa(v)}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onUpdateTicketPaymentStatus={handleUpdateTicketPaymentStatus}
            onUpdateVisaPaymentStatus={handleUpdateVisaPaymentStatus}
            onAddExpense={handleAddExpense}
            onUpdateExpense={handleUpdateExpense}
            onDeleteExpense={handleDeleteExpense}
          />
        )}

      </main>

      {/* Modals */}
      {detailModalTicket && (
        <TicketDetailModal
          ticket={detailModalTicket}
          onClose={() => setDetailModalTicket(null)}
          onUpdateTicket={handleUpdateTicket}
          onEditTicket={(t) => {
            setDetailModalTicket(null);
            setEditingTicket(t);
            setIsAddTicketOpen(true);
          }}
          onDeleteTicket={(id) => {
            setDetailModalTicket(null);
            handleDeleteTicket(id);
          }}
          onUpdatePaymentStatus={handleUpdateTicketPaymentStatus}
          companyProfile={companyProfile}
        />
      )}

      {detailModalVisa && (
        <VisaDetailModal
          visa={detailModalVisa}
          allVisas={visas}
          onClose={() => setDetailModalVisa(null)}
          onUpdateVisa={handleUpdateVisa}
          onEditVisa={(v) => {
            setDetailModalVisa(null);
            setEditingVisa(v);
            setIsAddVisaOpen(true);
          }}
          onDeleteVisa={(id) => {
            setDetailModalVisa(null);
            handleDeleteVisa(id);
          }}
          onUpdateStatus={handleUpdateVisaStatus}
          onUpdatePaymentStatus={handleUpdateVisaPaymentStatus}
          comments={comments}
          onAddComment={(text, author) => {
            const newComment: ActivityComment = {
              id: `c-${Date.now()}`,
              targetType: 'visa',
              targetId: detailModalVisa.id,
              author,
              text,
              timestamp: new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
            };
            setComments([newComment, ...comments]);
            saveCommentToFirestore(newComment);
          }}
          companyProfile={companyProfile}
        />
      )}

      {commentsModalItem && (
        <CommentsModal
          item={commentsModalItem}
          targetType={commentsTargetType}
          comments={comments}
          onClose={() => setCommentsModalItem(null)}
          onAddComment={handleAddComment}
        />
      )}

      <AddTicketModal
        isOpen={isAddTicketOpen}
        onClose={() => {
          setIsAddTicketOpen(false);
          setEditingTicket(null);
          setConvertingCustomerForTicket(null);
        }}
        onAddTicket={handleAddTicket}
        editingTicket={editingTicket}
        prefillCustomer={convertingCustomerForTicket}
        onUpdateTicket={handleUpdateTicket}
        recordedAgencies={recordedAgencies}
        existingTickets={tickets}
        existingVisas={visas}
        onOpenExistingTicket={(ticket) => {
          setIsAddTicketOpen(false);
          setActiveTab('tickets');
          setDetailModalTicket(ticket);
        }}
        onOpenExistingVisa={(visa) => {
          setIsAddTicketOpen(false);
          setActiveTab('visas');
          setDetailModalVisa(visa);
        }}
        defaultBranch={selectedBranch === 'Dubai' ? 'Dubai' : 'Negombo'}
        currentUser={currentUserAccount}
        allUsers={allUserAccounts}
        onSaveCommission={handleSaveCommission}
      />

      <AddVisaModal
        isOpen={isAddVisaOpen}
        onClose={() => {
          setIsAddVisaOpen(false);
          setEditingVisa(null);
          setConvertingCustomerForVisa(null);
        }}
        onAddVisa={handleAddVisa}
        onAddBatchVisas={handleAddBatchVisas}
        editingVisa={editingVisa}
        prefillCustomer={convertingCustomerForVisa}
        onUpdateVisa={handleUpdateVisa}
        recordedAgencies={recordedAgencies}
        existingVisas={visas}
        existingTickets={tickets}
        onOpenExistingVisa={(visa) => {
          setIsAddVisaOpen(false);
          setActiveTab('visas');
          setDetailModalVisa(visa);
        }}
        onOpenExistingTicket={(ticket) => {
          setIsAddVisaOpen(false);
          setActiveTab('tickets');
          setDetailModalTicket(ticket);
        }}
        defaultBranch={selectedBranch === 'Dubai' ? 'Dubai' : 'Negombo'}
        currentUser={currentUserAccount}
        allUsers={allUserAccounts}
        onSaveCommission={handleSaveCommission}
      />

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmLabel={confirmModal.confirmLabel}
        onConfirm={confirmModal.onConfirm}
        onClose={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
      />

      <CompanySettingsModal
        isOpen={isCompanySettingsOpen}
        onClose={() => setIsCompanySettingsOpen(false)}
        profile={companyProfile}
        onSaveProfile={(newProf) => {
          setCompanyProfile(newProf);
          saveCompanyProfileToFirestore(newProf);
        }}
        onClearAllData={handleClearAllData}
        onResetToDemoData={handleResetToDemoData}
      />

      {currentUserAccount && (
        <UserAccountsModal
          isOpen={isUserAccountsOpen}
          onClose={() => setIsUserAccountsOpen(false)}
          currentUser={currentUserAccount}
          users={allUserAccounts}
          invites={allUserInvites}
          onOpenAddCommissionForUser={(uid) => {
            setEditingCommission(null);
            setPreselectedCommissionUserId(uid);
            setIsAddCommissionOpen(true);
          }}
        />
      )}

      {currentUserAccount && (
        <AddCommissionModal
          isOpen={isAddCommissionOpen}
          onClose={() => {
            setIsAddCommissionOpen(false);
            setEditingCommission(null);
            setPreselectedCommissionUserId(null);
          }}
          currentUser={currentUserAccount}
          users={allUserAccounts}
          tickets={tickets}
          visas={visas}
          preselectedUserId={preselectedCommissionUserId}
          editingCommission={editingCommission}
          defaultBranch={selectedBranch === 'Dubai' ? 'Dubai' : 'Negombo'}
          onSaveCommission={handleSaveCommission}
        />
      )}

      {currentUserAccount && (
        <CustomerFollowupModal
          isOpen={isAddCustomerOpen}
          onClose={() => {
            setIsAddCustomerOpen(false);
            setEditingCustomer(null);
          }}
          onSave={handleSaveCustomerFollowup}
          editingCustomer={editingCustomer}
          defaultBranch={selectedBranch === 'Dubai' ? 'Dubai' : 'Negombo'}
          currentUser={currentUserAccount}
          allUsers={allUserAccounts}
        />
      )}

      {currentUserAccount && (
        <LogFollowupModal
          customer={loggingCustomer}
          onClose={() => setLoggingCustomer(null)}
          onSaveUpdate={handleSaveCustomerFollowup}
          currentUser={currentUserAccount}
        />
      )}

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-3 px-6 text-center text-xs text-slate-500">
        Travel & Visa Followup Management System • Tailored to agency operational workflows
      </footer>

    </div>
  );
}
