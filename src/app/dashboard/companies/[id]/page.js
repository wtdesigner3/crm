'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '../../../../components/dashboard/Breadcrumb';
import { Card, CardContent, CardHeader, CardTitle } from '../../../../components/ui/card';
import { Badge } from '../../../../components/ui/badge';
import { Button } from '../../../../components/ui/button';
import ActivityTimeline from '../../../../components/dashboard/ActivityTimeline';
import VisitsManager from '../../../../components/dashboard/VisitsManager';
import CustomFieldsDisplay from '../../../../components/dashboard/CustomFieldsDisplay';
import {
  Building2,
  Users,
  CircleDollarSign,
  Activity as ActivityIcon,
  MapPin,
  Globe,
  Phone,
  ArrowLeft,
  Calendar,
  ExternalLink,
  Briefcase,
  TrendingUp,
  Clock,
  User as UserIcon,
  Mail,
  Plus,
  FileText,
  LifeBuoy,
  Paperclip,
} from 'lucide-react';
import SalesDocumentsTab from '../../../../components/dashboard/SalesDocumentsTab';
import TicketsTab from '../../../../components/dashboard/TicketsTab';
import AttachmentsPanel from '@/components/dashboard/AttachmentsPanel';

export default function Company360Page() {
  const { hasPermission } = useAuth();
  const params = useParams();
  const router = useRouter();
  const companyId = params?.id;
  const canEdit = hasPermission('companies.edit');

  const [company, setCompany] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [deals, setDeals] = useState([]);
  const [lastActivity, setLastActivity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');

  async function fetchCompanyData() {
    setLoading(true);
    try {
      const [resCompany, resDeals, resActs] = await Promise.all([
        fetch(`/api/companies/${companyId}`),
        fetch(`/api/deals?companyId=${companyId}`),
        fetch(`/api/activities?rollupCompanyId=${companyId}`),
      ]);

      if (resCompany.ok) {
        const data = await resCompany.json();
        if (data.success && data.company) {
          setCompany(data.company);
          setContacts(data.contacts || []);
        } else {
          setError(data.message || 'Company not found');
        }
      } else {
        setError('Company not found');
      }

      if (resDeals.ok) {
        const dataDeals = await resDeals.json();
        if (dataDeals.success) setDeals(dataDeals.deals || []);
      }

      if (resActs.ok) {
        const dataActs = await resActs.json();
        if (dataActs.success && dataActs.activities?.length > 0) {
          setLastActivity(dataActs.activities[0]);
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to load company data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (companyId) fetchCompanyData();
  }, [companyId]);

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto animate-pulse space-y-6">
        <div className="h-8 bg-muted rounded w-48" />
        <div className="h-32 bg-card border border-border rounded-xl" />
        <div className="h-96 bg-card border border-border rounded-xl" />
      </div>
    );
  }

  if (error || !company) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push('/dashboard/companies')}
          className="flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Companies
        </Button>
        <Card className="p-8 text-center border-destructive/20">
          <p className="text-destructive font-medium mb-4">{error || 'Company not found'}</p>
          <Button onClick={() => router.push('/dashboard/companies')}>Return to Companies</Button>
        </Card>
      </div>
    );
  }

  // Quick stats calculations
  const openDeals = deals.filter((d) => !d.stageId?.isWon && !d.stageId?.isLost);
  const totalDealValue = deals.reduce((sum, d) => sum + (d.value || 0), 0);

  function formatCurrency(num, curr = 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: curr,
      maximumFractionDigits: 0,
    }).format(num);
  }

  const tabs = [
    { key: 'overview', label: 'Overview', icon: Building2 },
    { key: 'contacts', label: 'Contacts', icon: Users, count: contacts.length },
    { key: 'deals', label: 'Deals', icon: CircleDollarSign, count: deals.length },
    { key: 'tickets', label: 'Tickets', icon: LifeBuoy },
    { key: 'documents', label: 'Sales Documents', icon: FileText },
    { key: 'attachments', label: 'Attachments', icon: Paperclip },
    { key: 'communication', label: 'Communication (Roll-up)', icon: ActivityIcon },
    { key: 'visits', label: 'Visits', icon: MapPin },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Top Navigation */}
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push('/dashboard/companies')}
          className="rounded-full flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Companies
        </Button>
      </div>

      <Breadcrumb
        title={company.name}
        subtitle={company.industry ? `${company.industry} • Company 360 Profile` : 'Company 360 Profile'}
        crumbs={[{ label: 'Companies', href: '/dashboard/companies' }, { label: company.name }]}
      />

      {/* Header Profile Summary Card */}
      <div className="bg-card border border-border/80 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-cyan-600 text-white flex items-center justify-center font-black text-xl shadow-md shrink-0">
            <Building2 className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-foreground">{company.name}</h1>
              {company.industry && (
                <Badge variant="secondary" className="capitalize text-xs font-medium">
                  {company.industry}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-3 flex-wrap">
              {company.website && (
                <a
                  href={company.website.startsWith('http') ? company.website : `https://${company.website}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 hover:underline flex items-center gap-1"
                >
                  <Globe className="w-3 h-3" />
                  {company.website.replace(/^https?:\/\//, '')}
                  <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                </a>
              )}
              {company.phone && (
                <span className="flex items-center gap-1 text-foreground">
                  <Phone className="w-3 h-3 text-muted-foreground" />
                  {company.phone}
                </span>
              )}
              {company.address && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-muted-foreground" />
                  {company.address}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {company.website && (
            <a
              href={company.website.startsWith('http') ? company.website : `https://${company.website}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-blue-600" />
              Website
            </a>
          )}
          {company.phone && (
            <a
              href={`tel:${company.phone}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-emerald-600" />
              Call
            </a>
          )}
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-border/60 pb-1 overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all shrink-0 ${
                isActive
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    isActive ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB CONTENT: Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Quick Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border border-border/70 shadow-xs">
              <CardContent className="p-4 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Linked Contacts</p>
                  <p className="text-xl font-bold text-foreground">{contacts.length}</p>
                </div>
              </CardContent>
            </Card>

            <Card className="border border-border/70 shadow-xs">
              <CardContent className="p-4 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Total Deals</p>
                  <p className="text-xl font-bold text-foreground">{deals.length}</p>
                </div>
              </CardContent>
            </Card>

            <Card className="border border-border/70 shadow-xs">
              <CardContent className="p-4 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Pipeline Value</p>
                  <p className="text-xl font-bold text-foreground">{formatCurrency(totalDealValue)}</p>
                </div>
              </CardContent>
            </Card>

            <Card className="border border-border/70 shadow-xs">
              <CardContent className="p-4 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Last Activity</p>
                  <p className="text-sm font-bold text-foreground">
                    {lastActivity
                      ? new Date(lastActivity.createdAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })
                      : 'None recorded'}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Company Profile Details */}
            <Card className="lg:col-span-2 border border-border/70 shadow-xs">
              <CardHeader className="pb-3 border-b border-border/40">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  Company Profile & Account Info
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-4 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Company Name</p>
                    <p className="font-semibold text-foreground">{company.name}</p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Industry Sector</p>
                    <p className="text-foreground">{company.industry || 'Not specified'}</p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Website</p>
                    {company.website ? (
                      <a
                        href={company.website.startsWith('http') ? company.website : `https://${company.website}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 hover:underline flex items-center gap-1.5 break-all"
                      >
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                        {company.website}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Telephone</p>
                    {company.phone ? (
                      <a href={`tel:${company.phone}`} className="text-foreground hover:underline flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                        {company.phone}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">HQ / Office Address</p>
                  {company.address ? (
                    <div className="flex items-start gap-1.5 text-foreground">
                      <MapPin className="w-4 h-4 shrink-0 text-muted-foreground mt-0.5" />
                      <span>{company.address}</span>
                    </div>
                  ) : (
                    <span className="text-muted-foreground">No address recorded</span>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Account Owner</p>
                  <div className="flex items-center gap-2 text-foreground">
                    <UserIcon className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{company.ownerId?.name || 'Unassigned'}</span>
                  </div>
                </div>

                {company.tags && company.tags.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Tags</p>
                    <div className="flex flex-wrap gap-1.5">
                      {company.tags.map((t, idx) => (
                        <Badge key={idx} variant="outline" className="text-xs">
                          {t}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                <CustomFieldsDisplay entityType="company" customFields={company.customFields} />

                <div className="pt-2 border-t border-border/40 text-xs text-muted-foreground flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  Account created on {new Date(company.createdAt).toLocaleDateString()}
                </div>
              </CardContent>
            </Card>

            {/* Quick Contacts Preview Card */}
            <Card className="border border-border/70 shadow-xs">
              <CardHeader className="pb-3 border-b border-border/40 flex flex-row items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" />
                  <CardTitle className="text-sm font-bold">Key Contacts ({contacts.length})</CardTitle>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveTab('contacts')}
                  className="text-xs text-blue-600 h-7 px-2"
                >
                  View All
                </Button>
              </CardHeader>
              <CardContent className="pt-3 divide-y divide-border/40">
                {contacts.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    No contacts affiliated yet.
                  </div>
                ) : (
                  contacts.slice(0, 5).map((c) => (
                    <div key={c._id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/dashboard/contacts/${c._id}`}
                          className="font-semibold text-xs text-foreground hover:text-blue-600 transition-colors truncate block"
                        >
                          {c.name}
                        </Link>
                        <p className="text-[11px] text-muted-foreground truncate">{c.title || c.email || '—'}</p>
                      </div>
                      <Link
                        href={`/dashboard/contacts/${c._id}`}
                        className="text-xs text-blue-600 hover:underline shrink-0"
                      >
                        360 &rarr;
                      </Link>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB CONTENT: Contacts */}
      {activeTab === 'contacts' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-foreground">Affiliated Contacts</h3>
              <p className="text-xs text-muted-foreground">All individuals linked to {company.name}</p>
            </div>
            <Link href="/dashboard/contacts">
              <Button size="sm" variant="outline" className="text-xs">
                All Contacts Directory
              </Button>
            </Link>
          </div>

          {contacts.length === 0 ? (
            <Card className="border border-dashed border-border/70 p-10 text-center">
              <Users className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
              <p className="text-sm font-bold text-foreground mb-1">No contacts associated</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
                Contacts added under this company will be listed here with direct access to their Customer 360 profiles.
              </p>
              <Link href="/dashboard/contacts">
                <Button size="sm">Go to Contacts</Button>
              </Link>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {contacts.map((c) => (
                <div
                  key={c._id}
                  className="bg-card border border-border/80 hover:border-primary/50 rounded-xl p-4 shadow-xs transition-all hover:shadow-md space-y-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                      {c.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/dashboard/contacts/${c._id}`}
                        className="font-bold text-sm text-foreground hover:text-blue-600 transition-colors truncate block"
                      >
                        {c.name}
                      </Link>
                      <p className="text-xs text-muted-foreground truncate">{c.title || 'Contact'}</p>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs text-muted-foreground pt-1 border-t border-border/30">
                    {c.email && (
                      <div className="flex items-center gap-1.5 truncate">
                        <Mail className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{c.email}</span>
                      </div>
                    )}
                    {c.phone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                        <span>{c.phone}</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-border/40 flex items-center justify-end">
                    <Link
                      href={`/dashboard/contacts/${c._id}`}
                      className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1"
                    >
                      View Contact 360 &rarr;
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: Deals */}
      {activeTab === 'deals' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-foreground">Associated Deals</h3>
              <p className="text-xs text-muted-foreground">Opportunities tied to {company.name}</p>
            </div>
            <Link href="/dashboard/deals">
              <Button size="sm" variant="outline" className="text-xs">
                View Deals Pipeline
              </Button>
            </Link>
          </div>

          {deals.length === 0 ? (
            <Card className="border border-dashed border-border/70 p-10 text-center">
              <CircleDollarSign className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
              <p className="text-sm font-bold text-foreground mb-1">No deals linked yet</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
                Opportunities created with this company will appear here with stage velocity and estimated value.
              </p>
              <Link href="/dashboard/deals">
                <Button size="sm">Go to Deals</Button>
              </Link>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {deals.map((deal) => (
                <div
                  key={deal._id}
                  className="bg-card border border-border/80 hover:border-primary/50 rounded-xl p-4 shadow-xs transition-all hover:shadow-md space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-bold text-sm text-foreground leading-snug">{deal.title}</h4>
                    <span className="text-sm font-black text-blue-600 shrink-0">
                      {formatCurrency(deal.value, deal.currency)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {deal.stageId && (
                      <Badge
                        variant="secondary"
                        className={`text-[10px] font-semibold ${
                          deal.stageId.isWon
                            ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                            : deal.stageId.isLost
                            ? 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                            : 'bg-blue-500/10 text-blue-600 border-blue-500/20'
                        }`}
                      >
                        {deal.stageId.name}
                      </Badge>
                    )}
                    {deal.contactId && (
                      <span className="text-xs text-muted-foreground truncate flex items-center gap-1">
                        <UserIcon className="w-3 h-3 shrink-0" />
                        {deal.contactId.name}
                      </span>
                    )}
                  </div>

                  <div className="pt-2 border-t border-border/40 flex items-center justify-between text-[11px] text-muted-foreground">
                    {deal.expectedCloseDate ? (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        Close: {new Date(deal.expectedCloseDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                    ) : (
                      <span>No close date</span>
                    )}
                    <Link href="/dashboard/deals" className="text-blue-600 hover:underline">
                      Kanban &rarr;
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: Tickets */}
      {activeTab === 'tickets' && (
        <TicketsTab
          companyId={company._id}
        />
      )}

      {/* TAB CONTENT: Sales Documents */}
      {activeTab === 'documents' && (
        <SalesDocumentsTab
          companyId={company._id}
        />
      )}

      {/* TAB CONTENT: Attachments (Phase 15) */}
      {activeTab === 'attachments' && (
        <AttachmentsPanel
          relatedToType="company"
          relatedToId={company._id}
          canEdit={canEdit}
          title="Company Attachments"
          description="Master service agreements, vendor certificates, compliance documents, and company files."
        />
      )}

      {/* TAB CONTENT: Communication (Roll-up) */}
      {activeTab === 'communication' && (
        <div className="space-y-4">
          <div className="p-3 bg-muted/40 rounded-xl text-xs text-muted-foreground border border-border/60 flex items-center justify-between">
            <span>
              <strong>Company Roll-up Feed:</strong> Showing activities logged directly on <strong>{company.name}</strong> as well as across all <strong>{contacts.length} affiliated contacts</strong>.
            </span>
          </div>
          <ActivityTimeline rollupCompanyId={company._id} />
        </div>
      )}

      {/* TAB CONTENT: Visits (Group C) */}
      {activeTab === 'visits' && (
        <VisitsManager
          companyId={company._id}
          companyName={company.name}
        />
      )}
    </div>
  );
}
