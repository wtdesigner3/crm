'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '../../context/AuthContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import {
  Users,
  Shield,
  Contact,
  UserCheck,
  CircleDollarSign,
  Calendar,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  Lock,
} from 'lucide-react';

function Clock() {
  const [time, setTime] = useState('');
  useEffect(() => {
    function update() {
      const now = new Date();
      const t = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      const d = now.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
      setTime(`${t} | ${d}`);
    }
    update();
    const iv = setInterval(update, 1000);
    return () => clearInterval(iv);
  }, []);

  return (
    <div className="flex items-center gap-2 text-sm text-slate-500 w-fit">
      <Calendar className="w-4 h-4" />
      <span className="font-medium tracking-wide">{time}</span>
    </div>
  );
}

export default function DashboardPage() {
  const { user, hasPermission } = useAuth();
  const [stats, setStats] = useState({ users: 0, activeUsers: 0, roles: 0 });
  const [loading, setLoading] = useState(true);

  async function fetchStats() {
    setLoading(true);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('crm_token') : '';
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch('/api/dashboard/stats', { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.stats) {
          setStats(data.stats);
        }
      }
    } catch (err) {
      console.error('Error loading stats:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchStats();
  }, []);

  const canViewUsers = hasPermission('users.view');
  const canViewRoles = hasPermission('roles.view');

  return (
    <div className="min-h-full flex flex-col bg-background">
      <div className="p-4 sm:p-6 lg:p-8 flex-1 max-w-7xl w-full mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground mb-1">
              Welcome, {user?.name || 'User'}
            </h1>
            <Clock />
          </div>
          <div className="flex items-center gap-3">
            <Button
              onClick={fetchStats}
              variant="outline"
              size="sm"
              className="rounded-xl flex items-center gap-2"
              title="Refresh metrics"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Top Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <Card className="border border-border/70 shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Users</CardTitle>
              <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-extrabold tracking-tight text-foreground">
                {loading ? '—' : stats.users}
              </div>
              <p className="text-xs text-muted-foreground mt-1">System user accounts</p>
            </CardContent>
          </Card>

          <Card className="border border-border/70 shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Active Users</CardTitle>
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-extrabold tracking-tight text-foreground">
                {loading ? '—' : stats.activeUsers}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Currently active & verified</p>
            </CardContent>
          </Card>

          <Card className="border border-border/70 shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Defined Roles</CardTitle>
              <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-600 flex items-center justify-center">
                <Shield className="w-4 h-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-extrabold tracking-tight text-foreground">
                {loading ? '—' : stats.roles}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Configured access roles</p>
            </CardContent>
          </Card>
        </div>

        {/* Phase 1 Management Modules */}
        <div>
          <h2 className="text-lg font-bold tracking-tight text-foreground mb-4">
            System Administration
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="border border-border/70 shadow-xs hover:border-primary/40 transition-all">
              <CardHeader>
                <div className="flex items-center gap-3 mb-1">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base font-bold">User Management</CardTitle>
                    <CardDescription className="text-xs">
                      Invite teammates, manage credentials, and toggle account statuses
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                {canViewUsers ? (
                  <Link href="/dashboard/users">
                    <Button className="w-full rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1.5">
                      Open Users Directory <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                ) : (
                  <Button disabled variant="outline" className="w-full text-xs opacity-60">
                    <Lock className="w-3.5 h-3.5 mr-1.5" /> View Permission Required
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card className="border border-border/70 shadow-xs hover:border-primary/40 transition-all">
              <CardHeader>
                <div className="flex items-center gap-3 mb-1">
                  <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base font-bold">Roles & Permissions</CardTitle>
                    <CardDescription className="text-xs">
                      Configure custom roles and granular resource permission keys
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                {canViewRoles ? (
                  <Link href="/dashboard/roles">
                    <Button className="w-full rounded-xl text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white flex items-center justify-center gap-1.5">
                      Configure Roles <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                ) : (
                  <Button disabled variant="outline" className="w-full text-xs opacity-60">
                    <Lock className="w-3.5 h-3.5 mr-1.5" /> View Permission Required
                  </Button>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Phase 2 Coming Soon Modules */}
        <div>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-lg font-bold tracking-tight text-foreground">CRM Core Modules</h2>
            <Badge variant="secondary" className="text-xs font-medium">
              Phase 2 Planned
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <Link href="/dashboard/contacts">
              <Card className="border border-border/60 hover:border-primary/40 transition-all p-5 flex flex-col justify-between h-36 group cursor-pointer">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center">
                    <Contact className="w-4 h-4" />
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    Coming Soon
                  </Badge>
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">
                    Contacts
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Customer records & profiles</p>
                </div>
              </Card>
            </Link>

            <Link href="/dashboard/leads">
              <Card className="border border-border/60 hover:border-primary/40 transition-all p-5 flex flex-col justify-between h-36 group cursor-pointer">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    Coming Soon
                  </Badge>
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">
                    Leads
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Pipeline tracking & qualification</p>
                </div>
              </Card>
            </Link>

            <Link href="/dashboard/deals">
              <Card className="border border-border/60 hover:border-primary/40 transition-all p-5 flex flex-col justify-between h-36 group cursor-pointer">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                    <CircleDollarSign className="w-4 h-4" />
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    Coming Soon
                  </Badge>
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">
                    Deals
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Sales stages & revenue forecast</p>
                </div>
              </Card>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
