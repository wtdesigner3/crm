'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '../../lib/utils';
import {
  LayoutDashboard,
  Contact,
  Building2,
  UserCheck,
  CircleDollarSign,
  CheckSquare,
  GitBranch,
  Users,
  Shield,
  ChevronRight,
  MapPin,
  BarChart3,
  Sliders,
  Tag as TagIcon,
  Zap,
  FileText,
  Receipt,
  Package,
  LifeBuoy,
  History,
  Mail,
  Globe,
  Activity,
  Radio,
  Filter,
  Flame,
} from 'lucide-react';

const AsteriskLogo = () => (
  <svg width="24" height="24" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-white">
    <path
      d="M24 0V48M0 24H48M7.02944 7.02944L40.9706 40.9706M7.02944 40.9706L40.9706 7.02944"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const CRM_NAV = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    href: '/dashboard',
    permission: null,
  },
  {
    id: 'contacts',
    label: 'Contacts',
    icon: Contact,
    href: '/dashboard/contacts',
    permission: 'contacts.view',
  },
  {
    id: 'companies',
    label: 'Companies',
    icon: Building2,
    href: '/dashboard/companies',
    permission: 'companies.view',
  },
  {
    id: 'leads',
    label: 'Leads',
    icon: UserCheck,
    href: '/dashboard/leads',
    permission: 'leads.view',
  },
  {
    id: 'deals',
    label: 'Deals',
    icon: CircleDollarSign,
    href: '/dashboard/deals',
    permission: 'deals.view',
  },
  {
    id: 'products',
    label: 'Products',
    icon: Package,
    href: '/dashboard/products',
    permission: 'products.view',
  },
  {
    id: 'quotes',
    label: 'Quotes',
    icon: FileText,
    href: '/dashboard/quotes',
    permission: 'quotes.view',
  },
  {
    id: 'invoices',
    label: 'Invoices',
    icon: Receipt,
    href: '/dashboard/invoices',
    permission: 'invoices.view',
  },
  {
    id: 'tasks',
    label: 'Tasks',
    icon: CheckSquare,
    href: '/dashboard/tasks',
    permission: 'activities.view',
  },
  {
    id: 'tickets',
    label: 'Tickets',
    icon: LifeBuoy,
    href: '/dashboard/tickets',
    permission: 'tickets.view',
  },
  {
    id: 'visits',
    label: 'Visits',
    icon: MapPin,
    href: '/dashboard/visits',
    permission: 'visits.view',
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: BarChart3,
    href: '/dashboard/reports',
    permission: 'reports.view',
  },
];

const WEBSITE_NAV = [
  {
    id: 'website-live',
    label: 'Live Visitors',
    icon: Radio,
    href: '/dashboard/website/live',
    permission: 'websiteIntelligence.view',
  },
  {
    id: 'website-visitors',
    label: 'Visitors',
    icon: Users,
    href: '/dashboard/website/visitors',
    permission: 'websiteIntelligence.view',
  },
  {
    id: 'website-sessions',
    label: 'Sessions',
    icon: Activity,
    href: '/dashboard/website/sessions',
    permission: 'websiteIntelligence.view',
  },
  {
    id: 'website-heatmaps',
    label: 'Heatmaps',
    icon: Flame,
    href: '/dashboard/website/heatmaps',
    permission: 'websiteIntelligence.view',
  },
];

