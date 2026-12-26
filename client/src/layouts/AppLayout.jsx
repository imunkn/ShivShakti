import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingCart,
  Truck,
  Database,
  Wallet,
  BarChart3,
  FileText,
  Settings,
  ChevronDown,
  LogOut,
  Menu,
  X,
  PlusCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/BrandLogo';

const NAV_GROUPS = [
  {
    title: 'Sales Management',
    icon: ShoppingCart,
    items: [
      { label: 'New Sales Entry', to: '/sales/new' },
      { label: 'Sales Challan Register', to: '/sales' },
      { label: 'Company Ledger', to: '/ledgers/company' },
      { label: 'Monthly Billing', to: '/billing' },
      { label: 'Sales Reports', to: '/reports?type=daily-sales' },
    ],
  },
  {
    title: 'Purchase Management',
    icon: Truck,
    items: [
      { label: 'New Purchase Entry', to: '/purchases/new' },
      { label: 'Purchase Challan Register', to: '/purchases' },
      { label: 'Supplier Ledger', to: '/ledgers/supplier' },
      { label: 'Purchase Reports', to: '/reports?type=daily-purchase' },
    ],
  },
  {
    title: 'Master Data',
    icon: Database,
    items: [
      { label: 'Companies', to: '/masters/companies' },
      { label: 'Suppliers', to: '/masters/suppliers' },
      { label: 'Materials', to: '/masters/materials' },
      { label: 'Projects', to: '/masters/projects' },
    ],
  },
  {
    title: 'Payments',
    icon: Wallet,
    items: [
      { label: 'Receive Payment', to: '/payments/receive' },
      { label: 'Make Payment', to: '/payments/make' },
      { label: 'Payment History', to: '/payments' },
      { label: 'Outstanding Receivables', to: '/payments/outstanding/receivables' },
      { label: 'Outstanding Payables', to: '/payments/outstanding/payables' },
    ],
  },
  {
    title: 'Analytics',
    icon: BarChart3,
    items: [
      { label: 'Material Analysis', to: '/analytics?tab=material' },
      { label: 'Supplier Analysis', to: '/analytics?tab=supplier' },
      { label: 'Company Analysis', to: '/analytics?tab=company' },
      { label: 'Project Analysis', to: '/analytics?tab=project' },
      { label: 'Vehicle Analysis', to: '/analytics?tab=vehicle' },
      { label: 'Profitability', to: '/analytics?tab=profitability' },
    ],
  },
  {
    title: 'Reports & Exports',
    icon: FileText,
    items: [
      { label: 'All Reports', to: '/reports' },
      { label: 'CSV Exports', to: '/reports?export=csv' },
      { label: 'PDF Exports', to: '/reports?export=pdf' },
    ],
  },
  {
    title: 'Settings',
    icon: Settings,
    items: [
      { label: 'Company Profile', to: '/settings?tab=profile' },
      { label: 'GST Configuration', to: '/settings?tab=gst' },
      { label: 'Challan Numbering', to: '/settings?tab=numbering' },
      { label: 'Invoice Settings', to: '/settings?tab=invoice' },
      { label: 'Financial Year', to: '/settings?tab=fy' },
      { label: 'Backup & Restore', to: '/settings?tab=backup' },
      { label: 'Audit Logs', to: '/settings?tab=audit' },
    ],
  },
];

export default function AppLayout() {
  const { user, logout, businessProfile } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState({
    'Sales Management': true,
    'Purchase Management': true,
    'Master Data': false,
    Payments: false,
    Analytics: false,
    'Reports & Exports': false,
    Settings: false,
  });

  const toggleGroup = (title) => {
    setOpenGroups((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0F2C59] text-white">
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
        <BrandLogo light />
        <button
          type="button"
          className="lg:hidden p-1 text-slate-300 hover:text-white"
          onClick={() => setSidebarOpen(false)}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        <NavLink
          to="/dashboard"
          onClick={() => setSidebarOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
              isActive ? 'bg-[#F26419] text-white' : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`
          }
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" />
          <span>Dashboard</span>
        </NavLink>

        {NAV_GROUPS.map((group) => {
          const Icon = group.icon;
          const isOpen = openGroups[group.title];
          return (
            <div key={group.title} className="pt-1">
              <button
                type="button"
                onClick={() => toggleGroup(group.title)}
                className="w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider text-slate-300 hover:bg-white/5 hover:text-white transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0 text-slate-400" />
                  <span>{group.title}</span>
                </span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="mt-0.5 ml-3 pl-3 border-l border-white/10 space-y-0.5">
                  {group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/sales' || item.to === '/purchases' || item.to === '/payments' || item.to === '/reports'}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `block px-2.5 py-1.5 rounded-md text-[13px] transition-colors ${
                          isActive
                            ? 'bg-white/15 text-white font-medium'
                            : 'text-slate-300 hover:bg-white/10 hover:text-white'
                        }`
                      }
                    >
                      {item.label}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 shrink-0">
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{user?.name || 'Administrator'}</p>
            <p className="text-[11px] text-slate-300 capitalize truncate">{user?.role || 'admin'}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="p-1.5 rounded-md text-slate-300 hover:bg-red-500/20 hover:text-red-200 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F9FC]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 fixed inset-y-0 left-0 z-30 no-print">
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden no-print">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setSidebarOpen(false)} />
          <aside className="fixed inset-y-0 left-0 w-64 z-50 shadow-xl">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="h-16 bg-white border-b border-slate-200 sticky top-0 z-20 px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-md text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0F2C59] truncate">
                {businessProfile?.businessName || 'SHIVSHAKTI ENTERPRISE'}
              </div>
              <div className="text-[11px] text-[#64748B] truncate hidden sm:block">
                {businessProfile?.tagline || 'Construction Material Trading & Supply'}
                {businessProfile?.gstin ? ` • GSTIN: ${businessProfile.gstin}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/sales/new')}
              className="btn-primary text-xs px-3 py-1.5"
            >
              <PlusCircle className="w-4 h-4" />
              <span className="hidden sm:inline">New Sale</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/purchases/new')}
              className="btn-navy text-xs px-3 py-1.5 hidden sm:inline-flex"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Purchase</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
