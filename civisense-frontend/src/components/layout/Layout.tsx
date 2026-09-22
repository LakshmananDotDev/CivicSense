import React from 'react';
import { Outlet, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Activity, LogOut, Menu, UserCircle } from 'lucide-react';
import { Button } from '../ui/button';

export function Layout() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const getDashboardLink = () => {
    if (!user) return '/';
    switch (user.role) {
      case 'CITIZEN': return '/my-complaints';
      case 'OFFICER': return '/dashboard';
      case 'ADMIN': return '/admin';
      default: return '/';
    }
  };

  return (
    <div className="min-h-screen flex flex-col font-sans">
      <header className="bg-white border-b sticky top-0 z-40">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-(--color-civic-teal) font-bold text-xl tracking-tight">
            <Activity className="h-6 w-6" />
            <span>CiviSense</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6">
            <Link to="/" className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors">
              Home
            </Link>
            <Link to="/about" className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors">
              How it Works
            </Link>
            {isAuthenticated ? (
              <div className="flex items-center gap-4 ml-4 pl-4 border-l">
                <Link to={getDashboardLink()} className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors">
                  Dashboard
                </Link>
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <UserCircle className="h-4 w-4" />
                  <span className="max-w-[120px] truncate">{user?.email}</span>
                </div>
                <Button variant="ghost" size="sm" onClick={handleLogout}>
                  <LogOut className="h-4 w-4 mr-2" />
                  Logout
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-3 ml-4 pl-4 border-l">
                <Button variant="ghost" asChild>
                  <Link to="/login">Sign In</Link>
                </Button>
                <Button asChild>
                  <Link to="/register">Report an Issue</Link>
                </Button>
              </div>
            )}
          </nav>

          <button className="md:hidden p-2 text-slate-600">
            <Menu className="h-6 w-6" />
          </button>
        </div>
      </header>

      <main className="flex-1 bg-slate-50">
        <Outlet />
      </main>

      <footer className="bg-slate-900 text-slate-400 py-12 text-center text-sm">
        <div className="container mx-auto px-4">
          <Activity className="h-8 w-8 text-slate-600 mx-auto mb-4" />
          <p className="mb-2">CiviSense is a civic-tech prototype demonstrating explainable AI for urban infrastructure prioritization.</p>
          <p>© {new Date().getFullYear()} Research Prototype. Not a production government service.</p>
        </div>
      </footer>
    </div>
  );
}