const ADMIN_NAV = [
  {
    id: 'pipelines',
    label: 'Pipelines',
    icon: GitBranch,
    href: '/dashboard/pipelines',
    permission: 'pipelines.manage',
  },
  {
    id: 'users',
    label: 'Users',
    icon: Users,
    href: '/dashboard/users',
    permission: 'users.view',
  },
  {
    id: 'roles',
    label: 'Roles & Permissions',
    icon: Shield,
    href: '/dashboard/roles',
    permission: 'roles.view',
  },
  {
    id: 'custom-fields',
    label: 'Custom Fields',
    icon: Sliders,
    href: '/dashboard/settings/custom-fields',
    permission: 'customFields.manage',
  },
  {
    id: 'tags',
    label: 'Tags',
    icon: TagIcon,
    href: '/dashboard/settings/tags',
    permission: 'tags.manage',
  },
  {
    id: 'workflows',
    label: 'Workflows',
    icon: Zap,
    href: '/dashboard/settings/workflows',
    permission: 'workflows.manage',
  },
  {
    id: 'audit-log',
    label: 'Audit Log',
    icon: History,
    href: '/dashboard/settings/audit-log',
    permission: 'audit.view',
  },
  {
    id: 'email-log',
    label: 'Email Logs',
    icon: Mail,
    href: '/dashboard/settings/email-log',
    permission: 'emailLogs.view',
  },
  {
    id: 'website-sites',
    label: 'Website Sites',
    icon: Globe,
    href: '/dashboard/settings/website-sites',
    permission: 'websiteIntelligence.manage',
  },
  {
    id: 'conversion-funnels',
    label: 'Conversion Funnels',
    icon: Filter,
    href: '/dashboard/settings/funnels',
    permission: 'websiteIntelligence.manage',
  },
  {
    id: 'lead-scoring',
    label: 'Lead Scoring',
    icon: Flame,
    href: '/dashboard/settings/scoring',
    permission: 'scoring.manage',
  },
];

function NavItem({ item, isActive, hasPermission, isHovered }) {
  if (item.permission && !hasPermission(item.permission)) {
    return null;
  }

  const content = (
    <div
      className={cn(
        'flex items-center gap-3 py-2 rounded-lg text-sm font-medium transition-all group cursor-pointer',
        'group-hover/aside:px-3',
        isActive
          ? 'group-hover/aside:bg-blue-600 group-hover/aside:shadow-xs text-white'
          : 'text-slate-400 group-hover/aside:hover:bg-slate-800/80 group-hover/aside:hover:text-white'
      )}
    >
      <div
        className={cn(
          'shrink-0 flex items-center justify-center rounded-lg transition-all duration-200',
          'w-9 h-9 group-hover/aside:w-5 group-hover/aside:h-5 group-hover/aside:rounded-none group-hover/aside:bg-transparent',
          isActive
            ? 'bg-blue-600 shadow-sm group-hover/aside:bg-transparent'
            : 'bg-transparent hover:bg-slate-800/80 group-hover/aside:hover:bg-transparent'
        )}
      >
        <item.icon
          className={cn('w-5 h-5 shrink-0 transition-colors', isActive ? 'text-white' : 'text-slate-400 group-hover:text-white')}
        />
      </div>
      <span className="flex-1 truncate opacity-0 group-hover/aside:opacity-100 max-lg:opacity-100 transition-all duration-300 w-0 group-hover/aside:w-auto max-lg:w-auto overflow-hidden">
        {item.label}
      </span>
      {item.badge && (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700 opacity-0 group-hover/aside:opacity-100 max-lg:opacity-100 transition-opacity duration-200">
          {item.badge}
        </span>
      )}
    </div>
  );

  return (
    <div className="space-y-1">
      <Link href={item.href}>{content}</Link>
    </div>
  );
}

