import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity, AlertTriangle, Settings, ChevronRight, Clock, Radio, Database,
  LayoutDashboard, Bell, PanelsTopLeft, Users, Puzzle,
  Search, Menu, X, LogOut,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

const groups = [
  {
    title: "Workspace",
    items: [
      { to: "/app/overview", icon: LayoutDashboard, label: "Overview" },
      { to: "/app/command-center", icon: Activity, label: "Command Center" },
      { to: "/app/monitors", icon: Radio, label: "All Monitoring" },
      { to: "/app/incidents", icon: AlertTriangle, label: "Incidents" },
      { to: "/app/alerts", icon: Bell, label: "Alerts & Notifications" },
      { to: "/app/tools", icon: PanelsTopLeft, label: "Monitoring Tools" },
    ],
  },
  {
    title: "Administration",
    items: [
      { to: "/app/integrations", icon: Puzzle, label: "Integrations" },
      { to: "/app/team", icon: Users, label: "Team Management" },
      { to: "/app/settings", icon: Settings, label: "Settings" },
    ],
  },
];

const DashboardLayout = () => {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [apiStatus, setApiStatus] = useState<"checking" | "connected" | "sign-in" | "denied" | "unavailable">("checking");
  const statusLabel = {
    checking: "Checking connection…",
    connected: "API & database connected",
    "sign-in": "Sign in required",
    denied: "Monitoring access denied",
    unavailable: "Backend unavailable",
  }[apiStatus];
  const statusColor = apiStatus === "connected" ? "bg-success animate-pulse" : apiStatus === "checking" ? "bg-amber-400" : "bg-destructive";
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    const checkStatus = async () => {
      try {
        const res = await apiFetch("/uptime/status");
        if (mounted) setApiStatus(res.ok ? "connected" : res.status === 401 ? "sign-in" : res.status === 403 ? "denied" : "unavailable");
      } catch {
        if (mounted) setApiStatus("unavailable");
      }
    };
    checkStatus();
    const timer = setInterval(checkStatus, 20000);
    return () => { mounted = false; clearInterval(timer); };
  }, []);

  return (
    <div className="h-screen bg-background flex overflow-hidden">
      {mobileNavOpen && <button aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} className="fixed inset-0 z-40 bg-black/50 lg:hidden" />}
      <aside className={`fixed inset-y-0 left-0 z-50 w-[280px] bg-sidebar border-r border-sidebar-border flex flex-col shadow-2xl transition-transform lg:relative lg:translate-x-0 ${mobileNavOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="h-[76px] px-5 flex items-center justify-between gap-3 border-b border-sidebar-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-primary/40 flex items-center justify-center shadow-[0_0_20px_rgba(20,184,166,0.3)]">
              <Radio className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-foreground tracking-tight text-base">NEX<span className="text-primary">WATCH</span></div>
              <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-[0.16em] mt-0.5">Complete infrastructure visibility</div>
            </div>
          </div>
          <button aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} className="lg:hidden p-2 text-muted-foreground"><X className="w-4 h-4" /></button>
        </div>

        <div className="px-4 py-3 border-b border-sidebar-border/70">
          <form onSubmit={(event) => { event.preventDefault(); navigate(`/app/monitors?q=${encodeURIComponent(globalSearch)}`); setMobileNavOpen(false); }} className="w-full flex items-center gap-2 rounded-lg border border-border/70 bg-secondary/40 px-3">
            <Search className="w-3.5 h-3.5 text-muted-foreground" /><input value={globalSearch} onChange={(event) => setGlobalSearch(event.target.value)} aria-label="Search monitors" placeholder="Search monitors" className="h-9 min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground" /><kbd className="text-[10px] rounded border border-border px-1 text-muted-foreground">↵</kbd>
          </form>
        </div>

        <nav className="flex-1 px-3 py-3 overflow-y-auto custom-scrollbar">
          {groups.map((group) => (
            <section key={group.title} className="mb-4">
              <p className="px-3 mb-1.5 text-[10px] font-bold text-muted-foreground uppercase tracking-[0.17em]">{group.title}</p>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLink key={item.to} to={item.to} onClick={() => setMobileNavOpen(false)} className={({ isActive }) => `group flex items-center gap-3 px-3 py-2 rounded-lg border transition-colors ${isActive ? "bg-primary/10 border-primary/20 text-primary" : "bg-transparent border-transparent text-muted-foreground hover:bg-secondary/50 hover:text-foreground"}`}>
                    {({ isActive }) => <><item.icon className={`w-4 h-4 shrink-0 ${isActive ? "text-primary" : "group-hover:text-foreground"}`} /><span className={`text-[13px] flex-1 ${isActive ? "font-semibold" : "font-medium"}`}>{item.label}</span>{isActive && <ChevronRight className="w-3 h-3 opacity-60" />}</>}
                  </NavLink>
                ))}
              </div>
            </section>
          ))}
        </nav>

        <div className="p-3 border-t border-sidebar-border bg-card/20 shrink-0">
          <div className="px-3 py-3 rounded-xl bg-secondary/40 border border-border/60">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Database className="w-3.5 h-3.5 text-primary" />Live monitoring engine</span>
              <span className={`h-2 w-2 rounded-full ${statusColor}`} />
            </div>
            <p className="text-xs font-semibold text-foreground mt-1.5">{statusLabel}</p>
            <p className="text-[10px] text-muted-foreground mt-1">Live website and TLS probes</p>
          </div>
          <div className="flex items-center justify-between px-2 pt-3">
            <div className="min-w-0"><p className="text-[11px] font-medium truncate">{user?.name || user?.email || "Workspace user"}</p><p className="text-[10px] text-muted-foreground capitalize">{user?.role?.replace("_", " ") || "member"}</p></div>
            <button onClick={logout} title="Sign out" className="p-2 rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"><LogOut className="w-4 h-4" /></button>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col h-screen overflow-hidden relative">
        <header className="h-[60px] border-b border-border flex items-center justify-between px-4 md:px-8 shrink-0 bg-background/80 backdrop-blur-xl z-30">
          <div className="flex items-center gap-3">
            <button aria-label="Open navigation" onClick={() => setMobileNavOpen(true)} className="lg:hidden p-2 -ml-2 text-muted-foreground"><Menu className="w-4 h-4" /></button>
            <span className={`h-2 w-2 rounded-full ${statusColor}`} />
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Infrastructure health</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 text-xs font-semibold text-foreground tabular-nums sm:flex"><Clock className="h-3.5 w-3.5 text-primary/70" />{currentTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })}</span>
            <NavLink to="/app/settings" aria-label="Settings" title="Settings" className={({ isActive }) => `flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-secondary ${isActive ? "text-primary" : "text-muted-foreground"}`}>
              <Settings aria-hidden="true" className="h-4 w-4" /><span className="hidden sm:inline">Settings</span>
            </NavLink>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 md:p-8 bg-background custom-scrollbar">
          <div className="max-w-[1500px] mx-auto"><Outlet /></div>
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
