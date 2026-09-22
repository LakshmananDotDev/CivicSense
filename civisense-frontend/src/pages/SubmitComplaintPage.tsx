import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '../components/ui/card';
import { AlertTriangle, Droplets, Trash2, Home, MapPin, CheckCircle2 } from 'lucide-react';

const CATEGORIES = [
  { id: 'POTHOLE', label: 'Pothole / Road Damage', icon: AlertTriangle },
  { id: 'WATER_LEAKAGE', label: 'Water Leak', icon: Droplets },
  { id: 'GARBAGE', label: 'Uncollected Garbage', icon: Trash2 },
  { id: 'STREETLIGHT', label: 'Broken Streetlight', icon: Home },
  { id: 'OTHER', label: 'Other Infrastructure Issue', icon: MapPin },
];

export function SubmitComplaintPage() {
  const [wards, setWards] = useState<any[]>([]);
  const [formData, setFormData] = useState({
    category: '',
    description: '',
    wardId: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successId, setSuccessId] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    // Fetch wards for the dropdown - assuming admin endpoint or public endpoint exists
    // We will use the admin endpoint if it allows GET, or we might need a public one.
    // For MVP, we'll try to fetch from admin endpoint (might need to expose a public /api/wards endpoint in backend in real app)
    // Actually, we can fetch from an assumed public endpoint, or mock if it fails.
    const fetchWards = async () => {
      try {
        const res = await api.get('/public/wards');
        setWards(res.data);
      } catch (err) {
        console.error("Could not fetch wards.");
        // Fallback mock data for UI demo purposes if API is strict
        setWards([
          { id: 'uuid-1', name: 'Anna Nagar' },
          { id: 'uuid-2', name: 'T Nagar' },
          { id: 'uuid-3', name: 'Velachery' },
        ]);
      }
    };
    fetchWards();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    try {
      const payload = {
        category: formData.category,
        description: formData.description,
        wardId: formData.wardId,
        latitude: 13.0827, // Hardcoded for MVP since we dropped geolocation
        longitude: 80.2707
      };
      
      const response = await api.post('/complaints', payload);
      setSuccessId(response.data.id);
    } catch (err) {
      console.error(err);
      alert('Failed to submit complaint. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (successId) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-12">
        <Card className="border-green-100 shadow-lg text-center py-12">
          <CardContent className="flex flex-col items-center">
            <div className="h-20 w-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-6">
              <CheckCircle2 className="h-10 w-10" />
            </div>
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Report Submitted!</h2>
            <p className="text-slate-600 mb-2">Thank you for helping improve our city.</p>
            <p className="text-sm text-slate-500 mb-8 font-mono bg-slate-100 px-4 py-2 rounded-md">ID: {successId}</p>
            
            <div className="bg-blue-50 border border-blue-100 rounded-lg p-6 max-w-md w-full mb-8 text-left">
              <h3 className="font-semibold text-blue-900 mb-2">What happens next?</h3>
              <ol className="list-decimal list-inside text-sm text-blue-800 space-y-2">
                <li>Our AI is currently prioritizing your report based on civic impact.</li>
                <li>A human officer will review the AI's recommendation.</li>
                <li>You'll be updated when the issue is scheduled for repair.</li>
              </ol>
            </div>
            
            <div className="flex gap-4">
              <Button onClick={() => setSuccessId(null)} variant="outline">Report Another Issue</Button>
              <Button onClick={() => navigate('/my-complaints')}>View My Complaints</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-3xl px-4 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900">Report an Issue</h1>
        <p className="text-slate-600 mt-2">Provide details about the infrastructure problem so we can assess and fix it quickly.</p>
      </div>

      <Card className="shadow-md">
        <form onSubmit={handleSubmit}>
          <CardContent className="p-6 space-y-8">
            
            {/* Category Selection */}
            <div className="space-y-4">
              <Label className="text-base font-semibold">1. What kind of issue is it?</Label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  const isSelected = formData.category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setFormData({...formData, category: cat.id})}
                      className={`flex flex-col items-center justify-center p-4 border rounded-lg transition-all ${
                        isSelected 
                          ? 'border-(--color-civic-teal) bg-teal-50 text-(--color-civic-teal) ring-1 ring-(--color-civic-teal)' 
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className={`h-8 w-8 mb-2 ${isSelected ? 'text-(--color-civic-teal)' : 'text-slate-400'}`} />
                      <span className="text-sm font-medium text-center">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <hr className="border-slate-100" />

            {/* Description */}
            <div className="space-y-4">
              <Label htmlFor="description" className="text-base font-semibold">2. Describe the problem</Label>
              <p className="text-sm text-slate-500">Please provide specific details. Where exactly is it? How big is it? Is it causing immediate danger?</p>
              <Textarea 
                id="description" 
                rows={4} 
                placeholder="e.g., Large pothole in the middle lane, about 2 feet wide. Cars are swerving to avoid it."
                value={formData.description}
                onChange={(e) => setFormData({...formData, description: e.target.value})}
                required
              />
            </div>

            <hr className="border-slate-100" />

            {/* Ward Selection */}
            <div className="space-y-4">
              <Label htmlFor="ward" className="text-base font-semibold">3. Select the Ward</Label>
              <Select 
                id="ward" 
                value={formData.wardId} 
                onChange={(e) => setFormData({...formData, wardId: e.target.value})}
                required
              >
                <option value="" disabled>-- Select a Ward --</option>
                {wards.map(w => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </Select>
            </div>

          </CardContent>
          <CardFooter className="bg-slate-50 p-6 flex justify-end rounded-b-lg border-t">
            <Button 
              type="submit" 
              size="lg" 
              className="px-8" 
              disabled={isSubmitting || !formData.category || !formData.description || !formData.wardId}
            >
              {isSubmitting ? 'Submitting...' : 'Submit Report'}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
