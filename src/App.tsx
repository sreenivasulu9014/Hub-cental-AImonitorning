import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth-context";

const LoginPage = lazy(() => import("./pages/LoginPage"));
const DashboardLayout = lazy(() => import("./components/DashboardLayout"));
const MonitoringPage = lazy(() => import("./pages/MonitoringPage"));
const IncidentsPage = lazy(() => import("./pages/IncidentsPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const IntegrationsPage = lazy(() => import("./pages/IntegrationsPage"));
const OverviewPage = lazy(() => import("./pages/OverviewPage"));
const InfrastructureModulePage = lazy(() => import("./pages/InfrastructureModulePage"));
const PublicWebsite = lazy(() => import("./pages/PublicWebsite"));
const CommandCenterPage = lazy(() => import("./pages/CommandCenterPage"));
const AICenterPage = lazy(() => import("./pages/AICenterPage"));

const queryClient = new QueryClient();

const WebsiteMonitorRedirect = () => {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: "/app/monitors", search, hash }} replace />;
};

const ProtectedWorkspace = () => {
  const { isAuthenticated, authReady } = useAuth();
  const { pathname, search } = useLocation();
  if (!authReady) return <div className="min-h-screen grid place-items-center bg-background text-sm text-muted-foreground">Restoring secure session…</div>;
  const incidentLink = pathname === "/app/incidents" && /^\?incident=[1-9][0-9]{0,18}$/.test(search);
  const loginUrl = incidentLink ? `/login?${new URLSearchParams({ next: pathname + search })}` : "/login";
  return isAuthenticated ? <Outlet /> : <Navigate to={loginUrl} replace />;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Suspense fallback={<div className="min-h-screen grid place-items-center bg-background text-sm text-muted-foreground">Loading NEXWATCH…</div>}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<PublicWebsite />} />
            <Route path="/features" element={<PublicWebsite />} />
            <Route path="/website-monitoring" element={<PublicWebsite />} />
            <Route path="/wordpress-monitoring" element={<PublicWebsite />} />
            <Route path="/server-monitoring" element={<PublicWebsite />} />
            <Route path="/domain-monitoring" element={<PublicWebsite />} />
            <Route path="/dns-monitoring" element={<PublicWebsite />} />
            <Route path="/ssl-monitoring" element={<PublicWebsite />} />
            <Route path="/ip-monitoring" element={<PublicWebsite />} />
            <Route path="/network-monitoring" element={<PublicWebsite />} />
            <Route path="/security-monitoring" element={<PublicWebsite />} />
            <Route path="/backup-monitoring" element={<PublicWebsite />} />
            <Route path="/integrations" element={<PublicWebsite />} />
            <Route path="/pricing" element={<PublicWebsite />} />
            <Route path="/documentation" element={<PublicWebsite />} />
            <Route path="/api-docs" element={<PublicWebsite />} />
            <Route path="/blog" element={<PublicWebsite />} />
            <Route path="/blog/:slug" element={<PublicWebsite />} />
            <Route path="/about" element={<PublicWebsite />} />
            <Route path="/contact" element={<PublicWebsite />} />
            <Route path="/register" element={<PublicWebsite />} />
            <Route path="/forgot-password" element={<PublicWebsite />} />
            <Route path="/privacy" element={<PublicWebsite />} />
            <Route path="/terms" element={<PublicWebsite />} />
            <Route path="/faq" element={<PublicWebsite />} />
            <Route element={<ProtectedWorkspace />}>
              <Route path="/app" element={<DashboardLayout />}>
                <Route index element={<Navigate to="overview" replace />} />
                <Route path="overview" element={<OverviewPage />} />
                <Route path="command-center" element={<CommandCenterPage />} />
                <Route path="monitors" element={<MonitoringPage />} />
                <Route path="websites" element={<WebsiteMonitorRedirect />} />
                <Route path="incidents" element={<IncidentsPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="integrations" element={<IntegrationsPage />} />
                <Route path="modules/integrations" element={<Navigate to="/app/integrations" replace />} />
                <Route path="tools" element={<InfrastructureModulePage allTools />} />
                <Route path="ai-insights" element={<AICenterPage />} />
                <Route path="modules/:slug" element={<InfrastructureModulePage />} />
                <Route path=":slug" element={<InfrastructureModulePage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
