import React, { useState, useEffect } from 'react';
import { api } from '../lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { MapPin, Filter, ExternalLink } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix Leaflet marker icons
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

export function OfficerDashboard() {
  const [complaints, setComplaints] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        const res = await api.get('/officer/dashboard');
        setComplaints(res.data);
      } catch (err) {
        console.error("Failed to fetch dashboard data", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchDashboard();
  }, []);

  const getPriorityBadge = (label: string) => {
    switch (label) {
      case 'HIGH': return <Badge variant="priorityHigh">High</Badge>;
      case 'MEDIUM': return <Badge variant="priorityMedium">Medium</Badge>;
      case 'LOW': return <Badge variant="priorityLow">Low</Badge>;
      case 'NEEDS_REVIEW': return <Badge variant="priorityReview">Needs Review</Badge>;
      default: return <Badge variant="outline">{label}</Badge>;
    }
  };

  const getPriorityColor = (label: string) => {
    switch (label) {
      case 'HIGH': return '#ef4444'; // red-500
      case 'MEDIUM': return '#f59e0b'; // amber-500
      case 'LOW': return '#22c55e'; // green-500
      case 'NEEDS_REVIEW': return '#3b82f6'; // blue-500
      default: return '#64748b'; // slate-500
    }
  };

  const createMarkerIcon = (color: string) => {
    return L.divIcon({
      className: 'custom-div-icon',
      html: `<div style="background-color: ${color}; width: 24px; height: 24px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);"></div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
  };

  if (isLoading) {
    return <div className="p-8 text-center">Loading dashboard...</div>;
  }

  // Chennai default center if no complaints or hardcoded fallback
  const centerPosition: [number, number] = [13.0827, 80.2707];

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900">Officer Dashboard</h1>
        <p className="text-slate-600 mt-1">Review AI-prioritized infrastructure complaints in your ward.</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-8 h-[calc(100vh-12rem)] min-h-[600px]">
        {/* Left Side: Table */}
        <Card className="flex flex-col h-full overflow-hidden shadow-md border-slate-200">
          <CardHeader className="bg-slate-50 border-b py-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">Active Reports</CardTitle>
              <div className="flex items-center text-sm text-slate-500 gap-2 cursor-pointer hover:text-slate-900">
                <Filter className="h-4 w-4" />
                Filter
              </div>
            </div>
          </CardHeader>
          <div className="flex-1 overflow-auto">
            <Table>
              <TableHeader className="bg-white sticky top-0 z-10 shadow-sm">
                <TableRow>
                  <TableHead>Priority</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {complaints.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-slate-500">No active complaints in your ward.</TableCell>
                  </TableRow>
                ) : (
                  complaints.map((c) => (
                    <TableRow 
                      key={c.id} 
                      className="cursor-pointer group"
                      onClick={() => navigate(`/dashboard/complaints/${c.id}`)}
                    >
                      <TableCell>{getPriorityBadge(c.priorityLabel)}</TableCell>
                      <TableCell className="text-xs font-semibold text-slate-500 uppercase">{c.category.replace('_', ' ')}</TableCell>
                      <TableCell className="max-w-[150px] truncate">{c.shortDescription}</TableCell>
                      <TableCell className="font-mono text-sm">{c.impactScore != null ? c.impactScore.toFixed(1) : '-'}</TableCell>
                      <TableCell>
                        <ExternalLink className="h-4 w-4 text-slate-400 group-hover:text-(--color-civic-teal)" />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </Card>

        {/* Right Side: Map */}
        <Card className="flex flex-col h-full overflow-hidden shadow-md border-slate-200">
          <CardHeader className="bg-slate-50 border-b py-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <MapPin className="h-5 w-5 text-slate-500" />
              Ward Map
            </CardTitle>
          </CardHeader>
          <div className="flex-1 bg-slate-100 z-0 relative">
            <MapContainer 
              center={centerPosition} 
              zoom={13} 
              style={{ height: '100%', width: '100%' }}
              className="z-0"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
              />
              {/* For MVP, we'll plot them slightly randomly around center since we don't have real coords in response yet, or map to center */}
              {complaints.map((c) => {
                // Mock slightly offset coordinates for demo visual density
                const lat = centerPosition[0] + (Math.random() - 0.5) * 0.05;
                const lng = centerPosition[1] + (Math.random() - 0.5) * 0.05;
                return (
                  <Marker 
                    key={c.id} 
                    position={[lat, lng]} 
                    icon={createMarkerIcon(getPriorityColor(c.priorityLabel))}
                  >
                    <Popup>
                      <div className="p-1">
                        <div className="mb-2">{getPriorityBadge(c.priorityLabel)}</div>
                        <p className="font-semibold text-sm mb-1">{c.category.replace('_', ' ')}</p>
                        <p className="text-xs text-slate-600 mb-2">{c.shortDescription}</p>
                        <Link to={`/dashboard/complaints/${c.id}`} className="text-(--color-civic-teal) text-xs font-semibold hover:underline">
                          View Analysis &rarr;
                        </Link>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
            </MapContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}
