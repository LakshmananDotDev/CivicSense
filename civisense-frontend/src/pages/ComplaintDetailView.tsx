import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { Modal } from '../components/ui/modal';
import { ArrowLeft, BrainCircuit, BarChart3, AlertTriangle, ShieldAlert, BookOpen } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

export function ComplaintDetailView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [complaint, setComplaint] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  
  // Action Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionType, setActionType] = useState<'ACCEPTED' | 'OVERRIDDEN'>('ACCEPTED');
  const [overrideReason, setOverrideReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const fetchDetail = async () => {
      try {
        const res = await api.get(`/officer/complaints/${id}`);
        setComplaint(res.data);
      } catch (err) {
        console.error("Failed to fetch complaint details", err);
      } finally {
        setIsLoading(false);
      }
    };
    if (id) fetchDetail();
  }, [id]);

  const handleActionClick = (type: 'ACCEPTED' | 'OVERRIDDEN') => {
    setActionType(type);
    setIsModalOpen(true);
  };

  const submitAction = async () => {
    if (actionType === 'OVERRIDDEN' && !overrideReason.trim()) {
      alert("Override reason is strictly required.");
      return;
    }
    
    setIsSubmitting(true);
    try {
      await api.post(`/officer/complaints/${id}/action`, {
        action: actionType,
        overrideReason: actionType === 'OVERRIDDEN' ? overrideReason : null
      });
      setIsModalOpen(false);
      navigate('/dashboard');
    } catch (err) {
      console.error("Failed to record action", err);
      alert("Failed to submit action.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPriorityBadge = (label: string) => {
    switch (label) {
      case 'HIGH': return <Badge variant="priorityHigh" className="px-3 py-1 text-sm">High Priority</Badge>;
      case 'MEDIUM': return <Badge variant="priorityMedium" className="px-3 py-1 text-sm">Medium Priority</Badge>;
      case 'LOW': return <Badge variant="priorityLow" className="px-3 py-1 text-sm">Low Priority</Badge>;
      case 'NEEDS_REVIEW': return <Badge variant="priorityReview" className="px-3 py-1 text-sm">Needs Review</Badge>;
      default: return <Badge variant="outline">{label}</Badge>;
    }
  };

  if (isLoading) return <div className="p-8 text-center">Loading details...</div>;
  if (!complaint) return <div className="p-8 text-center text-red-500">Complaint not found.</div>;

  // Parse SHAP features for the chart
  let shapData: any[] = [];
  if (complaint.explanation?.topShapFeatures) {
    try {
      const parsed = JSON.parse(complaint.explanation.topShapFeatures);
      if (Array.isArray(parsed)) {
        shapData = parsed.map((item: any) => ({
          name: item.feature,
          value: Number(item.shap_contribution),
          color: Number(item.shap_contribution) > 0 ? '#0f766e' : '#f43f5e'
        })).sort((a: any, b: any) => Math.abs(b.value) - Math.abs(a.value));
      } else {
        shapData = Object.entries(parsed).map(([name, value]) => ({
          name: name.replace(/_/g, ' '),
          value: Number(value),
          color: Number(value) > 0 ? '#0f766e' : '#f43f5e'
        })).sort((a: any, b: any) => Math.abs(b.value) - Math.abs(a.value));
      }
    } catch (e) {
      console.error("Could not parse SHAP features", e);
    }
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl">
      <div className="mb-6">
        <Button variant="ghost" className="text-slate-500 -ml-4" asChild>
          <Link to="/dashboard"><ArrowLeft className="mr-2 h-4 w-4" /> Back to Dashboard</Link>
        </Button>
      </div>

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-2 tracking-tight">AI Priority Explanation</h1>
          <p className="text-slate-500">Report ID: {complaint.id}</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right mr-4">
            <p className="text-xs uppercase font-semibold text-slate-500 mb-1 tracking-wider">Final Recommendation</p>
            {getPriorityBadge(complaint.priorityLabel)}
          </div>
          <Button onClick={() => handleActionClick('ACCEPTED')} className="bg-green-600 hover:bg-green-700">Accept</Button>
          <Button onClick={() => handleActionClick('OVERRIDDEN')} variant="outline" className="border-red-200 text-red-700 hover:bg-red-50">Override</Button>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-8">
        
        {/* Left Column: Complaint Details */}
        <div className="lg:col-span-1 space-y-6">
          <Card className="shadow-sm">
            <CardHeader className="bg-slate-50 border-b pb-4">
              <CardTitle className="text-base flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-slate-500" />
                Citizen Report
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <Badge variant="outline" className="mb-4">{complaint.category.replace('_', ' ')}</Badge>
              <p className="text-slate-800 text-sm leading-relaxed whitespace-pre-wrap">{complaint.description}</p>
              
              <div className="mt-6 pt-4 border-t border-slate-100">
                <p className="text-xs text-slate-500 mb-1">Status</p>
                <p className="text-sm font-medium">{complaint.status.replace('_', ' ')}</p>
              </div>
              <div className="mt-4">
                <p className="text-xs text-slate-500 mb-1">Reported On</p>
                <p className="text-sm font-medium">{new Date(complaint.createdAt).toLocaleString()}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: AI Explanation */}
        <div className="lg:col-span-2 space-y-6">
          {complaint.explanation ? (
            <>
              {/* LLM Rationale */}
              <Card className="shadow-sm border-blue-100 relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg flex items-center gap-2 text-blue-900">
                    <BrainCircuit className="h-5 w-5 text-blue-600" />
                    LLM Rationale
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-slate-700 leading-relaxed text-sm bg-blue-50/50 p-4 rounded-md border border-blue-50 italic">
                    "{complaint.explanation.llmRationale}"
                  </p>
                  
                  {complaint.explanation.policyCitations && (
                    <div className="mt-4 border-t border-slate-100 pt-4">
                      <div className="flex items-start gap-2">
                        <BookOpen className="h-4 w-4 text-slate-400 mt-0.5" />
                        <div>
                          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Policy Citations (RAG Context)</p>
                          <p className="text-sm text-slate-600">{complaint.explanation.policyCitations}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* SHAP Chart */}
              <Card className="shadow-sm">
                <CardHeader className="pb-2 flex flex-row items-center justify-between">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <BarChart3 className="h-5 w-5 text-slate-500" />
                    ML Feature Importance (SHAP)
                  </CardTitle>
                  <div className="bg-slate-100 text-slate-600 px-3 py-1 rounded-md text-sm font-mono font-bold">
                    Score: {complaint.impactScore?.toFixed(2)}
                  </div>
                </CardHeader>
                <CardContent className="pt-4">
                  <p className="text-sm text-slate-500 mb-6">Shows the localized data points that most pushed the severity score up (teal) or down (red).</p>
                  <div className="h-64 w-full">
                    {shapData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={shapData} layout="vertical" margin={{ top: 5, right: 30, left: 100, bottom: 5 }}>
                          <XAxis type="number" hide />
                          <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 12}} width={100} />
                          <Tooltip cursor={{fill: '#f1f5f9'}} contentStyle={{borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'}} />
                          <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={24}>
                            {shapData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-slate-400 text-sm">No SHAP data available</div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card className="h-full flex flex-col items-center justify-center py-20 text-slate-400 bg-slate-50 border-dashed">
              <ShieldAlert className="h-12 w-12 mb-4 text-slate-300" />
              <p>AI Explanation is currently unavailable or pending for this complaint.</p>
            </Card>
          )}
        </div>
      </div>

      {/* Action Modal */}
      <Modal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)}
        title={actionType === 'ACCEPTED' ? 'Accept Recommendation' : 'Override Recommendation'}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            {actionType === 'ACCEPTED' 
              ? "You are about to accept the AI's priority recommendation. This will schedule the report for action."
              : "You are overriding the AI's recommendation. As part of our transparency protocol, you must provide a reason."}
          </p>
          
          {actionType === 'OVERRIDDEN' && (
            <div className="space-y-2 mt-4">
              <label className="text-sm font-semibold text-slate-900">Override Reason <span className="text-red-500">*</span></label>
              <Textarea 
                placeholder="Explain why the AI priority is incorrect..."
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                rows={4}
                autoFocus
              />
            </div>
          )}
          
          <div className="flex justify-end gap-3 mt-6 pt-4 border-t">
            <Button variant="outline" onClick={() => setIsModalOpen(false)}>Cancel</Button>
            <Button 
              onClick={submitAction}
              disabled={isSubmitting || (actionType === 'OVERRIDDEN' && !overrideReason.trim())}
              className={actionType === 'ACCEPTED' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}
            >
              {isSubmitting ? 'Confirming...' : 'Confirm Action'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
