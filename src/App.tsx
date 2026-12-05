/**
 * The Scripts page is public. Dashboard routes use the access and sign-in guards.
 */

import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import AccessGate from './components/AccessGate';
import Setup from './pages/Setup';
import Login from './pages/Login';
import Admin from './pages/Admin';
import Scripts from './pages/Scripts';
import { ChangeLog, Documentation, ScriptChangeLog } from './pages/HelpPages';

function Spinner({ label }: { label: string }) {
  return (
    <div className="min-h-screen ww-sidebar flex items-center justify-center font-sans">
      <div className="text-center">
        <div className="w-8 h-8 border-4 border-violet-400 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
        <p className="text-xs text-white/60 font-mono">{label}</p>
      </div>
    </div>
  );
}

function ProtectedAdminRoute({ children }: { children: React.ReactNode }) {
  const { user, setupCompleted } = useAuth();
  if (!setupCompleted) return <Navigate to="/setup" replace />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function DashboardGate() {
  const { isInitialising } = useAuth();
  if (isInitialising) return <Spinner label="Starting WallpaperWizard…" />;

  return <AccessGate><Outlet /></AccessGate>;
}

export default function App() {
  return (
    <ThemeProvider>
      <Router>
        <Routes>
          <Route path="/script" element={<Scripts />} />
          <Route element={<AuthProvider><DashboardGate /></AuthProvider>}>
            <Route path="/setup" element={<Setup />} />
            <Route path="/login" element={<Login />} />
            <Route path="/admin" element={<ProtectedAdminRoute><Admin /></ProtectedAdminRoute>}>
              <Route path="changelog" element={<ChangeLog />} />
              <Route path="script-changelog" element={<ScriptChangeLog />} />
              <Route path="documentation" element={<Documentation />} />
            </Route>
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Route>
        </Routes>
      </Router>
    </ThemeProvider>
  );
}
