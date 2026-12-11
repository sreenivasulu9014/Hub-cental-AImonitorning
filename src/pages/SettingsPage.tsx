import { useState, useEffect } from "react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Activity, Bell, CheckCircle2, CreditCard, Database, Gift, KeyRound, LogOut, Receipt, RefreshCcw, Save, Share2, Shield, UserRound, XCircle } from "lucide-react";
import { toast } from "sonner";
import { API_BASE_URL, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

const sections = [
  { id: "account", label: "Account details", icon: UserRound },
  { id: "notifications", label: "Notifications & reports", icon: Bell },
  { id: "billing", label: "Billing, plan & subscription", icon: CreditCard },
  { id: "invoices", label: "Invoices", icon: Receipt },
  { id: "monitoring", label: "Monitoring preferences", icon: Activity },
  { id: "security", label: "Security", icon: Shield },
  { id: "api", label: "API access", icon: KeyRound },
  { id: "affiliate", label: "Affiliate", icon: Gift },
  { id: "referral", label: "Referral", icon: Share2 },
] as const;

function SettingsCard({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
    <h2 className="text-lg font-semibold">{title}</h2>
    {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
    {children && <div className="mt-5">{children}</div>}
  </section>;
}

function MonitoringPreferences() {
  const [refreshInterval, setRefreshInterval] = useState(
    localStorage.getItem("uptime_ui_refresh_sec") || "15"
  );
  const [engineStatus, setEngineStatus] = useState<any>(null);
  const [checking, setChecking] = useState(false);

  const checkHealth = async () => {
    setChecking(true);
    try {
      const res = await apiFetch("/uptime/status");
      if (res.ok) {
        setEngineStatus(await res.json());
      } else {
        setEngineStatus({ status: "error" });
      }
    } catch {
      setEngineStatus({ status: "offline" });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem("uptime_ui_refresh_sec", refreshInterval);
    toast.success("Monitoring preferences saved");
  };

  return (
    <div className="space-y-4">

      {/* Engine Status Card */}
      <div className="glass-card p-6 rounded-2xl border border-border space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Database className="w-5 h-5 text-primary" />
            <div>
              <h2 className="text-base font-bold text-foreground">Backend & MySQL Connection</h2>
              <p className="text-xs text-muted-foreground">API endpoint: {API_BASE_URL}</p>
            </div>
          </div>
          <button
            onClick={checkHealth}
            disabled={checking}
            className="px-3.5 py-2 rounded-xl bg-secondary hover:bg-secondary/80 text-xs font-semibold flex items-center gap-2 border border-border"
          >
            <RefreshCcw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
            Test Connection
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="p-4 rounded-xl bg-secondary/40 border border-border">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Engine Status</p>
            <div className="flex items-center gap-2 mt-1.5">
              {checking ? <span className="text-sm text-muted-foreground">Checking…</span> : engineStatus?.status === "operational" ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-success" />
                  <span className="text-sm font-bold text-success">Operational</span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-destructive" />
                  <span className="text-sm font-bold text-destructive">Offline</span>
                </>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-secondary/40 border border-border">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Database</p>
            <p className="text-sm font-bold text-foreground mt-1.5">
              {engineStatus?.database || "Not Connected"}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-secondary/40 border border-border">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Tracked Sites</p>
            <p className="text-sm font-bold text-foreground mt-1.5">
              {engineStatus?.total_monitors ?? "—"} websites
            </p>
          </div>
        </div>
      </div>

      {/* Dashboard Refresh Form */}
      <form onSubmit={handleSave} className="glass-card p-6 rounded-2xl border border-border space-y-5">
        <div className="flex items-center gap-3">
          <Activity className="w-5 h-5 text-primary" />
          <div>
            <h2 className="text-base font-bold text-foreground">Live Dashboard Auto-Refresh</h2>
            <p className="text-xs text-muted-foreground">How often your dashboard fetches updated uptime results.</p>
          </div>
        </div>

        <div>
          <label htmlFor="monitor-refresh-interval" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-2">
            UI Polling Interval
          </label>
          <select
            id="monitor-refresh-interval"
            value={refreshInterval}
            onChange={(e) => setRefreshInterval(e.target.value)}
            className="w-full sm:w-64 bg-secondary/60 border border-border rounded-xl px-3.5 py-2.5 text-sm text-foreground"
          >
            <option value="5">Every 5 seconds</option>
            <option value="10">Every 10 seconds</option>
            <option value="15">Every 15 seconds (Default)</option>
            <option value="30">Every 30 seconds</option>
            <option value="60">Every 60 seconds</option>
          </select>
        </div>

        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 hover:bg-primary/90 transition-all"
        >
          <Save className="w-4 h-4" />
          Save Settings
        </button>
      </form>
    </div>
  );
}

const linkClass = "inline-flex items-center rounded-lg border border-border bg-secondary/40 px-3 py-2 text-sm font-medium hover:bg-secondary";

function SettingsPage() {
  const { user, logout } = useAuth();
  const [params] = useSearchParams();
  const current = sections.find(({ id }) => id === params.get("section"))?.id ?? "account";

  const content: Record<typeof current, ReactNode> = {
    account: <SettingsCard title="Account details" description="Your signed-in NEXWATCH account.">
      <dl className="grid gap-4 rounded-lg border border-border bg-background/50 p-4 sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Name</dt><dd className="mt-1 break-words text-sm font-medium">{user?.name || "—"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Email</dt><dd className="mt-1 break-all text-sm font-medium">{user?.email || "—"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Workspace role</dt><dd className="mt-1 text-sm font-medium capitalize">{user?.role?.replace(/_/g, " ") || "—"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Workspace ID</dt><dd className="mt-1 text-sm font-medium">{user?.team_id ?? "—"}</dd></div>
      </dl>
    </SettingsCard>,
    notifications: <SettingsCard title="Notifications & reports" description="Review monitor alerts and export your inventory. External alert delivery and scheduled reports are unavailable.">
      <div className="flex flex-wrap gap-2">
        <Link className={linkClass} to="/app/alerts">View alerts</Link>
        <Link className={linkClass} to="/app/tools#reports">Open reports</Link>
        <Link className={linkClass} to="/app/integrations">Browse integrations</Link>
      </div>
    </SettingsCard>,
    billing: <SettingsCard title="Billing, plan & subscription" description="Billing and plan management are unavailable in this workspace.">
      <Link className={linkClass} to="/pricing">View pricing preview</Link>
    </SettingsCard>,
    invoices: <SettingsCard title="Invoices" description="Invoices will appear here when workspace billing is available." />,
    monitoring: <MonitoringPreferences />,
    security: <SettingsCard title="Security" description="NEXWATCH supports Google sign-in and email verification codes.">
      <p className="mb-3 text-sm text-muted-foreground">Sign out to end this browser session.</p>
      <button type="button" onClick={logout} className={linkClass}>Sign out of this browser</button>
    </SettingsCard>,
    api: <SettingsCard title="API access" description="Account, read-only, and monitor-specific API keys are unavailable in this workspace.">
      <div className="flex flex-wrap gap-2">
        <Link className={linkClass} to="/app/integrations?category=api">View API options</Link>
        <Link className={linkClass} to="/api-docs">Read API documentation</Link>
      </div>
    </SettingsCard>,
    affiliate: <SettingsCard title="Affiliate" description="An affiliate program is unavailable in this workspace." />,
    referral: <SettingsCard title="Referral" description="Referral links and rewards are unavailable in this workspace." />,
  };

  return <div className="space-y-5 pb-12">
    <header>
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Settings</h1>
      <p className="mt-1 text-sm text-muted-foreground">Manage your account and monitoring preferences.</p>
    </header>
    <div className="grid items-start gap-4 md:grid-cols-[13rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-card p-2 md:grid-cols-1">
        {sections.map(({ id, label, icon: Icon }) => (
          <Link key={id} to={`?section=${id}`} aria-current={current === id ? "page" : undefined}
            className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-medium sm:text-sm ${current === id ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />{label}
          </Link>
        ))}
        <button type="button" onClick={logout} className="col-span-full mt-1 flex items-center gap-2 border-t border-border px-3 py-2.5 text-left text-sm font-medium text-destructive hover:bg-destructive/10">
          <LogOut className="h-4 w-4" aria-hidden="true" />Log out
        </button>
      </nav>
      <div className="min-w-0">{content[current]}</div>
    </div>
  </div>;
}

export default SettingsPage;
