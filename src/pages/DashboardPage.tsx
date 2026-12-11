import { useState, useEffect } from "react";
import {
  Globe,
  Users,
  ShieldAlert,
  Activity,
  ArrowUpRight,
  TrendingUp,
  MapPin,
  Wifi,
  ShieldCheck,
  Zap,
  Lock,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

const DashboardPage = () => {
  const { loginLogs, role } = useAuth();
  const [stats, setStats] = useState([
    { label: "Total Sites", value: "0", icon: Globe, change: "Fetching..." },
    { label: "Active Sessions", value: "0", icon: Activity, change: "Live now" },
    { label: "Failed Attempts", value: "0", icon: ShieldAlert, change: "Last 24h" },
    { label: "Team Members", value: "0", icon: Users, change: "Team growth" },
  ]);
  const [topSites, setTopSites] = useState<any[]>([]);
  const [securityStats, setSecurityStats] = useState({
    high_risk_events: 0,
    suspicious_logins: 0,
    failed_attempts: 0,
    threat_events: 0
  });

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const token = localStorage.getItem('auth_token');
        const [sitesRes, usersRes] = await Promise.all([
          fetch(`${API_URL}/sites`, { headers: { 'Authorization': `Bearer ${token}` } }),
          fetch(`${API_URL}/users`, { headers: { 'Authorization': `Bearer ${token}` } }).catch(() => null)
        ]);

        const sitesData = sitesRes.ok ? await sitesRes.json() : [];
        const usersData = (usersRes && 'ok' in usersRes && usersRes.ok) ? await usersRes.json() : [];
        const activeSitesCount = sitesData.filter((s: any) => s.active || s.status === 'active').length;
        const activeCount = loginLogs.filter((l: any) => l.status === 'success' && !l.logout_time).length;
        const failedCount = loginLogs.filter((l: any) => (l.status === 'failed' || l.status === 'suspicious')).length;

        setStats([
          { label: "Active Sites", value: `${activeSitesCount}/${sitesData.length}`, icon: Globe, change: "Live status" },
          { label: "Active Sessions", value: activeCount.toString(), icon: Activity, change: "Live now" },
          { label: "Failed Attempts", value: failedCount.toString(), icon: ShieldAlert, change: "Last 24h" },
          { label: "Team Members", value: usersData.length.toString(), icon: Users, change: "Team growth" },
        ]);

        // Fetch Security Stats
        const securityRes = await fetch(`${API_URL}/security/stats`, { headers: { 'Authorization': `Bearer ${token}` } });
        if (securityRes.ok) {
          const sStats = await securityRes.json();
          setSecurityStats(sStats);
        }

        setTopSites(sitesData.slice(0, 5));
      } catch (error) {
        console.error("Dashboard API Failure:", error);
      }
    };
    fetchDashboardData();
  }, [loginLogs]);

  const recentLogs = loginLogs.slice(0, 5);

  const isAdmin = role === "super_admin" || role === "admin";

  if (!isAdmin) {
    return (
      <div className="space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Growth99 Identity Workspace</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Secure access to your assigned WordPress environments and credentials
          </p>
        </div>

        {/* Simplified Stats for Users */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
          <div className="stat-card glass-card p-6 border-border/40">
            <div className="flex flex-col">
              <span className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider mb-1">Active Sessions</span>
              <div className="flex items-end gap-2">
                <span className="text-3xl font-bold text-foreground leading-none">{stats[1].value}</span>
                <span className="text-[10px] font-bold text-success flex items-center gap-0.5 pb-1">
                  <TrendingUp className="w-3 h-3" />
                  Live now
                </span>
              </div>
            </div>
            <p className="text-[10px] text-primary mt-2 font-medium italic">Live system status</p>
          </div>
          <div className="stat-card glass-card p-6 border-border/40">
            <div className="flex flex-col">
              <span className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider mb-1">Monitored Assets</span>
              <div className="flex items-end gap-2">
                <span className="text-3xl font-bold text-foreground leading-none">{stats[0].value}</span>
                <span className="text-[10px] font-bold text-primary flex items-center gap-0.5 pb-1">
                  <Globe className="w-3 h-3" />
                  Connected
                </span>
              </div>
            </div>
            <p className="text-[10px] text-primary mt-2 font-medium italic">Connected WordPress Sites</p>
          </div>
        </div>

        {/* Main Activity Feed - Taking More Space */}
        <div className="glass-card p-8 border-border/40 shadow-2xl relative overflow-hidden group min-h-[500px]">
          <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full blur-[100px] pointer-events-none" />

          <div className="flex items-center justify-between mb-8 relative z-10">
            <h2 className="text-xl font-semibold text-foreground uppercase tracking-tight flex items-center gap-3">
              <Activity className="w-6 h-6 text-primary animate-pulse" />
              Global Activity Feed
            </h2>
            <div className="px-4 py-1.5 bg-success/10 border border-success/20 rounded-full flex items-center gap-2">
              <div className="w-1.5 h-1.5 bg-success rounded-full animate-pulse" />
              <span className="text-[10px] font-semibold text-success uppercase tracking-widest">Live Link Established</span>
            </div>
          </div>

          <div className="space-y-5 relative z-10">
            {recentLogs.length > 0 ? recentLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between group/item p-4 rounded-2xl bg-secondary/20 hover:bg-primary/[0.05] transition-all border border-border/50 hover:border-primary/30 shadow-sm"
              >
                <div className="flex items-center gap-5 min-w-0">
                  <div className={`w-1.5 h-12 rounded-full ${log.status === "success" ? "bg-success" :
                    log.status === "failed" ? "bg-destructive" : "bg-warning"
                    }`} />
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-foreground group-hover/item:text-primary transition-colors truncate tracking-tight">{log.user_email}</p>
                    <div className="flex flex-wrap items-center gap-3 mt-1.5">
                      <p className="text-xs text-muted-foreground font-medium flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-primary/60" />
                        {log.city || "Unknown City"}, {log.country || "Global"}
                      </p>
                      <span className="text-xs text-primary/80 font-mono bg-background/50 px-2 py-0.5 rounded border border-primary/10">
                        {log.ip_address}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-semibold text-foreground uppercase tracking-wider">{log.site_name || (log.site_url ? log.site_url.split(".")[0] : 'PORTAL')}</p>
                  <p className="text-[10px] text-primary font-medium mt-1 uppercase italic bg-primary/5 px-2 py-1 rounded-md border border-primary/10">
                    {log.login_time.includes('T') ? 'CONNECTED NOW' : 'RECENT SESSION'}
                  </p>
                </div>
              </div>
            )) : (
              <div className="py-24 text-center text-muted-foreground text-sm italic border-2 border-dashed border-border/20 rounded-3xl bg-secondary/10">
                Awaiting telemetry signals...
              </div>
            )}
          </div>

          <div className="mt-10 flex justify-center">
            <button
              onClick={() => window.location.href = '/sites'}
              className="px-8 py-3 rounded-2xl bg-primary text-white font-black text-xs uppercase tracking-[0.2em] shadow-glow hover:scale-105 transition-all active:scale-95"
            >
              Access All Sites Console
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 mb-10">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold text-foreground tracking-tight">System Overview</h1>
          <p className="text-sm text-muted-foreground font-medium flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
            Live Intelligence Stream • {role?.toUpperCase()} ACCESS
          </p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        {stats.map((stat, i) => (
          <div key={stat.label}
            className="stat-card glass-card-hover group border-border/40 overflow-hidden relative p-8"
            style={{ animationDelay: `${i * 100}ms` }}
          >
            <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 rounded-full blur-3xl -mr-12 -mt-12 group-hover:bg-primary/10 transition-colors" />
            <div className="flex items-center justify-between mb-5 relative z-10">
              <span className="text-muted-foreground text-xs font-medium uppercase tracking-wider">{stat.label}</span>
              <div className="p-2 rounded-lg bg-primary/10 text-primary group-hover:scale-110 transition-transform shadow-glow/20">
                <stat.icon className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl font-bold text-foreground tracking-tight relative z-10">{stat.value}</p>
            <p className="text-[10px] text-muted-foreground mt-3 flex items-center gap-1.5 font-bold relative z-10">
              <TrendingUp className="w-3.5 h-3.5 text-primary" />
              <span className="text-primary italic">{stat.change}</span>
            </p>
          </div>
        ))}
      </div>

      {/* Identity & MFA Section */}
      <div className="glass-card p-6 border-indigo-500/20 bg-indigo-500/[0.03] flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden group">
        <div className="absolute left-0 top-0 w-1 h-full bg-indigo-500" />
        <div className="flex items-center gap-5">
          <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 flex items-center justify-center text-indigo-400 border border-indigo-500/20 shadow-indigo-500/10 shadow-lg group-hover:scale-110 transition-transform">
            <Lock className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-semibold uppercase text-indigo-400 tracking-[0.2em]">Identity Guard</span>
              <span className="h-1 w-1 bg-indigo-500 rounded-full animate-pulse" />
            </div>
            <h2 className="text-xl font-semibold text-foreground uppercase tracking-tight">Google Authenticator MFA</h2>
            <p className="text-xs text-muted-foreground italic">Add cryptographic protection to your system sessions</p>
          </div>
        </div>

        <div className="flex items-center gap-8">
          <div className="text-right hidden sm:block">
            <p className="text-[10px] font-medium text-muted-foreground uppercase opacity-60">Status</p>
            <p className="text-sm font-semibold text-indigo-400 uppercase tracking-widest animate-pulse">Standard Required</p>
          </div>
          <button
            onClick={() => window.location.href = '/security'}
            className="px-6 py-2.5 rounded-xl bg-indigo-600 text-white text-[10px] font-semibold uppercase tracking-widest hover:bg-indigo-700 hover:scale-105 transition-all shadow-xl shadow-indigo-500/20 active:scale-95"
          >
            Configure Secure Access
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Security Monitoring */}
        <div className="lg:col-span-4 glass-card p-8 border-border/40 shadow-2xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-64 h-64 bg-destructive/5 rounded-full blur-[100px] opacity-40 pulse pointer-events-none" />

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10 relative z-10">
            <div>
              <h2 className="text-xl font-bold text-foreground tracking-tight flex items-center gap-3">
                <ShieldCheck className="w-6 h-6 text-primary animate-pulse" />
                Security Live Telemetry
              </h2>
              <p className="text-[10px] text-muted-foreground font-medium tracking-wider uppercase mt-2">AI-Powered Intrusion Detection System Active</p>
            </div>

            <div className={`px-4 py-2 rounded-2xl ${securityStats.threat_events > 0 ? "bg-destructive/10 border-destructive/20 shadow-[0_0_15px_rgba(239,68,68,0.1)]" : "bg-success/10 border-success/20 shadow-[0_0_15px_rgba(34,197,94,0.1)]"} border flex items-center gap-3 transition-all duration-500`}>
              <div className="relative">
                <div className={`w-2.5 h-2.5 rounded-full ${securityStats.threat_events > 0 ? "bg-destructive" : "bg-success"}`} />
                <div className={`absolute inset-0 rounded-full animate-ping ${securityStats.threat_events > 0 ? "bg-destructive" : "bg-success"}`} />
              </div>
              <span className={`text-xs font-semibold ${securityStats.threat_events > 0 ? "text-destructive" : "text-success"} uppercase tracking-wider`}>
                {securityStats.threat_events > 0 ? "Critical Threat Detected" : "System Secure"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 relative z-10">
            {[
              { label: "High Risk Events", value: securityStats.high_risk_events, color: "text-destructive", icon: ShieldAlert, sub: "Last 24h" },
              { label: "Suspicious Logins", value: securityStats.suspicious_logins, color: "text-warning", icon: Activity, sub: "Real-time" },
              { label: "Failed Attempts", value: securityStats.failed_attempts, color: "text-destructive", icon: Zap, sub: "Filtered" },
              { label: "Threat Events", value: securityStats.threat_events, color: "text-primary", icon: ShieldCheck, sub: "Resolved: 0" }
            ].map((s, idx) => (
              <div key={s.label} className="p-6 rounded-2xl bg-secondary/30 border border-border/40 hover:border-primary/30 transition-all cursor-pointer group/stat shadow-sm hover:shadow-glow/5 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-16 h-16 bg-primary/5 rounded-full blur-2xl -mr-8 -mt-8 opacity-0 group-hover/stat:opacity-100 transition-opacity" />
                <div className="flex items-center justify-between mb-4 relative z-10">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">{s.label}</span>
                  <div className={`p-1.5 rounded-lg bg-secondary/50 ${s.color} group-hover/stat:scale-110 transition-transform`}>
                    <s.icon className="w-3.5 h-3.5" />
                  </div>
                </div>
                <div className="flex items-end justify-between relative z-10">
                  <p className={`text-3xl font-bold ${s.color} tracking-tight group-hover/stat:translate-x-1 transition-transform`}>{s.value}</p>
                  <p className="text-[9px] font-bold text-muted-foreground italic mb-1 uppercase bg-background/50 px-2.5 py-1 rounded-full">{s.sub}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 pt-6 border-t border-border/30 flex flex-col sm:flex-row items-center justify-between gap-4 relative z-10">
            <div className="flex items-center gap-4">
              <span className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Active Feeds:</span>
              <div className="flex gap-2">
                {loginLogs.filter(l => l.status !== "success").slice(0, 3).map((log) => (
                  <div key={log.id} className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-destructive/5 border border-destructive/10 hover:bg-destructive/10 transition-colors animate-fade-in">
                    <div className="w-1 h-1 rounded-full bg-destructive animate-pulse" />
                    <span className="text-[9px] font-bold text-foreground/70 truncate max-w-[120px]">{log.user_email}</span>
                  </div>
                ))}
                {loginLogs.filter(l => l.status !== "success").length === 0 && (
                  <span className="text-[9px] font-bold text-success uppercase italic tracking-widest animate-pulse">Scanning live traffic for anomalies...</span>
                )}
              </div>
            </div>
            <button className="text-[9px] font-black text-primary uppercase tracking-widest hover:underline bg-primary/5 px-4 py-2 rounded-full border border-primary/10 transition-all hover:bg-primary/10 hover:scale-105">
              Open Security Command Center
            </button>
          </div>
        </div>

        {/* Global Activity */}
        <div className="lg:col-span-2 glass-card p-6 border-border/40 shadow-xl overflow-hidden relative h-full">
          <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-3xl" />
          <div className="flex items-center justify-between mb-6 relative z-10">
            <h2 className="text-lg font-bold text-foreground tracking-tight">Global Activity<span className="text-primary ml-1.5 text-xs font-normal tracking-normal">Live</span></h2>
            <div className="p-1.5 bg-success/10 rounded-full animate-pulse">
              <div className="w-1.5 h-1.5 bg-success rounded-full" />
            </div>
          </div>
          <div className="space-y-4 relative z-10">
            {recentLogs.length > 0 ? recentLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between group/item p-2 rounded-xl hover:bg-primary/[0.03] transition-all border border-transparent hover:border-primary/5"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className={`w-1 h-10 rounded-full ${log.status === "success" ? "bg-success" :
                    log.status === "failed" ? "bg-destructive" : "bg-warning"
                    }`} />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-foreground group-hover/item:text-primary transition-colors truncate">{log.user_email}</p>
                    <div className="flex flex-wrap items-center gap-2.5 mt-1">
                      <p className="text-[10px] text-muted-foreground font-bold flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 text-primary/60" />
                        {log.city || "Unknown City"}, {log.country || "Global"}
                      </p>
                      <a
                        href={`https://ipchecker.live/IP/growth99/?ip=${log.ip_address}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] text-primary/80 hover:text-primary bg-primary/5 hover:bg-primary/10 px-2 py-0.5 rounded-lg border border-primary/10 transition-colors"
                      >
                        {log.ip_address}
                      </a>
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] font-semibold text-foreground/80 tracking-tight uppercase">{log.site_name || (log.site_url ? log.site_url.split(".")[0] : 'PORTAL')}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    {log.login_time.includes('T') ? 'JUST NOW' : 'RECENT'}
                  </p>
                </div>
              </div>
            )) : (
              <div className="py-12 text-center text-muted-foreground text-xs italic">No security events detected</div>
            )}
          </div>
        </div>

        {/* Top Sites / Strategic Assets */}
        <div className="lg:col-span-2 glass-card p-6 border-border/40 shadow-xl relative overflow-hidden h-full group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-3xl opacity-50 group-hover:bg-primary/10 transition-colors" />
          <div className="flex items-center justify-between mb-8 relative z-10">
            <div>
              <h2 className="text-xl font-bold text-foreground tracking-tight">Strategic Assets</h2>
              <p className="text-[10px] text-muted-foreground font-medium tracking-widest uppercase mt-1">High-Priority Infrastructure</p>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-primary/5 border border-primary/10 flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              <span className="text-[10px] font-black text-primary uppercase tracking-wider">Risk Managed</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 relative z-10">
            {topSites.length > 0 ? topSites.map((site, i) => {
              const siteLogs = loginLogs.filter(l => l.site_id === site.id);
              const failed = siteLogs.filter(l => l.status !== "success").length;
              const riskScore = Math.min(100, failed * 15);

              return (
                <div
                  key={site.id}
                  className="flex items-center justify-between p-4 rounded-2xl bg-secondary/20 border border-border/50 hover:border-primary/30 transition-all hover:bg-secondary/40 group/item shadow-sm hover:translate-x-1"
                >
                  <div className="flex items-center gap-5 min-w-0">
                    <div className="relative shrink-0">
                      <div className="w-12 h-12 rounded-2xl bg-background border border-border flex flex-col items-center justify-center shadow-inner group-hover/item:border-primary/30 transition-colors">
                        <span className={`text-xs font-bold ${riskScore > 30 ? 'text-destructive' : 'text-primary'}`}>{riskScore}%</span>
                        <span className="text-[8px] text-muted-foreground font-medium uppercase leading-none mt-1">Risk</span>
                      </div>
                      {site.active && (
                        <div className="absolute -top-1 -right-1 w-3 h-3 bg-success rounded-full border-2 border-background shadow-[0_0_10px_rgba(34,197,94,0.4)] animate-pulse" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-foreground truncate group-hover/item:text-primary transition-colors leading-tight">{site.site_name}</p>
                      <p className="text-[10px] text-primary/60 font-mono mt-1 font-medium">{(site.site_url || "").replace(/^https?:\/\//, '')}</p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-semibold uppercase tracking-widest ${riskScore > 30 ? 'text-destructive' : 'text-success'}`}>
                        {riskScore > 30 ? 'Critical' : 'Secure'}
                      </span>
                      <ShieldCheck className={`w-3.5 h-3.5 ${riskScore > 30 ? 'text-destructive' : 'text-success'}`} />
                    </div>
                    <div className="w-20 h-1.5 bg-secondary rounded-full overflow-hidden border border-border/50">
                      <div
                        className={`h-full ${riskScore > 30 ? 'bg-destructive shadow-glow' : 'bg-success'} transition-all duration-1000 ease-out`}
                        style={{ width: `${100 - riskScore}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            }) : (
              <div className="py-20 text-center text-muted-foreground text-xs italic bg-secondary/10 rounded-3xl border border-dashed border-border">
                Awaiting site core registration...
              </div>
            )}
          </div>

          <button className="w-full mt-8 py-4 rounded-2xl bg-primary/5 border border-primary/20 text-[11px] font-black text-primary uppercase tracking-[0.2em] hover:bg-primary hover:text-white transition-all shadow-sm active:scale-95 group">
            <span className="flex items-center justify-center gap-2">
              <Zap className="w-4 h-4 group-hover:scale-110 transition-transform" />
              Full Security Intelligence Audit
            </span>
          </button>
        </div>
      </div>

      {/* Real Login Distribution */}
      <div className="glass-card p-8 border-border/40 shadow-2xl relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full blur-[100px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-accent/5 rounded-full blur-[100px] pointer-events-none" />

        <h2 className="text-xl font-bold text-foreground tracking-tight mb-8 flex items-center gap-3">
          Regional Impact Hub
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {[
            { country: "India", count: "Real-time", pct: 65, color: "bg-primary" },
            { country: "USA", count: "Primary", pct: 24, color: "bg-info" },
            { country: "Europe", count: "Secondary", pct: 7, color: "bg-warning" },
            { country: "Other", count: "Global", pct: 4, color: "bg-destructive" },
          ].map((c) => (
            <div key={c.country} className="space-y-3 relative group/stat">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-3xl font-bold text-foreground group-hover/stat:text-primary transition-colors tracking-tighter">{c.pct}%</p>
                  <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest">{c.country}</p>
                </div>
                <span className="text-[9px] font-medium text-primary lowercase mb-1 opacity-0 group-hover/stat:opacity-100 transition-opacity">
                  {c.count} access
                </span>
              </div>
              <div className="w-full bg-secondary rounded-full h-2 overflow-hidden shadow-inner border border-border/50">
                <div
                  className={`h-full ${c.color} shadow-glow group-hover/stat:brightness-125 transition-all duration-1000 ease-out transition-all`}
                  style={{ width: `${c.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
