import React, { useEffect, useState } from 'react';
import { Outlet, Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Activity, LogOut, Menu, Monitor, Moon, Sun, X } from 'lucide-react';
import { useTheme, type ThemeChoice } from '../../context/ThemeContext';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';

type NavItem = { to: string; label: string; end?: boolean };

function navItemsFor(role?: string): NavItem[] {
  switch (role) {
    case 'CITIZEN':
      return [
        { to: '/my-complaints', label: 'My Reports' },
        { to: '/report', label: 'Report an Issue' },
      ];
    case 'OFFICER':
      return [{ to: '/dashboard', label: 'Dashboard' }, { to: '/resources', label: 'Resources' }];
    case 'ADMIN':
      return [{ to: '/admin', label: 'Admin' }];
    default:
      return [
        { to: '/', label: 'Overview', end: true },
        { to: '/#how-it-works', label: 'How it Works', end: true },
      ];
  }
}

const THEME_OPTIONS: { value: ThemeChoice; label: string; icon: React.ElementType }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Auto', icon: Monitor },
];

/** Compact nav button: cycles Light -> Dark -> Auto. */
function ThemeButton() {
  const { choice, setChoice } = useTheme();
  const i = THEME_OPTIONS.findIndex((o) => o.value === choice);
  const current = THEME_OPTIONS[i];
  const next = THEME_OPTIONS[(i + 1) % THEME_OPTIONS.length];
  const Icon = current.icon;
  return (
    <button
      onClick={() => setChoice(next.value)}
      className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-900/5 hover:text-slate-900"
      title={`Theme: ${current.label}. Click for ${next.label}.`}
      aria-label={`Theme: ${current.label}. Switch to ${next.label}`}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

/** Three-way segmented control, used in the mobile menu and footer. */
function ThemeSegmented() {
  const { choice, setChoice } = useTheme();
  return (
    <div role="radiogroup" aria-label="Appearance" className="inline-flex rounded-full bg-slate-100 p-0.5">
      {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          role="radio"
          aria-checked={choice === value}
          onClick={() => setChoice(value)}
          className={cn(
            'flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-all',
            choice === value ? 'bg-surface text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
          )}
        >
          <Icon className="h-3.5 w-3.5" /> {label}
        </button>
      ))}
    </div>
  );
}

export function Layout() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the mobile menu on navigation.
  useEffect(() => setMenuOpen(false), [location.pathname, location.hash]);

  // Scroll to in-page anchors such as /#how-it-works.
  useEffect(() => {
    if (location.hash) {
      document.querySelector(location.hash)?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [location.hash]);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const items = navItemsFor(isAuthenticated ? user?.role : undefined);
  const initial = (user?.email || '?').charAt(0).toUpperCase();
  const roleLabel = user?.role === 'OFFICER' ? 'Ward Officer' : user?.role === 'ADMIN' ? 'Administrator' : 'Citizen';

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'text-[13px] transition-colors',
      isActive && !location.hash ? 'text-slate-900 font-medium' : 'text-slate-600 hover:text-slate-900'
    );

  return (
    <div className="min-h-screen flex flex-col">
      <header className="glass sticky top-0 z-40 border-b border-slate-900/[0.06]">
        <div className="mx-auto max-w-6xl px-5 h-12 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-1.5 text-slate-900 font-semibold text-[15px] tracking-[-0.02em]">
            <span className="flex h-6 w-6 items-center justify-center rounded-[7px] bg-accent text-accent-fg shadow-sm">
              <Activity className="h-3.5 w-3.5" strokeWidth={2.5} />
            </span>
            CiviSense
          </Link>

          <nav className="hidden md:flex items-center gap-7">
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={linkClass}>
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2">
            <ThemeButton />
            {isAuthenticated ? (
              <>
                <div className="flex items-center gap-2 pr-1">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-[12px] font-semibold text-slate-700">
                    {initial}
                  </span>
                  <div className="leading-tight">
                    <div className="max-w-[160px] truncate text-[12px] font-medium text-slate-900">{user?.email}</div>
                    <div className="text-[11px] text-slate-500">{roleLabel}</div>
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Sign out">
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/login">Sign In</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link to="/register">Report an Issue</Link>
                </Button>
              </>
            )}
          </div>

          <button
            className="md:hidden -mr-2 flex h-9 w-9 items-center justify-center rounded-full text-slate-700 hover:bg-slate-900/5"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {menuOpen && (
          <div className="md:hidden border-t border-slate-900/[0.06] px-5 pb-5 pt-2 animate-fade-in">
            <nav className="flex flex-col">
              {items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className="py-3 text-[17px] font-medium text-slate-900 border-b border-slate-200/70"
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-[13px] text-slate-500">Appearance</span>
              <ThemeSegmented />
            </div>
            <div className="mt-4 flex flex-col gap-2">
              {isAuthenticated ? (
                <>
                  <p className="text-[13px] text-slate-500 truncate">
                    Signed in as {user?.email} · {roleLabel}
                  </p>
                  <Button variant="secondary" onClick={handleLogout}>
                    <LogOut className="h-4 w-4" /> Sign Out
                  </Button>
                </>
              ) : (
                <>
                  <Button asChild>
                    <Link to="/register">Report an Issue</Link>
                  </Button>
                  <Button variant="secondary" asChild>
                    <Link to="/login">Sign In</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-6xl px-5 py-8 text-[12px] text-slate-500">
          <p className="pb-4 border-b border-slate-200 leading-relaxed">
            CiviSense is a civic-tech prototype that uses explainable AI to help municipal officers prioritise
            infrastructure complaints. Every AI recommendation is reviewed by a human officer. In an emergency,
            call 112 (police / fire / ambulance) first.
          </p>
          <div className="pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p>Copyright © {new Date().getFullYear()} CiviSense Research Prototype. Not an official government service.</p>
            <div className="flex flex-wrap items-center gap-4">
              <ThemeSegmented />
              <Link to="/#how-it-works" className="hover:text-slate-900">How it Works</Link>
              <Link to="/report" className="hover:text-slate-900">Report an Issue</Link>
              <Link to="/login" className="hover:text-slate-900">Officer Sign In</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
