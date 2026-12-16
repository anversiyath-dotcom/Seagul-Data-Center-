import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocFromCache,
  deleteDoc,
  onSnapshot,
  getDocs,
  writeBatch,
  updateDoc,
  query,
  where
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, auth } from './firebase';
import { safeGetItem, safeSetItem } from '../utils/safeStorage';
import {
  compressAttachmentDataUrl,
  getDataUrlByteSize,
  MAX_STORAGE_ATTACHMENT_BYTES,
  TARGET_STORAGE_ATTACHMENT_BYTES,
} from '../utils/documentCompression';
import {
  TicketFollowup,
  VisaFollowup,
  ActivityComment,
  CompanyProfile,
  DEFAULT_COMPANY_PROFILE,
  ExpenseItem,
  UserAccount,
  UserInvite,
  UserRole,
  UserBranchAccess,
  UserAccountStatus,
  CommissionBasis,
  CommissionStatus,
  SalesCommission,
  CustomerFollowup
} from '../types';

const TICKETS_COLLECTION = 'tickets';
const VISAS_COLLECTION = 'visas';
const COMMENTS_COLLECTION = 'comments';
const EXPENSES_COLLECTION = 'expenses';
const SETTINGS_COLLECTION = 'settings';
const USERS_COLLECTION = 'users';
const USER_INVITES_COLLECTION = 'userInvites';
const SALES_COMMISSIONS_COLLECTION = 'salesCommissions';
const CUSTOMER_FOLLOWUPS_COLLECTION = 'customerFollowups';
const COMPANY_PROFILE_DOC = 'companyProfile';
const SYSTEM_INIT_DOC = 'systemInit';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'anversiyath@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function buildFirestoreErrorInfo(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function logFirestoreSnapshotError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
}

// Deterministic invite ID from normalized email (68 chars, matches ^[a-zA-Z0-9_-]+$)
export async function emailToInviteId(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(normalized);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return `inv_${hex}`;
  }
  const safe = normalized.replace(/[^a-z0-9]/g, '_').slice(0, 120);
  return `inv_${safe}`;
}

// Recursive helper to strip `undefined` properties for Firestore
function cleanUndefined<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(item => cleanUndefined(item)) as unknown as T;
  }
  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = cleanUndefined(value);
    }
  }
  return cleaned as T;
}

// Subscriptions for real-time live sync
export function subscribeToExpenses(
  onUpdate: (expenses: ExpenseItem[]) => void,
  onError?: (err: Error) => void
) {
  return onSnapshot(collection(db, EXPENSES_COLLECTION), (snapshot) => {
    const list: ExpenseItem[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as ExpenseItem);
    });
    onUpdate(list);
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.LIST, EXPENSES_COLLECTION);
    if (onError) onError(error);
  });
}

export function subscribeToTickets(
  onUpdate: (tickets: TicketFollowup[]) => void,
  onError?: (err: Error) => void
) {
  return onSnapshot(collection(db, TICKETS_COLLECTION), (snapshot) => {
    const list: TicketFollowup[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as TicketFollowup);
    });
    onUpdate(list);
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.LIST, TICKETS_COLLECTION);
    if (onError) onError(error);
  });
}

export function subscribeToVisas(
  onUpdate: (visas: VisaFollowup[]) => void,
  onError?: (err: Error) => void
) {
  return onSnapshot(collection(db, VISAS_COLLECTION), (snapshot) => {
    const list: VisaFollowup[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as VisaFollowup);
    });
    onUpdate(list);
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.LIST, VISAS_COLLECTION);
    if (onError) onError(error);
  });
}

export function subscribeToComments(
  onUpdate: (comments: ActivityComment[]) => void,
  onError?: (err: Error) => void
) {
  return onSnapshot(collection(db, COMMENTS_COLLECTION), (snapshot) => {
    const list: ActivityComment[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as ActivityComment);
    });
    onUpdate(list);
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.LIST, COMMENTS_COLLECTION);
    if (onError) onError(error);
  });
}