export default function Sidebar({ mobileMenuOpen, setMobileMenuOpen }) {
  const pathname = usePathname();
  const { user, hasPermission } = useAuth();
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    if (mobileMenuOpen) {
      setMobileMenuOpen(false);
    }
  }, [pathname]);

  const hasAdminAccess = hasPermission('users.view') || hasPermission('roles.view') || hasPermission('*');
  const hasWebsiteAccess = hasPermission('websiteIntelligence.view') || hasPermission('websiteIntelligence.manage') || hasPermission('*');

  const primaryRole = user?.roles?.[0]?.name || (user?.permissions?.includes('*') ? 'Admin' : 'Member');

  return (
    <>
      {/* Mobile Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-[60] lg:hidden backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={cn(
          'border-r border-[#1e293b] bg-[#0f172a] shrink-0 flex flex-col h-screen fixed lg:sticky top-0 z-[70] transition-all duration-300 group/aside overflow-x-hidden',
          mobileMenuOpen
            ? 'w-[260px] translate-x-0'
            : 'w-[260px] -translate-x-full lg:w-[84px] lg:translate-x-0 lg:hover:w-[260px]'
        )}
      >
        <div className="p-6 flex-1 overflow-y-auto overflow-x-hidden no-scrollbar">
          {/* Logo Header */}
          <div className="flex items-center gap-3 mb-8">
            <div className="w-9 h-9 shrink-0 bg-blue-600 rounded-lg flex items-center justify-center shadow-sm relative text-white">
              <AsteriskLogo />
            </div>
            <span className="font-bold text-xl tracking-tight text-white opacity-0 group-hover/aside:opacity-100 max-lg:opacity-100 transition-opacity duration-300 whitespace-nowrap overflow-hidden w-0 group-hover/aside:w-auto max-lg:w-auto">
              CRM Platform
            </span>
          </div>

          <div className="space-y-6">
            {/* Core Modules */}
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest px-3 mb-3 opacity-0 group-hover/aside:opacity-100 max-lg:opacity-100 transition-all duration-300 whitespace-nowrap overflow-hidden w-0 group-hover/aside:w-auto max-lg:w-auto">
                CRM Modules
              </p>
              <nav className="space-y-1">
                {CRM_NAV.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <NavItem
                      key={item.id}
                      item={item}
                      isActive={isActive}
                      hasPermission={hasPermission}
                      isHovered={isHovered}
                    />
                  );
                })}
              </nav>
            </div>

            {/* Website Intelligence Section */}
            {hasWebsiteAccess && (
              <div>
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest px-3 mb-3 opacity-0 group-hover/aside:opacity-100 max-lg:opacity-100 transition-all duration-300 whitespace-nowrap overflow-hidden w-0 group-hover/aside:w-auto max-lg:w-auto">
                  Website
                </p>
                <nav className="space-y-1">
                  {WEBSITE_NAV.map((item) => {
                    const isActive = pathname === item.href;
                    return (
                      <NavItem
                        key={item.id}
                        item={item}
                        isActive={isActive}
                        hasPermission={hasPermission}
                        isHovered={isHovered}
                      />
                    );
                  })}
                </nav>
              </div>
            )}

            {/* Administration Section */}
            {hasAdminAccess && (
              <div>
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest px-3 mb-3 opacity-0 group-hover/aside:opacity-100 max-lg:opacity-100 transition-all duration-300 whitespace-nowrap overflow-hidden w-0 group-hover/aside:w-auto max-lg:w-auto">
                  Administration
                </p>
                <nav className="space-y-1">
                  {ADMIN_NAV.map((item) => {
                    const isActive = pathname === item.href;
                    return (
                      <NavItem
                        key={item.id}
                        item={item}
                        isActive={isActive}
                        hasPermission={hasPermission}
                        isHovered={isHovered}
                      />
                    );
                  })}
                </nav>
              </div>
            )}
          </div>
        </div>

        {/* User Profile Pill at Bottom */}
        <div className="p-6 border-t border-[#1e293b] bg-[#0b1221]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-600 border border-slate-700 overflow-hidden shrink-0 shadow-sm flex items-center justify-center text-white font-bold text-sm">
              {user?.avatar ? (
                <img src={user.avatar} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                (user?.name || 'U').charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 opacity-0 group-hover/aside:opacity-100 max-lg:opacity-100 transition-all duration-300 w-0 group-hover/aside:w-auto max-lg:w-auto overflow-hidden whitespace-nowrap">
              <p className="text-sm font-bold text-white truncate">{user?.name || 'User'}</p>
              <p className="text-[11px] font-medium text-slate-400 truncate tracking-wide">
                {primaryRole}
              </p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
