import React, { useState, useEffect } from 'react';
import { AdminResources } from '../components/AdminResources';
import { HardHat } from 'lucide-react';
import { api } from '../lib/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { Modal } from '../components/ui/modal';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { Users, Map, Activity, FileText, Plus } from 'lucide-react';

export function AdminPanel() {
  const [activeTab, setActiveTab] = useState<'ANALYTICS' | 'WARDS' | 'OFFICERS' | 'RESOURCES' | 'AUDIT'>('ANALYTICS');
  
  // Data States
  const [analytics, setAnalytics] = useState<any>(null);
  const [wards, setWards] = useState<any[]>([]);
  const [officers, setOfficers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modal States
  const [isWardModalOpen, setIsWardModalOpen] = useState(false);
  const [isOfficerModalOpen, setIsOfficerModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form States
  const [wardForm, setWardForm] = useState({ name: '', populationDensity: '', vulnerabilityScore: '', schoolCount: '', hospitalCount: '' });
  const [officerForm, setOfficerForm] = useState({ email: '', password: '', wardId: '' });

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      if (activeTab === 'ANALYTICS') {
        const res = await api.get('/admin/analytics');
        setAnalytics(res.data);
      } else if (activeTab === 'WARDS') {
        const res = await api.get('/admin/wards');
        setWards(res.data);
      } else if (activeTab === 'OFFICERS') {
        // Technically missing a GET /officers endpoint in the backend requirements, we'll mock if it fails
        try {
          const res = await api.get('/admin/officers');
          setOfficers(res.data);
        } catch (e) {
          setOfficers([]); // Mock empty or handle if endpoint doesn't exist
        }
      } else if (activeTab === 'AUDIT') {
        const res = await api.get('/admin/audit-log');
        setAuditLogs(res.data);
      }
    } catch (err) {
      console.error(`Failed to fetch data for ${activeTab}`, err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateWard = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await api.post('/admin/wards', {
        name: wardForm.name,
        populationDensity: Number(wardForm.populationDensity),
        vulnerabilityScore: Number(wardForm.vulnerabilityScore),
        schoolCount: Number(wardForm.schoolCount),
        hospitalCount: Number(wardForm.hospitalCount)
      });
      setIsWardModalOpen(false);
      setWardForm({ name: '', populationDensity: '', vulnerabilityScore: '', schoolCount: '', hospitalCount: '' });
      fetchData(); // Refresh
    } catch (err) {
      console.error(err);
      alert('Failed to create ward');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateOfficer = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await api.post('/admin/officers', officerForm);
      setIsOfficerModalOpen(false);
      setOfficerForm({ email: '', password: '', wardId: '' });
      fetchData(); // Refresh
    } catch (err) {
      console.error(err);
      alert('Failed to create officer');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderTabContent = () => {
    if (isLoading) return <div className="p-12 text-center text-slate-500">Loading data...</div>;

    switch (activeTab) {
      case 'ANALYTICS':
        // Prepare chart data
        const wardChartData = analytics?.complaintsPerWard ? Object.entries(analytics.complaintsPerWard).map(([wardId, count]) => ({
          name: analytics.wardNames[wardId] || 'Unknown',
          complaints: count
        })) : [];

        return (
          <div className="space-y-6">
            <div className="grid md:grid-cols-3 gap-6">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-[13px] font-medium text-slate-500 tracking-normal">Total Reports</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-[34px] font-semibold tracking-[-0.03em] text-slate-900">{analytics?.totalComplaints || 0}</div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-[13px] font-medium text-slate-500 tracking-normal">AI Override Rate</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-[34px] font-semibold tracking-[-0.03em] text-high">{analytics?.overrideRatePercentage?.toFixed(1) || 0}%</div>
                  <p className="text-xs text-slate-500 mt-1">Percentage of AI recommendations rejected by officers</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-[13px] font-medium text-slate-500 tracking-normal">Avg. Resolution Time</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-[34px] font-semibold tracking-[-0.03em] text-slate-900">{analytics?.averageResolutionTimeDays?.toFixed(1) || 0} days</div>
                </CardContent>
              </Card>
            </div>
            
            <Card>
              <CardHeader>
                <CardTitle>Reports by Ward</CardTitle>
              </CardHeader>
              <CardContent className="h-80">
                {wardChartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={wardChartData}>
                      <XAxis dataKey="name" tick={{fontSize: 12, fill: 'var(--color-slate-600)'}} />
                      <YAxis allowDecimals={false} tick={{fontSize: 12, fill: 'var(--color-slate-600)'}} />
                      <Tooltip cursor={{fill: 'var(--color-slate-100)'}} contentStyle={{background: 'var(--color-surface)', color: 'var(--color-slate-900)', borderRadius: 12, border: 'none'}} />
                      <Bar dataKey="complaints" fill="var(--color-accent)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-slate-400">No data available</div>
                )}
              </CardContent>
            </Card>
          </div>
        );

      case 'WARDS':
        return (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>City Wards</CardTitle>
                <CardDescription>Manage administrative wards and their statistical data.</CardDescription>
              </div>
              <Button onClick={() => setIsWardModalOpen(true)} size="sm">
                <Plus className="h-4 w-4" /> Add Ward
              </Button>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ward Name</TableHead>
                    <TableHead>Pop. Density</TableHead>
                    <TableHead>Vulnerability Score</TableHead>
                    <TableHead>Schools</TableHead>
                    <TableHead>Hospitals</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {wards.length === 0 ? (
                    <TableRow><TableCell colSpan={5} className="text-center py-10 text-slate-500">No wards found</TableCell></TableRow>
                  ) : (
                    wards.map((w) => (
                      <TableRow key={w.id}>
                        <TableCell className="font-medium">{w.name}</TableCell>
                        <TableCell>{w.populationDensity}</TableCell>
                        <TableCell>{w.vulnerabilityScore.toFixed(2)}</TableCell>
                        <TableCell>{w.schoolCount}</TableCell>
                        <TableCell>{w.hospitalCount}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        );
        
      case 'OFFICERS':
        return (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Civic Officers</CardTitle>
                <CardDescription>Provision accounts for officers and assign them to wards.</CardDescription>
              </div>
              <Button onClick={() => {
                // Ensure wards are loaded for the dropdown
                api.get('/admin/wards').then(res => setWards(res.data));
                setIsOfficerModalOpen(true);
              }} size="sm">
                <Plus className="h-4 w-4" /> Provision Officer
              </Button>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Officer Email</TableHead>
                    <TableHead>Assigned Ward</TableHead>
                    <TableHead>Role</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {officers.length === 0 ? (
                    <TableRow><TableCell colSpan={3} className="text-center py-10 text-slate-500">No officers found (or API not implemented)</TableCell></TableRow>
                  ) : (
                    officers.map((o) => (
                      <TableRow key={o.id}>
                        <TableCell className="font-medium">{o.email}</TableCell>
                        <TableCell>{o.wardName}</TableCell>
                        <TableCell>
                          <span className="bg-accent/10 text-accent-text text-[12px] font-semibold px-2.5 py-0.5 rounded-full">{o.role}</span>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        );

      case 'RESOURCES':
        return <AdminResources />;

      case 'AUDIT':
        return (
          <Card>
            <CardHeader>
              <CardTitle>Officer Action Audit Log</CardTitle>
              <CardDescription>Track all acceptances and overrides of AI recommendations.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Officer</TableHead>
                    <TableHead>Report ID</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Override Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditLogs.length === 0 ? (
                    <TableRow><TableCell colSpan={5} className="text-center py-10 text-slate-500">No audit logs found</TableCell></TableRow>
                  ) : (
                    auditLogs.map((log) => (
                      <TableRow key={log.actionId}>
                        <TableCell className="whitespace-nowrap text-xs text-slate-500">
                          {new Date(log.timestamp).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-xs">{log.officerEmail}</TableCell>
                        <TableCell className="font-mono text-xs">{log.complaintId.substring(0,8)}...</TableCell>
                        <TableCell>
                          <span className={`text-[12px] font-semibold px-2.5 py-0.5 rounded-full ${
                            log.actionType === 'ACCEPTED' || log.actionType === 'COMPLETED' ? 'bg-low/12 text-low-text' : log.actionType === 'OVERRIDDEN' ? 'bg-high/10 text-high-text' : 'bg-accent/10 text-accent-text'
                          }`}>
                            {log.actionType}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs italic text-slate-600 max-w-xs truncate">
                          {log.overrideReason || '-'}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        );
    }
  };

  return (
    <div className="mx-auto px-5 py-10 max-w-7xl flex flex-col md:flex-row gap-8 animate-fade-up">
      {/* Sidebar Navigation */}
      <div className="w-full md:w-64 shrink-0">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-slate-900 mb-5 px-3">Admin</h1>
        <nav className="space-y-0.5">
          <button 
            onClick={() => setActiveTab('ANALYTICS')}
            className={`w-full flex items-center gap-3 px-3 h-10 rounded-xl text-[15px] transition-colors ${
              activeTab === 'ANALYTICS' ? 'bg-surface text-slate-900 font-medium shadow-sm' : 'text-slate-600 hover:bg-slate-900/5'
            }`}
          >
            <Activity className="h-[18px] w-[18px] text-(--color-accent)" /> System Analytics
          </button>
          <button 
            onClick={() => setActiveTab('WARDS')}
            className={`w-full flex items-center gap-3 px-3 h-10 rounded-xl text-[15px] transition-colors ${
              activeTab === 'WARDS' ? 'bg-surface text-slate-900 font-medium shadow-sm' : 'text-slate-600 hover:bg-slate-900/5'
            }`}
          >
            <Map className="h-[18px] w-[18px] text-(--color-accent)" /> Manage Wards
          </button>
          <button 
            onClick={() => setActiveTab('OFFICERS')}
            className={`w-full flex items-center gap-3 px-3 h-10 rounded-xl text-[15px] transition-colors ${
              activeTab === 'OFFICERS' ? 'bg-surface text-slate-900 font-medium shadow-sm' : 'text-slate-600 hover:bg-slate-900/5'
            }`}
          >
            <Users className="h-[18px] w-[18px] text-(--color-accent)" /> Provision Officers
          </button>
          <button
            onClick={() => setActiveTab('RESOURCES')}
            className={`w-full flex items-center gap-3 px-3 h-10 rounded-xl text-[15px] transition-colors ${
              activeTab === 'RESOURCES' ? 'bg-surface text-slate-900 font-medium shadow-sm' : 'text-slate-600 hover:bg-slate-900/5'
            }`}
          >
            <HardHat className="h-[18px] w-[18px] text-(--color-accent)" /> Crews &amp; Budgets
          </button>
          <button 
            onClick={() => setActiveTab('AUDIT')}
            className={`w-full flex items-center gap-3 px-3 h-10 rounded-xl text-[15px] transition-colors ${
              activeTab === 'AUDIT' ? 'bg-surface text-slate-900 font-medium shadow-sm' : 'text-slate-600 hover:bg-slate-900/5'
            }`}
          >
            <FileText className="h-[18px] w-[18px] text-(--color-accent)" /> Action Audit Log
          </button>
        </nav>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0">
        {renderTabContent()}
      </div>

      {/* Add Ward Modal */}
      <Modal isOpen={isWardModalOpen} onClose={() => setIsWardModalOpen(false)} title="Add New Ward">
        <form onSubmit={handleCreateWard} className="space-y-4">
          <div className="space-y-2">
            <Label>Ward Name</Label>
            <Input required value={wardForm.name} onChange={e => setWardForm({...wardForm, name: e.target.value})} placeholder="e.g. Anna Nagar" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Population Density</Label>
              <Input type="number" step="0.1" required value={wardForm.populationDensity} onChange={e => setWardForm({...wardForm, populationDensity: e.target.value})} placeholder="People per sq km" />
            </div>
            <div className="space-y-2">
              <Label>Vulnerability Score</Label>
              <Input type="number" step="0.01" min="0" max="1" required value={wardForm.vulnerabilityScore} onChange={e => setWardForm({...wardForm, vulnerabilityScore: e.target.value})} placeholder="0.00 to 1.00" />
            </div>
            <div className="space-y-2">
              <Label>School Count</Label>
              <Input type="number" required value={wardForm.schoolCount} onChange={e => setWardForm({...wardForm, schoolCount: e.target.value})} />
            </div>
            <div className="space-y-2">
              <Label>Hospital Count</Label>
              <Input type="number" required value={wardForm.hospitalCount} onChange={e => setWardForm({...wardForm, hospitalCount: e.target.value})} />
            </div>
          </div>
          <div className="pt-4 flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setIsWardModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Create Ward'}</Button>
          </div>
        </form>
      </Modal>

      {/* Add Officer Modal */}
      <Modal isOpen={isOfficerModalOpen} onClose={() => setIsOfficerModalOpen(false)} title="Provision Officer Account">
        <form onSubmit={handleCreateOfficer} className="space-y-4">
          <div className="space-y-2">
            <Label>Email</Label>
            <Input type="email" required value={officerForm.email} onChange={e => setOfficerForm({...officerForm, email: e.target.value})} placeholder="officer@civisense.gov" />
          </div>
          <div className="space-y-2">
            <Label>Temporary Password</Label>
            <Input type="password" required value={officerForm.password} onChange={e => setOfficerForm({...officerForm, password: e.target.value})} />
          </div>
          <div className="space-y-2">
            <Label>Assign Ward</Label>
            <Select required value={officerForm.wardId} onChange={e => setOfficerForm({...officerForm, wardId: e.target.value})}>
              <option value="" disabled>-- Select Ward --</option>
              {wards.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </div>
          <div className="pt-4 flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setIsOfficerModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Provisioning...' : 'Provision Officer'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