export function subscribeToCompanyProfile(
  onUpdate: (profile: CompanyProfile) => void,
  onError?: (err: Error) => void
) {
  const path = `${SETTINGS_COLLECTION}/${COMPANY_PROFILE_DOC}`;
  const docRef = doc(db, SETTINGS_COLLECTION, COMPANY_PROFILE_DOC);
  return onSnapshot(docRef, (docSnap) => {
    if (docSnap.exists()) {
      onUpdate(docSnap.data() as CompanyProfile);
    } else {
      onUpdate(DEFAULT_COMPANY_PROFILE);
    }
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.GET, path);
    if (onError) onError(error);
  });
}

// --- User Accounts & Invites ---
export function subscribeToCurrentUserAccount(
  uid: string,
  onUpdate: (account: UserAccount | null) => void,
  onError?: (err: Error) => void
) {
  const path = `${USERS_COLLECTION}/${uid}`;
  const docRef = doc(db, USERS_COLLECTION, uid);
  return onSnapshot(docRef, (docSnap) => {
    if (docSnap.exists()) {
      onUpdate(docSnap.data() as UserAccount);
    } else {
      onUpdate(null);
    }
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.GET, path);
    if (onError) onError(error);
  });
}

export function subscribeToAllUserAccounts(
  onUpdate: (accounts: UserAccount[]) => void,
  onError?: (err: Error) => void
) {
  return onSnapshot(collection(db, USERS_COLLECTION), (snapshot) => {
    const list: UserAccount[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as UserAccount);
    });
    onUpdate(list);
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.LIST, USERS_COLLECTION);
    if (onError) onError(error);
  });
}

export function subscribeToAllUserInvites(
  onUpdate: (invites: UserInvite[]) => void,
  onError?: (err: Error) => void
) {
  return onSnapshot(collection(db, USER_INVITES_COLLECTION), (snapshot) => {
    const list: UserInvite[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as UserInvite);
    });
    onUpdate(list);
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.LIST, USER_INVITES_COLLECTION);
    if (onError) onError(error);
  });
}

// --- Sales Commissions ---
export function subscribeToUserSalesCommissions(
  uid: string,
  onUpdate: (commissions: SalesCommission[]) => void,
  onError?: (err: Error) => void
) {
  const q = query(collection(db, SALES_COMMISSIONS_COLLECTION), where('userId', '==', uid));
  return onSnapshot(q, (snapshot) => {
    const list: SalesCommission[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as SalesCommission);
    });
    list.sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
    onUpdate(list);
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.LIST, `${SALES_COMMISSIONS_COLLECTION}?userId=${uid}`);
    if (onError) onError(error);
  });
}

export function subscribeToAllSalesCommissions(
  onUpdate: (commissions: SalesCommission[]) => void,
  onError?: (err: Error) => void
) {
  return onSnapshot(collection(db, SALES_COMMISSIONS_COLLECTION), (snapshot) => {
    const list: SalesCommission[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as SalesCommission);
    });
    list.sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
    onUpdate(list);
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.LIST, SALES_COMMISSIONS_COLLECTION);
    if (onError) onError(error);
  });
}

// --- Customer Follow-up Database (Sales CRM) ---
export function subscribeToCustomerFollowups(
  onUpdate: (customers: CustomerFollowup[]) => void,
  onError?: (err: Error) => void
) {
  return onSnapshot(collection(db, CUSTOMER_FOLLOWUPS_COLLECTION), (snapshot) => {
    const list: CustomerFollowup[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as CustomerFollowup);
    });
    list.sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
    onUpdate(list);
  }, (error) => {
    logFirestoreSnapshotError(error, OperationType.LIST, CUSTOMER_FOLLOWUPS_COLLECTION);
    if (onError) onError(error);
  });
}

export function calculateCommissionAmount(
  basis: CommissionBasis | undefined,
  rate: number | undefined,
  saleAmount: number = 0,
  profitAmount: number = 0
): number {
  const numericRate = Number(rate) || 0;
  if (!basis || basis === 'none' || numericRate <= 0) return 0;
  if (basis === 'fixed') return Math.max(0, Math.round(numericRate * 100) / 100);
  if (basis === 'sales_percent') {
    const base = Math.max(0, Number(saleAmount) || 0);
    return Math.max(0, Math.round((base * numericRate) / 100 * 100) / 100);
  }
  if (basis === 'profit_percent') {
    const base = Math.max(0, Number(profitAmount) || 0);
    return Math.max(0, Math.round((base * numericRate) / 100 * 100) / 100);
  }
  return 0;
}

