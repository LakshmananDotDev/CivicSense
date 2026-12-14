import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Card, CardContent, CardFooter } from '../components/ui/card';
import { Activity } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function RegisterPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      // 1. Register the citizen
      await api.post('/auth/register', { email, password });
      
      // 2. Immediately login to get the JWT
      const loginRes = await api.post('/auth/login', { email, password });
      login(loginRes.data.token);
      
      // 3. Redirect to citizen dashboard
      navigate('/my-complaints');
      
    } catch (err: any) {
      setError(err.response?.data?.message || 'Registration failed. Email may already be in use.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-3rem)] flex flex-col items-center justify-center px-5 py-16 bg-slate-50">
      <div className="w-full max-w-[400px] animate-fade-up">
      <div className="mb-8 flex flex-col items-center text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-[16px] bg-accent text-accent-fg shadow-lg shadow-accent/20">
          <Activity className="h-7 w-7" strokeWidth={2.25} />
        </span>
        <h1 className="mt-5 text-[32px] font-semibold tracking-[-0.03em]">Create your account</h1>
        <p className="mt-1.5 text-[15px] text-slate-500">Register as a citizen to report and track issues in your area.</p>
      </div>

      <Card className="w-full">
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4 pt-7">
            {error && (
              <div role="alert" className="px-4 py-3 bg-high/[0.08] text-high-text text-[13px] rounded-xl">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>
          </CardContent>
          <CardFooter className="flex flex-col gap-4">
            <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
              {isLoading ? 'Registering...' : 'Register'}
            </Button>
            <div className="text-center text-[13px] text-slate-500">
              Already have an account?{' '}
              <Link to="/login" className="text-(--color-accent) hover:underline font-medium">
                Sign in here
              </Link>
            </div>
          </CardFooter>
        </form>
      </Card>
      </div>
    </div>
  );
}
