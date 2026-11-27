'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '../../../../components/dashboard/Breadcrumb';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../../components/ui/card';
import { Badge } from '../../../../components/ui/badge';
import { Button } from '../../../../components/ui/button';
import ActivityTimeline from '../../../../components/dashboard/ActivityTimeline';
import VisitsManager from '../../../../components/dashboard/VisitsManager';
import CustomFieldsDisplay from '../../../../components/dashboard/CustomFieldsDisplay';
import {
  Contact as ContactIcon,
  Building2,
  Mail,
  Phone,
  Tag,
  ArrowLeft,
  Calendar,
  Globe,
  CircleDollarSign,
  Activity as ActivityIcon,
  User as UserIcon,
  MapPin,
  Briefcase,
  ExternalLink,
  Clock,
  CheckCircle2,
  TrendingUp,
  FileText,
  LifeBuoy,
  Paperclip,
} from 'lucide-react';
import SalesDocumentsTab from '../../../../components/dashboard/SalesDocumentsTab';
import TicketsTab from '../../../../components/dashboard/TicketsTab';
import WebsiteActivityTab from '../../../../components/dashboard/WebsiteActivityTab';
import AttachmentsPanel from '@/components/dashboard/AttachmentsPanel';

export default function Contact360Page() {
  const { hasPermission } = useAuth();
  const params = useParams();
  const router = useRouter();
  const contactId = params?.id;
  const canEdit = hasPermission('contacts.edit');

  const [contact, setContact] = useState(null);
  const [deals, setDeals] = useState([]);
  const [lastActivity, setLastActivity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');

  async function fetchContactData() {
    setLoading(true);
    try {
      const [resContact, resDeals, resActs] = await Promise.all([
        fetch(`/api/contacts/${contactId}`),
        fetch(`/api/deals?contactId=${contactId}`),
        fetch(`/api/activities?relatedToType=contact&relatedToId=${contactId}`),
      ]);

      if (resContact.ok) {
        const data = await resContact.json();
        if (data.success && data.contact) {
          setContact(data.contact);
        } else {
          setError(data.message || 'Contact not found');
        }
      } else {
        setError('Contact not found');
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
      setError(err.message || 'Failed to load contact data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (contactId) fetchContactData();
  }, [contactId]);

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto animate-pulse space-y-6">
        <div className="h-8 bg-muted rounded w-48" />
        <div className="h-32 bg-card border border-border rounded-xl" />
        <div className="h-96 bg-card border border-border rounded-xl" />
      </div>
    );
  }

  if (error || !contact) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push('/dashboard/contacts')}
          className="flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Contacts
        </Button>
        <Card className="p-8 text-center border-destructive/20">
          <p className="text-destructive font-medium mb-4">{error || 'Contact not found'}</p>
          <Button onClick={() => router.push('/dashboard/contacts')}>Return to Contacts</Button>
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
    { key: 'overview', label: 'Overview', icon: ContactIcon },
    { key: 'deals', label: 'Deals', icon: CircleDollarSign, count: deals.length },
    { key: 'tickets', label: 'Tickets', icon: LifeBuoy },
    { key: 'documents', label: 'Sales Documents', icon: FileText },
    { key: 'attachments', label: 'Attachments', icon: Paperclip },
    { key: 'communication', label: 'Communication', icon: ActivityIcon },
    { key: 'visits', label: 'Visits', icon: MapPin },
    { key: 'website', label: 'Website Activity', icon: Globe },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Top Navigation */}
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push('/dashboard/contacts')}
          className="rounded-full flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Contacts
        </Button>
      </div>

      <Breadcrumb
        title={contact.name}
        subtitle={
          contact.title
            ? `${contact.title}${contact.companyId ? ` at ${contact.companyId.name}` : ''}`
            : 'Customer 360 Profile'
        }
        crumbs={[{ label: 'Contacts', href: '/dashboard/contacts' }, { label: contact.name }]}
      />

      {/* Header Profile Summary Card */}
      <div className="bg-card border border-border/80 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-black text-xl shadow-md shrink-0">
            {contact.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-foreground">{contact.name}</h1>
              {contact.source && (
                <Badge variant="secondary" className="capitalize text-xs font-medium">
                  {contact.source}
                </Badge>
              )}
              {contact.convertedLead && (
                <Link
                  href="/dashboard/leads"
                  title={`Converted from Lead: ${contact.convertedLead.name} (Score: ${contact.convertedLead.score})`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold transition-colors bg-amber-500/10 text-amber-600 border-amber-500/20 hover:bg-amber-500/20"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Lead Score: {contact.convertedLead.score}</span>
                  <Badge
                    className={`ml-1 text-[10px] font-bold uppercase tracking-wider px-1.5 py-0 ${
                      contact.convertedLead.band === 'hot'
                        ? 'bg-rose-500/15 text-rose-600 border-rose-500/30'
                        : contact.convertedLead.band === 'warm'
                        ? 'bg-amber-500/15 text-amber-600 border-amber-500/30'
                        : 'bg-slate-500/15 text-slate-600 border-slate-500/30'
                    }`}
                  >
                    {contact.convertedLead.band}
                  </Badge>
                </Link>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2">
              {contact.title && <span>{contact.title}</span>}
              {contact.title && contact.companyId && <span>•</span>}
              {contact.companyId && (
                <Link
                  href={`/dashboard/companies/${contact.companyId._id}`}
                  className="font-medium text-blue-600 hover:underline flex items-center gap-1"
                >
                  <Building2 className="w-3 h-3" />
                  {contact.companyId.name}
                </Link>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {contact.email && (
            <a
              href={`mailto:${contact.email}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-blue-600" />
              Email
            </a>
          )}
          {contact.phone && (
            <a
              href={`tel:${contact.phone}`}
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="border border-border/70 shadow-xs">
              <CardContent className="p-4 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Open Deals</p>
                  <p className="text-xl font-bold text-foreground">{openDeals.length}</p>
                </div>
              </CardContent>
            </Card>

            <Card className="border border-border/70 shadow-xs">
              <CardContent className="p-4 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Total Pipeline Value</p>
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

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Contact Details Card */}
            <Card className="border border-border/70 shadow-xs">
              <CardHeader className="pb-3 border-b border-border/40">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <ContactIcon className="w-4 h-4 text-blue-600" />
                  Contact Information
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-3.5 text-sm">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Email</p>
                  {contact.email ? (
                    <a href={`mailto:${contact.email}`} className="text-blue-600 hover:underline flex items-center gap-1.5 break-all">
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      {contact.email}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Phone</p>
                  {contact.phone ? (
                    <a href={`tel:${contact.phone}`} className="text-foreground hover:underline flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                      {contact.phone}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Lead Source</p>
                  <Badge variant="secondary" className="capitalize text-xs font-medium">
                    {contact.source || 'direct'}
                  </Badge>
                </div>

                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Account Owner</p>
                  <div className="flex items-center gap-2 text-foreground">
                    <UserIcon className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{contact.ownerId?.name || 'Unassigned'}</span>
                  </div>
                </div>

                {contact.tags && contact.tags.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Tags</p>
                    <div className="flex flex-wrap gap-1.5">
                      {contact.tags.map((t, idx) => (
                        <Badge key={idx} variant="outline" className="text-xs">
                          {t}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                <CustomFieldsDisplay entityType="contact" customFields={contact.customFields} />

                <div className="pt-2 border-t border-border/40 text-xs text-muted-foreground flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  Created {new Date(contact.createdAt).toLocaleDateString()}
                </div>
              </CardContent>
            </Card>

            {/* Linked Company Card */}
            <Card className="border border-border/70 shadow-xs">
              <CardHeader className="pb-3 border-b border-border/40 flex flex-row items-center justify-between">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  <CardTitle className="text-sm font-bold">Associated Company</CardTitle>
                </div>
                {contact.companyId && (
                  <Link
                    href={`/dashboard/companies/${contact.companyId._id}`}
                    className="text-xs font-medium text-blue-600 hover:underline flex items-center gap-1"
                  >
                    View Company 360
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </CardHeader>
              <CardContent className="pt-4 text-sm">
                {contact.companyId ? (
                  <div className="space-y-3.5">
                    <div>
                      <Link
                        href={`/dashboard/companies/${contact.companyId._id}`}
                        className="font-bold text-foreground text-base hover:text-blue-600 transition-colors block"
                      >
                        {contact.companyId.name}
                      </Link>
                      {contact.companyId.industry && (
                        <span className="text-xs text-muted-foreground">{contact.companyId.industry}</span>
                      )}
                    </div>
                    {contact.companyId.website && (
                      <div className="text-xs">
                        <a
                          href={
                            contact.companyId.website.startsWith('http')
                              ? contact.companyId.website
                              : `https://${contact.companyId.website}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline flex items-center gap-1.5"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          {contact.companyId.website}
                        </a>
                      </div>
                    )}
                    {contact.companyId.phone && (
                      <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5" />
                        {contact.companyId.phone}
                      </div>
                    )}
                    {contact.companyId.address && (
                      <div className="text-xs text-muted-foreground pt-1 border-t border-border/40 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-muted-foreground" />
                        <span>{contact.companyId.address}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-8 text-center text-muted-foreground text-xs">
                    <Building2 className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    No company linked to this contact.
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB CONTENT: Deals */}
      {activeTab === 'deals' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-foreground">Associated Deals</h3>
              <p className="text-xs text-muted-foreground">Opportunities tied to {contact.name}</p>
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
                Opportunities created with this contact will appear here with stage velocity and estimated value.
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
                    {deal.companyId && (
                      <span className="text-xs text-muted-foreground truncate flex items-center gap-1">
                        <Building2 className="w-3 h-3 shrink-0" />
                        {deal.companyId.name}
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
          contactId={contact._id}
          companyId={contact.companyId?._id}
        />
      )}

      {/* TAB CONTENT: Sales Documents */}
      {activeTab === 'documents' && (
        <SalesDocumentsTab
          contactId={contact._id}
          companyId={contact.companyId?._id}
        />
      )}

      {/* TAB CONTENT: Attachments (Phase 15) */}
      {activeTab === 'attachments' && (
        <AttachmentsPanel
          relatedToType="contact"
          relatedToId={contact._id}
          canEdit={canEdit}
          title="Contact Attachments"
          description="NDAs, identification proofs, specifications, and files related to this contact."
        />
      )}

      {/* TAB CONTENT: Communication */}
      {activeTab === 'communication' && (
        <ActivityTimeline relatedToType="contact" relatedToId={contact._id} />
      )}

      {/* TAB CONTENT: Visits (Group C) */}
      {activeTab === 'visits' && (
        <VisitsManager
          contactId={contact._id}
          companyId={contact.companyId?._id}
          contactName={contact.name}
          companyName={contact.companyId?.name}
        />
      )}

      {/* TAB CONTENT: Website Activity (Phase 13c) */}
      {activeTab === 'website' && (
        <WebsiteActivityTab contactId={contact._id} entityName={contact.name} />
      )}
    </div>
  );
}