export interface RegistrationFormData {
  displayName: string;
  phone?: string;
  jobTitle?: string;
  branchAccess: UserBranchAccess;
}

export function isQuotaExceededError(error: unknown): boolean {
  const raw = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    raw.includes('quota exceeded') ||
    raw.includes('resource-exhausted') ||
    raw.includes('free daily read units') ||
    raw.includes('quota metric')
  );
}

export function formatReadableFirestoreError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (isQuotaExceededError(error)) {
    return 'Daily Firestore free-tier read quota has been reached. Quota resets automatically tomorrow, or you can upgrade the database in Firebase Console.';
  }
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.includes('Missing or insufficient permissions') || parsed.error.includes('permission-denied')) {
        return 'Permission denied by database security rules. Please verify you are signed in with an authorized, verified Google account.';
      }
      if (parsed.error.includes('client is offline') || parsed.error.includes('unavailable')) {
        return 'Unable to reach the database from this computer. Please check your internet connection or firewall and try again.';
      }
      return parsed.error;
    }
  } catch {
    // Not JSON, return original message
  }
  if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
    return 'Permission denied by database security rules. Please verify your account permissions and try again.';
  }
  return raw;
}

export async function ensureOrCreateUserAccount(
  user: User,
  registrationData?: RegistrationFormData
): Promise<UserAccount> {
  const path = `${USERS_COLLECTION}/${user.uid}`;
  const rawEmail = user.email || user.providerData?.find(p => p?.email)?.email || '';
  const email = rawEmail.trim().toLowerCase().slice(0, 254);

  if (!email || !email.includes('@')) {
    throw new Error('Your Google account did not return an email address. Please sign in with a valid Google account.');
  }

  if (user.emailVerified === false) {
    throw new Error('Your Google email address is not verified. Please verify your email or use a standard verified Google account.');
  }

  const userCacheKey = `tf_cached_user_${user.uid}`;

  try {
    const userRef = doc(db, USERS_COLLECTION, user.uid);
    let existingSnap;
    try {
      existingSnap = await getDoc(userRef);
    } catch (readErr) {
      if (isQuotaExceededError(readErr)) {
        try {
          const cachedSnap = await getDocFromCache(userRef);
          if (cachedSnap.exists()) {
            const cachedAccount = cachedSnap.data() as UserAccount;
            safeSetItem(userCacheKey, cachedAccount);
            return cachedAccount;
          }
        } catch {
          // Ignore cache miss
        }
        const localCached = safeGetItem<UserAccount | null>(userCacheKey, null);
        if (localCached && localCached.uid === user.uid) {
          return localCached;
        }
        if (email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
          const now = new Date().toISOString();
          return {
            uid: user.uid,
            email,
            displayName: (user.displayName || 'Admin').slice(0, 120),
            role: 'Admin',
            branchAccess: 'All',
            status: 'Active',
            createdAt: now,
            updatedAt: now,
            createdBy: user.uid,
          };
        }
      }
      throw readErr;
    }

    if (existingSnap.exists()) {
      const existingAccount = existingSnap.data() as UserAccount;
      safeSetItem(userCacheKey, existingAccount);
      if (existingAccount.status === 'Pending' && registrationData?.displayName?.trim()) {
        const now = new Date().toISOString();
        const updatedFields = {
          displayName: registrationData.displayName.trim().slice(0, 120),
          phone: (registrationData.phone || existingAccount.phone || '').trim().slice(0, 40),
          jobTitle: (registrationData.jobTitle || existingAccount.jobTitle || '').trim().slice(0, 80),
          updatedAt: now,
        };
        await updateDoc(userRef, updatedFields);
        const merged = { ...existingAccount, ...updatedFields };
        safeSetItem(userCacheKey, merged);
        return merged;
      }
      return existingAccount;
    }

    const now = new Date().toISOString();
    const isBootstrappedAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    // Check if an Admin pre-created an invite for this email
    const inviteId = await emailToInviteId(email);
    const inviteRef = doc(db, USER_INVITES_COLLECTION, inviteId);
    let pendingInvite: UserInvite | null = null;
    try {
      const inviteSnap = await getDoc(inviteRef);
      if (inviteSnap.exists()) {
        const inv = inviteSnap.data() as UserInvite;
        if (inv.status === 'Pending' && inv.email.toLowerCase() === email) {
          pendingInvite = inv;
        }
      }
    } catch {
      // No invite accessible or none exists
    }

    const fallbackName = email.split('@')[0] || 'Staff User';
    const rawName = (registrationData?.displayName || pendingInvite?.displayName || user.displayName || fallbackName).trim();
    const displayName = (rawName || fallbackName).slice(0, 120);
    const phone = (registrationData?.phone || pendingInvite?.phone || '').trim().slice(0, 40);
    const jobTitle = (registrationData?.jobTitle || pendingInvite?.jobTitle || '').trim().slice(0, 80);
    const photoURL = (user.photoURL || '').trim().slice(0, 1000);

    if (pendingInvite) {
      const newAccount: UserAccount = cleanUndefined({
        uid: user.uid,
        email,
        displayName,
        ...(phone ? { phone } : {}),
        ...(jobTitle ? { jobTitle } : {}),
        ...(photoURL ? { photoURL } : {}),
        role: pendingInvite.role,
        branchAccess: pendingInvite.branchAccess,
        status: 'Active',
        inviteId: pendingInvite.id,
        ...(pendingInvite.commissionBasis ? { commissionBasis: pendingInvite.commissionBasis } : {}),
        ...(pendingInvite.commissionRate !== undefined ? { commissionRate: pendingInvite.commissionRate } : {}),
        ...(pendingInvite.commissionCurrency ? { commissionCurrency: pendingInvite.commissionCurrency } : {}),
        createdAt: now,
        updatedAt: now,
        createdBy: pendingInvite.createdBy,
      });

      const batch = writeBatch(db);
      batch.set(userRef, newAccount);
      batch.update(inviteRef, { status: 'Claimed', updatedAt: now });
      await batch.commit();
      safeSetItem(userCacheKey, newAccount);
      return newAccount;
    }

    const newAccount: UserAccount = cleanUndefined({
      uid: user.uid,
      email,
      displayName,
      ...(phone ? { phone } : {}),
      ...(jobTitle ? { jobTitle } : {}),
      ...(photoURL ? { photoURL } : {}),
      role: isBootstrappedAdmin ? 'Admin' : 'Staff',
      branchAccess: isBootstrappedAdmin ? 'All' : (registrationData?.branchAccess || 'Negombo'),
      status: isBootstrappedAdmin ? 'Active' : 'Pending',
      createdAt: now,
      updatedAt: now,
      createdBy: user.uid,
    });

    await setDoc(userRef, newAccount);
    safeSetItem(userCacheKey, newAccount);
    return newAccount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createUserAccountInvite(params: {
  email: string;
  displayName: string;
  phone?: string;
  jobTitle?: string;
  role: UserRole;
  branchAccess: UserBranchAccess;
  commissionBasis?: CommissionBasis;
  commissionRate?: number;
  commissionCurrency?: string;
  createdByUid: string;
}): Promise<UserInvite> {
  const email = params.email.trim().toLowerCase().slice(0, 254);
  const inviteId = await emailToInviteId(email);
  const path = `${USER_INVITES_COLLECTION}/${inviteId}`;
  const now = new Date().toISOString();
  const inviteRef = doc(db, USER_INVITES_COLLECTION, inviteId);

  try {
    let existingCreatedAt = now;
    let existingCreatedBy = params.createdByUid;
    let existingEmail = email;

    const existingSnap = await getDoc(inviteRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Partial<UserInvite>;
      if (existingData.createdAt) existingCreatedAt = existingData.createdAt;
      if (existingData.createdBy) existingCreatedBy = existingData.createdBy;
      if (existingData.email) existingEmail = existingData.email;
    }

    const invite: UserInvite = cleanUndefined({
      id: inviteId,
      email: existingEmail,
      displayName: params.displayName.trim().slice(0, 120),
      ...(params.phone?.trim() ? { phone: params.phone.trim().slice(0, 40) } : {}),
      ...(params.jobTitle?.trim() ? { jobTitle: params.jobTitle.trim().slice(0, 80) } : {}),
      role: params.role,
      branchAccess: params.branchAccess,
      status: 'Pending',
      ...(params.commissionBasis ? { commissionBasis: params.commissionBasis } : {}),
      ...(params.commissionRate !== undefined && !isNaN(params.commissionRate)
        ? { commissionRate: Math.max(0, Number(params.commissionRate)) }
        : {}),
      ...(params.commissionCurrency?.trim()
        ? { commissionCurrency: params.commissionCurrency.trim().slice(0, 16) }
        : {}),
      createdAt: existingCreatedAt,
      updatedAt: now,
      createdBy: existingCreatedBy,
    });

    await setDoc(inviteRef, invite);
    return invite;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserAccountByAdmin(
  uid: string,
  updates: {
    displayName?: string;
    phone?: string;
    jobTitle?: string;
    role?: UserRole;
    branchAccess?: UserBranchAccess;
    status?: UserAccountStatus;
    commissionBasis?: CommissionBasis;
    commissionRate?: number;
    commissionCurrency?: string;
  }
) {
  const path = `${USERS_COLLECTION}/${uid}`;
  try {
    const payload: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (updates.displayName !== undefined) payload.displayName = updates.displayName.trim().slice(0, 120);
    if (updates.phone !== undefined) payload.phone = updates.phone.trim().slice(0, 40);
    if (updates.jobTitle !== undefined) payload.jobTitle = updates.jobTitle.trim().slice(0, 80);
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.branchAccess !== undefined) payload.branchAccess = updates.branchAccess;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.commissionBasis !== undefined) payload.commissionBasis = updates.commissionBasis;
    if (updates.commissionRate !== undefined && !isNaN(updates.commissionRate)) {
      payload.commissionRate = Math.max(0, Number(updates.commissionRate));
    }
    if (updates.commissionCurrency !== undefined) {
      payload.commissionCurrency = updates.commissionCurrency.trim().slice(0, 16);
    }

    await updateDoc(doc(db, USERS_COLLECTION, uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOwnUserProfile(
  uid: string,
  updates: {
    displayName: string;
    phone?: string;
    jobTitle?: string;
  }
) {
  const path = `${USERS_COLLECTION}/${uid}`;
  try {
    await updateDoc(doc(db, USERS_COLLECTION, uid), {
      displayName: updates.displayName.trim().slice(0, 120),
      phone: (updates.phone || '').trim().slice(0, 40),
      jobTitle: (updates.jobTitle || '').trim().slice(0, 80),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserInvite(inviteId: string) {
  const path = `${USER_INVITES_COLLECTION}/${inviteId}`;
  try {
    await deleteDoc(doc(db, USER_INVITES_COLLECTION, inviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteUserAccount(uid: string) {
  const path = `${USERS_COLLECTION}/${uid}`;
  try {
    await deleteDoc(doc(db, USERS_COLLECTION, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function ensureDataUrlUnder100KB(value?: string): Promise<string | undefined> {
  if (!value || !value.startsWith('data:')) return value;
  if (getDataUrlByteSize(value) <= MAX_STORAGE_ATTACHMENT_BYTES) return value;
  const compressed = await compressAttachmentDataUrl(value, TARGET_STORAGE_ATTACHMENT_BYTES);
  return compressed.dataUrl;
}

async function prepareTicketForSave(ticket: TicketFollowup): Promise<TicketFollowup> {
  if (!ticket.ticketAttachment?.startsWith('data:')) return ticket;
  const compressedTicketAttachment = await ensureDataUrlUnder100KB(ticket.ticketAttachment);
  return {
    ...ticket,
    ticketAttachment: compressedTicketAttachment,
  };
}

async function prepareVisaForSave(visa: VisaFollowup): Promise<VisaFollowup> {
  const [photoAttachment, passportAttachment, visaAttachment, groupMembers] = await Promise.all([
    ensureDataUrlUnder100KB(visa.photoAttachment),
    ensureDataUrlUnder100KB(visa.passportAttachment),
    ensureDataUrlUnder100KB(visa.visaAttachment),
    Array.isArray(visa.groupMembers)
      ? Promise.all(
          visa.groupMembers.map(async (m) =>
            m.passportAttachment?.startsWith('data:')
              ? { ...m, passportAttachment: await ensureDataUrlUnder100KB(m.passportAttachment) }
              : m
          )
        )
      : Promise.resolve(visa.groupMembers),
  ]);

  return {
    ...visa,
    photoAttachment,
    passportAttachment,
    visaAttachment,
    groupMembers,
  };
}

// Single Item Mutations
export async function saveTicketToFirestore(ticket: TicketFollowup) {
  const path = `${TICKETS_COLLECTION}/${ticket.id}`;
  try {
    const preparedTicket = await prepareTicketForSave(ticket);
    const docRef = doc(db, TICKETS_COLLECTION, preparedTicket.id);
    await setDoc(docRef, cleanUndefined(preparedTicket), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTicketFromFirestore(id: string) {
  const path = `${TICKETS_COLLECTION}/${id}`;
  try {
    const docRef = doc(db, TICKETS_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveVisaToFirestore(visa: VisaFollowup) {
  const path = `${VISAS_COLLECTION}/${visa.id}`;
  try {
    const preparedVisa = await prepareVisaForSave(visa);
    const docRef = doc(db, VISAS_COLLECTION, preparedVisa.id);
    await setDoc(docRef, cleanUndefined(preparedVisa), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteVisaFromFirestore(id: string) {
  const path = `${VISAS_COLLECTION}/${id}`;
  try {
    const docRef = doc(db, VISAS_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveExpenseToFirestore(expense: ExpenseItem) {
  const path = `${EXPENSES_COLLECTION}/${expense.id}`;
  try {
    const docRef = doc(db, EXPENSES_COLLECTION, expense.id);
    await setDoc(docRef, cleanUndefined(expense), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteExpenseFromFirestore(id: string) {
  const path = `${EXPENSES_COLLECTION}/${id}`;
  try {
    const docRef = doc(db, EXPENSES_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCommentToFirestore(comment: ActivityComment) {
  const path = `${COMMENTS_COLLECTION}/${comment.id}`;
  try {
    const docRef = doc(db, COMMENTS_COLLECTION, comment.id);
    await setDoc(docRef, cleanUndefined(comment), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCompanyProfileToFirestore(profile: CompanyProfile) {
  const path = `${SETTINGS_COLLECTION}/${COMPANY_PROFILE_DOC}`;
  try {
    const docRef = doc(db, SETTINGS_COLLECTION, COMPANY_PROFILE_DOC);
    await setDoc(docRef, cleanUndefined(profile), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSalesCommissionToFirestore(
  commission: SalesCommission,
  options?: { preserveStatusIfExists?: boolean; isAdmin?: boolean }
) {
  const path = `${SALES_COMMISSIONS_COLLECTION}/${commission.id}`;
  try {
    const docRef = doc(db, SALES_COMMISSIONS_COLLECTION, commission.id);
    let payload: SalesCommission = { ...commission };
    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Partial<SalesCommission>;
        if (!options?.isAdmin && existingData.status && existingData.status !== 'Pending') {
          // Non-admin booking edit should not fail on already Approved/Paid commissions
          return;
        }
        payload = {
          ...commission,
          createdAt: existingData.createdAt || commission.createdAt,
          createdBy: existingData.createdBy || commission.createdBy,
          status:
            options?.preserveStatusIfExists && existingData.status
              ? existingData.status
              : commission.status,
        };
      }
    } catch {
      // Proceed if pre-read is unavailable (e.g. non-existent doc where get requires resource check)
    }
    await setDoc(docRef, cleanUndefined(payload), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateSalesCommissionStatus(id: string, status: CommissionStatus) {
  const path = `${SALES_COMMISSIONS_COLLECTION}/${id}`;
  try {
    await updateDoc(doc(db, SALES_COMMISSIONS_COLLECTION, id), {
      status,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSalesCommissionFromFirestore(id: string) {
  const path = `${SALES_COMMISSIONS_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, SALES_COMMISSIONS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeCustomerFollowupPayload(customer: CustomerFollowup): CustomerFollowup {
  const logs = Array.isArray(customer.followupLogs)
    ? customer.followupLogs.slice(0, 100).map((l) => ({
        id: String(l.id || `log-${Date.now()}`).slice(0, 128),
        date: String(l.date || '').slice(0, 32),
        channel: l.channel,
        summary: String(l.summary || '').trim().slice(0, 500),
        ...(l.outcome?.trim() ? { outcome: l.outcome.trim().slice(0, 200) } : {}),
        ...(l.nextFollowupDate?.trim() ? { nextFollowupDate: l.nextFollowupDate.trim().slice(0, 32) } : {}),
        byUserId: String(l.byUserId || '').slice(0, 128),
        byUserName: String(l.byUserName || '').trim().slice(0, 120),
      }))
    : undefined;

  const trimmedAssignedId = customer.assignedUserId?.trim();
  const validAssignedId =
    trimmedAssignedId && /^[a-zA-Z0-9_-]{1,128}$/.test(trimmedAssignedId)
      ? trimmedAssignedId
      : undefined;

  return cleanUndefined({
    id: String(customer.id).slice(0, 128),
    fullName: String(customer.fullName || 'Customer').trim().slice(0, 120),
    ...(customer.companyName?.trim() ? { companyName: customer.companyName.trim().slice(0, 120) } : {}),
    customerType: customer.customerType === 'Agency' ? 'Agency' : 'Customer',
    phone: String(customer.phone || 'N/A').trim().slice(0, 40),
    ...(customer.whatsapp?.trim() ? { whatsapp: customer.whatsapp.trim().slice(0, 40) } : {}),
    ...(customer.email?.trim() ? { email: customer.email.trim().slice(0, 254) } : {}),
    ...(customer.nationality?.trim() ? { nationality: customer.nationality.trim().slice(0, 80) } : {}),
    branch: customer.branch === 'Dubai' ? 'Dubai' : 'Negombo',
    interestedService: customer.interestedService || 'Visa',
    ...(customer.serviceDetails?.trim() ? { serviceDetails: customer.serviceDetails.trim().slice(0, 300) } : {}),
    ...(customer.leadSource?.trim() ? { leadSource: customer.leadSource.trim().slice(0, 80) } : {}),
    stage: customer.stage || 'New Lead',
    priority: customer.priority || 'Warm',
    ...(customer.pendingToSend !== undefined
      ? { pendingToSend: Boolean(customer.pendingToSend) }
      : customer.stage === 'Pending to Send'
      ? { pendingToSend: true }
      : {}),
    ...((customer.pendingToSend || customer.stage === 'Pending to Send') && customer.pendingSendItem?.trim()
      ? { pendingSendItem: customer.pendingSendItem.trim().slice(0, 160) }
      : {}),
    ...(customer.estimatedValue !== undefined && !isNaN(Number(customer.estimatedValue))
      ? { estimatedValue: Math.max(0, Number(customer.estimatedValue)) }
      : {}),
    currency: String(customer.currency || (customer.branch === 'Dubai' ? 'AED' : 'LKR')).trim().slice(0, 16) || 'AED',
    ...(customer.nextFollowupDate?.trim() ? { nextFollowupDate: customer.nextFollowupDate.trim().slice(0, 32) } : {}),
    ...(customer.lastContactedAt?.trim() ? { lastContactedAt: customer.lastContactedAt.trim().slice(0, 32) } : {}),
    ...(validAssignedId ? { assignedUserId: validAssignedId } : {}),
    ...(customer.assignedUserName?.trim() ? { assignedUserName: customer.assignedUserName.trim().slice(0, 120) } : {}),
    ...(customer.notes?.trim() ? { notes: customer.notes.trim().slice(0, 2000) } : {}),
    ...(logs && logs.length > 0 ? { followupLogs: logs } : {}),
    ...(customer.linkedVisaId?.trim() ? { linkedVisaId: customer.linkedVisaId.trim().slice(0, 128) } : {}),
    ...(customer.linkedTicketId?.trim() ? { linkedTicketId: customer.linkedTicketId.trim().slice(0, 128) } : {}),
    createdAt: String(customer.createdAt || new Date().toISOString()).slice(0, 64),
    updatedAt: String(customer.updatedAt || new Date().toISOString()).slice(0, 64),
    createdBy: String(customer.createdBy || auth.currentUser?.uid || '').slice(0, 128),
  });
}

export async function saveCustomerFollowupToFirestore(customer: CustomerFollowup) {
  const path = `${CUSTOMER_FOLLOWUPS_COLLECTION}/${customer.id}`;
  try {
    const docRef = doc(db, CUSTOMER_FOLLOWUPS_COLLECTION, customer.id);
    let payload = sanitizeCustomerFollowupPayload(customer);
    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Partial<CustomerFollowup>;
        payload = sanitizeCustomerFollowupPayload({
          ...customer,
          createdAt: existingData.createdAt || customer.createdAt,
          createdBy: existingData.createdBy || customer.createdBy,
        });
      }
    } catch {
      // Proceed on fresh write
    }
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCustomerFollowupFromFirestore(id: string) {
  const path = `${CUSTOMER_FOLLOWUPS_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, CUSTOMER_FOLLOWUPS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Ensure database is initialized without demo data (skipped once cached locally)
export async function checkAndSeedInitialDataIfNeeded(
  _initialTickets: TicketFollowup[],
  _initialVisas: VisaFollowup[],
  _initialComments: ActivityComment[]
) {
  if (safeGetItem<boolean>('tf_system_init_done', false)) {
    return;
  }
  try {
    const initRef = doc(db, SETTINGS_COLLECTION, SYSTEM_INIT_DOC);
    await setDoc(initRef, { initialized: true, timestamp: new Date().toISOString() }, { merge: true });
    safeSetItem('tf_system_init_done', true);
  } catch (error) {
    console.error("Error setting system init:", error);
  }
}

// Helper to determine if a visa record belongs to Dubai branch
export function isLegitimateDubaiVisa(v: VisaFollowup): boolean {
  if (!v) return false;
  return v.branch === 'Dubai';
}

// Helper to determine if a ticket belongs to Dubai branch
export function isLegitimateDubaiTicket(t: TicketFollowup): boolean {
  if (!t) return false;
  return t.branch === 'Dubai';
}

// Safe no-op functions ensuring no automated background overwrite or reassignment occurs
export async function restoreAllSriLankaBranchRecords(): Promise<{ visasRestored: number; ticketsRestored: number }> {
  return { visasRestored: 0, ticketsRestored: 0 };
}

export async function restoreAndEnsureDubaiBranchData(): Promise<{ visasAdded: number; ticketsAdded: number; expensesAdded: number }> {
  return { visasAdded: 0, ticketsAdded: 0, expensesAdded: 0 };
}

// Batch Clear / Seed Operations
export async function clearAllFirestoreData() {
  try {
    const ticketSnap = await getDocs(collection(db, TICKETS_COLLECTION));
    const ticketBatch = writeBatch(db);
    ticketSnap.forEach(d => ticketBatch.delete(d.ref));
    await ticketBatch.commit();

    const visaSnap = await getDocs(collection(db, VISAS_COLLECTION));
    const visaBatch = writeBatch(db);
    visaSnap.forEach(d => visaBatch.delete(d.ref));
    await visaBatch.commit();

    const commentSnap = await getDocs(collection(db, COMMENTS_COLLECTION));
    const commentBatch = writeBatch(db);
    commentSnap.forEach(d => commentBatch.delete(d.ref));
    await commentBatch.commit();

    const expenseSnap = await getDocs(collection(db, EXPENSES_COLLECTION));
    const expenseBatch = writeBatch(db);
    expenseSnap.forEach(d => expenseBatch.delete(d.ref));
    await expenseBatch.commit();

    const initRef = doc(db, SETTINGS_COLLECTION, SYSTEM_INIT_DOC);
    await setDoc(initRef, { initialized: true, cleared: true, timestamp: new Date().toISOString() }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'all_collections');
  }
}

export async function seedDemoFirestoreData(
  tickets: TicketFollowup[],
  visas: VisaFollowup[],
  comments: ActivityComment[]
) {
  try {
    await clearAllFirestoreData();

    const ticketBatch = writeBatch(db);
    tickets.forEach(t => {
      const docRef = doc(db, TICKETS_COLLECTION, t.id);
      ticketBatch.set(docRef, cleanUndefined(t));
    });
    await ticketBatch.commit();

    const visaBatch = writeBatch(db);
    visas.forEach(v => {
      const docRef = doc(db, VISAS_COLLECTION, v.id);
      visaBatch.set(docRef, cleanUndefined(v));
    });
    await visaBatch.commit();

    const commentBatch = writeBatch(db);
    comments.forEach(c => {
      const docRef = doc(db, COMMENTS_COLLECTION, c.id);
      commentBatch.set(docRef, cleanUndefined(c));
    });
    await commentBatch.commit();

    const initRef = doc(db, SETTINGS_COLLECTION, SYSTEM_INIT_DOC);
    await setDoc(initRef, { initialized: true, timestamp: new Date().toISOString() }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_demo');
  }
}
