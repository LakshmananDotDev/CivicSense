import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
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

const UnauthorizedPage = () => <div className="p-8 text-center text-red-600 font-bold text-2xl">403 - Unauthorized Access</div>;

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
