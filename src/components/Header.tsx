import React from 'react';
import { FileText, LayoutDashboard, Plus, Search, ArrowRightLeft, LogOut, Users, Building2, Calculator, UserCheck, Contact } from 'lucide-react';
import { SeagullLogo } from './SeagullLogo';
import { CompanyProfile, BranchFilter, UserAccount } from '../types';

interface HeaderProps {
  activeTab: 'dashboard' | 'tickets' | 'visas' | 'customers' | 'accounting' | 'tracker';
  setActiveTab: (tab: 'dashboard' | 'tickets' | 'visas' | 'customers' | 'accounting' | 'tracker') => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  onAddTicket: () => void;
  onAddVisa: () => void;
  onResetData?: () => void;
  ticketCount: number;
  visaCount: number;
  customerCount?: number;
  dueFollowupsCount?: number;
  pendingToSendCount?: number;
  onLogout?: () => void;
  onOpenCompanySettings?: () => void;
  onOpenUserAccounts?: () => void;
  currentUser?: UserAccount | null;
  pendingUsersCount?: number;
  companyProfile?: CompanyProfile;
  selectedBranch: BranchFilter;
  setSelectedBranch: (branch: BranchFilter) => void;
  dubaiVisaCount?: number;
  dubaiTicketCount?: number;
  negomboVisaCount?: number;
  negomboTicketCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  searchTerm,
  setSearchTerm,
  onAddTicket,
  onAddVisa,
  onResetData,
  ticketCount,
  visaCount,
  customerCount = 0,
  dueFollowupsCount = 0,
  pendingToSendCount = 0,
  onLogout,
  onOpenCompanySettings,
  onOpenUserAccounts,
  currentUser,
  pendingUsersCount = 0,
  companyProfile,
  selectedBranch,
  setSelectedBranch,
  dubaiVisaCount = 0,
  dubaiTicketCount = 0,
  negomboVisaCount = 0,
  negomboTicketCount = 0,
}) => {
  const isBranchLocked = Boolean(
    currentUser && currentUser.role !== 'Admin' && currentUser.branchAccess !== 'All'
  );
  return (
    <header className="bg-slate-900 text-white shadow-md sticky top-0 z-30 border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Row 1: Brand, Branch Switcher & Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 border-b border-slate-800/80">
          {/* Logo & Brand */}
          <div className="flex items-center space-x-3 shrink-0">
            <button
              type="button"
              onClick={onOpenCompanySettings}
              title="Click to view or upload original logo"
              className="bg-white p-1 rounded-xl shadow-md hover:ring-2 hover:ring-blue-400 transition-all cursor-pointer text-left"
            >
              <SeagullLogo size="sm" variant="full" />
            </button>
            <div className="hidden md:block pl-2.5 border-l border-slate-700">
              <div className="text-xs font-semibold text-slate-300 tracking-tight whitespace-nowrap">
                Travel &amp; Visa Operations
              </div>
            </div>
          </div>

          {/* Right Side: Branch Switcher + Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Branch Switcher */}
            <div className="flex items-center bg-slate-800/90 p-1 rounded-lg border border-slate-700/80 shrink-0">
              {(!isBranchLocked || currentUser?.branchAccess === 'All') && (
                <button
                  type="button"
                  onClick={() => setSelectedBranch('All')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap cursor-pointer ${
                    selectedBranch === 'All'
                      ? 'bg-slate-700 text-white shadow-2xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="View consolidated data across all branch offices"
                >
                  <span>🏢</span>
                  <span className="hidden sm:inline">All Branches</span>
                  <span className="sm:hidden">All</span>
                  {ticketCount + visaCount > 0 && (
                    <span className="text-[11px] text-slate-300 font-mono tabular-nums">
                      ({ticketCount + visaCount})
                    </span>
                  )}
                </button>
              )}

              {(!isBranchLocked || currentUser?.branchAccess === 'Dubai') && (
                <button
                  type="button"
                  onClick={() => setSelectedBranch('Dubai')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap cursor-pointer ${
                    selectedBranch === 'Dubai'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-emerald-300 hover:text-emerald-200 hover:bg-emerald-950/40'
                  }`}
                  title="Switch to Dubai Branch (Coastal Building, Al Tawar Center)"
                >
                  <span>🇦🇪</span>
                  <span>Dubai</span>
                  {dubaiVisaCount + dubaiTicketCount > 0 && (
                    <span className="text-[11px] font-mono opacity-90 tabular-nums">
                      ({dubaiVisaCount + dubaiTicketCount})
                    </span>
                  )}
                </button>
              )}

              {(!isBranchLocked || currentUser?.branchAccess === 'Negombo') && (
                <button
                  type="button"
                  onClick={() => setSelectedBranch('Negombo')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap cursor-pointer ${
                    selectedBranch === 'Negombo'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-blue-300 hover:text-blue-200 hover:bg-blue-950/40'
                  }`}
                  title="Switch to Negombo Branch (Sri Lanka Office)"
                >
                  <span>🇱🇰</span>
                  <span>Negombo</span>
                  {negomboVisaCount + negomboTicketCount > 0 && (
                    <span className="text-[11px] font-mono opacity-90 tabular-nums">
                      ({negomboVisaCount + negomboTicketCount})
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center space-x-1.5 shrink-0">
              <button
                type="button"
                onClick={onAddTicket}
                className="flex items-center space-x-1 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                title="Add Ticket Reissue or Refund Followup"
              >
                <Plus className="w-3.5 h-3.5 text-blue-400" />
                <span>Ticket</span>
              </button>

              <button
                type="button"
                onClick={onAddVisa}
                className="flex items-center space-x-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                title="Add Visa Application Entry"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Visa</span>
              </button>

              {onOpenUserAccounts && (
                <button
                  type="button"
                  onClick={onOpenUserAccounts}
                  className="relative flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                  title={currentUser?.role === 'Admin' ? 'Manage User Accounts & Create Staff Logins' : 'View My Account Profile'}
                >
                  <Users className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">
                    {currentUser?.role === 'Admin' ? 'Users' : (currentUser?.displayName?.split(' ')[0] || 'Account')}
                  </span>
                  {pendingUsersCount > 0 && currentUser?.role === 'Admin' && (
                    <span className="bg-amber-500 text-slate-950 text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                      {pendingUsersCount}
                    </span>
                  )}
                </button>
              )}

              {onOpenCompanySettings && (
                <button
                  type="button"
                  onClick={onOpenCompanySettings}
                  className="flex items-center space-x-1 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                  title="Configure Company Details & Database"
                >
                  <Building2 className="w-3.5 h-3.5 text-blue-400" />
                  <span className="hidden lg:inline">{companyProfile?.companyName || 'Settings'}</span>
                </button>
              )}

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="p-1.5 bg-red-950/80 hover:bg-red-900 text-red-200 rounded-lg border border-red-800/60 transition-colors cursor-pointer"
                  title="Sign Out of Application"
                >
                  <LogOut className="w-3.5 h-3.5 text-red-400" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Full Visible Navigation Tabs & Search (No Horizontal Scrollbar) */}
        <div className="flex flex-wrap items-center justify-between gap-2 py-2">
          <nav className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('tickets')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'tickets'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Air Tickets</span>
              <span className="text-[11px] font-mono opacity-80 tabular-nums">
                ({ticketCount})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('visas')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'visas'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Visas</span>
              <span className="text-[11px] font-mono opacity-80 tabular-nums">
                ({visaCount})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('customers')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'customers'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
              title="Sales Customer Follow-up Database"
            >
              <Contact className="w-3.5 h-3.5 text-amber-300" />
              <span>Customers</span>
              {pendingToSendCount > 0 ? (
                <span className="text-[11px] font-mono font-bold text-amber-300 tabular-nums">
                  ({pendingToSendCount} to send{customerCount > 0 ? ` · ${customerCount}` : ''})
                </span>
              ) : customerCount > 0 ? (
                <span className="text-[11px] font-mono opacity-80 tabular-nums">
                  ({dueFollowupsCount > 0 ? `${dueFollowupsCount} due · ${customerCount}` : customerCount})
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('accounting')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'accounting'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Calculator className="w-3.5 h-3.5 text-emerald-400" />
              <span>Financials</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('tracker')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'tracker'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
              title="Track by Full Name or Passport Number across all historical records"
            >
              <UserCheck className="w-3.5 h-3.5 text-blue-300" />
              <span>Record Tracker</span>
            </button>
          </nav>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Track Name / Passport / PNR..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchTerm.trim()) {
                  setActiveTab('tracker');
                }
              }}
              className="w-full bg-slate-800 text-slate-100 placeholder-slate-400 text-xs rounded-lg pl-8 pr-3 py-1.5 border border-slate-700 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
              title="Type name or passport number and press Enter to track overall dossier"
            />
          </div>
        </div>
      </div>
    </header>
  );
};
