import React, { useState, useEffect } from 'react';
import { api } from '../lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { AlertCircle, Clock, MapPin } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Link } from 'react-router-dom';

export function MyComplaintsPage() {
  const [complaints, setComplaints] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchComplaints = async () => {
      try {
        const res = await api.get('/complaints/mine');
        setComplaints(res.data);
      } catch (err) {
        console.error("Failed to fetch complaints", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchComplaints();
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PENDING_AI_REVIEW':
        return <Badge variant="secondary" className="bg-blue-50 text-blue-700 border-blue-200">Analyzing</Badge>;
      case 'SUBMITTED':
      case 'UNDER_REVIEW':
        return <Badge variant="secondary" className="bg-amber-50 text-amber-700 border-amber-200">Under Review</Badge>;
      case 'SCHEDULED':
        return <Badge variant="secondary" className="bg-purple-50 text-purple-700 border-purple-200">Scheduled</Badge>;
      case 'RESOLVED':
        return <Badge variant="secondary" className="bg-green-50 text-green-700 border-green-200">Resolved</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (isLoading) {
    return <div className="container mx-auto p-8 text-center">Loading...</div>;
  }

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8">
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">My Reports</h1>
          <p className="text-slate-600 mt-1">Track the status of infrastructure issues you've reported.</p>
        </div>
        <Button asChild>
          <Link to="/report">Report Issue</Link>
        </Button>
      </div>

      {complaints.length === 0 ? (
        <Card className="text-center py-16 border-dashed">
          <CardContent>
            <AlertCircle className="h-12 w-12 text-slate-300 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-slate-900 mb-2">No reports yet</h3>
            <p className="text-slate-500 mb-6">You haven't reported any infrastructure issues.</p>
            <Button asChild>
              <Link to="/report">Make your first report</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {complaints.map((c) => (
            <Card key={c.id} className="overflow-hidden">
              <div className="flex flex-col sm:flex-row">
                <div className="p-6 flex-1">
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-sm font-semibold text-slate-500 uppercase tracking-wider">{c.category.replace('_', ' ')}</span>
                    {getStatusBadge(c.status)}
                  </div>
                  <h3 className="text-lg font-medium text-slate-900 mb-2 line-clamp-2">{c.description}</h3>
                  
                  <div className="flex items-center gap-4 text-sm text-slate-500 mt-4">
                    <div className="flex items-center gap-1">
                      <Clock className="h-4 w-4" />
                      {new Date(c.createdAt).toLocaleDateString()}
                    </div>
                    {c.wardName && (
                      <div className="flex items-center gap-1">
                        <MapPin className="h-4 w-4" />
                        {c.wardName}
                      </div>
                    )}
                  </div>
                </div>
                
                {/* Status Timeline / Explanation Area */}
                <div className="bg-slate-50 border-t sm:border-t-0 sm:border-l p-6 sm:w-1/3 flex flex-col justify-center">
                  <h4 className="text-sm font-medium text-slate-900 mb-2">Current Stage</h4>
                  {c.status === 'PENDING_AI_REVIEW' && (
                    <p className="text-sm text-slate-600">Our system is currently analyzing impact and retrieving civic policies to prioritize this issue.</p>
                  )}
                  {(c.status === 'SUBMITTED' || c.status === 'UNDER_REVIEW') && (
                    <p className="text-sm text-slate-600">A civic officer is reviewing this report and will schedule action based on priority.</p>
                  )}
                  {c.status === 'SCHEDULED' && (
                    <p className="text-sm text-green-600 font-medium">Approved and scheduled for maintenance.</p>
                  )}
                  {c.status === 'RESOLVED' && (
                    <p className="text-sm text-green-600 font-medium">Issue has been resolved!</p>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
