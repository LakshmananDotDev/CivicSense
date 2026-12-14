import React from 'react';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Layout } from './components/layout/Layout';
import { ProtectedRoute } from './components/layout/ProtectedRoute';

// Pages
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';

import { SubmitComplaintPage } from './pages/SubmitComplaintPage';
import { MyComplaintsPage } from './pages/MyComplaintsPage';

import { OfficerDashboard } from './pages/OfficerDashboard';
import { ComplaintDetailView } from './pages/ComplaintDetailView';

import { AdminPanel } from './pages/AdminPanel';
import { ResourcesPage } from './pages/ResourcesPage';

const UnauthorizedPage = () => (
  <div className="mx-auto max-w-md px-5 py-28 text-center animate-fade-up">
    <h1 className="text-[32px] font-semibold tracking-[-0.03em]">This page isn't available</h1>
    <p className="mt-2 text-[17px] text-slate-500">Your account doesn't have access to it.</p>
    <Link to="/" className="mt-6 inline-flex h-10 items-center rounded-full bg-(--color-accent) px-5 text-[15px] font-medium text-accent-fg">
      Go to home
    </Link>
  </div>
);

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            {/* Public Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />

            {/* Citizen Routes */}
            <Route element={<ProtectedRoute allowedRoles={['CITIZEN']} />}>
              <Route path="/report" element={<SubmitComplaintPage />} />
              <Route path="/my-complaints" element={<MyComplaintsPage />} />
            </Route>

            {/* Officer Routes */}
            <Route element={<ProtectedRoute allowedRoles={['OFFICER']} />}>
              <Route path="/dashboard" element={<OfficerDashboard />} />
              <Route path="/dashboard/complaints/:id" element={<ComplaintDetailView />} />
              <Route path="/resources" element={<ResourcesPage />} />
            </Route>

            {/* Admin Routes */}
            <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
              <Route path="/admin" element={<AdminPanel />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
