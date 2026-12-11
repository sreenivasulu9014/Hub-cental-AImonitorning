import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import {
  Shield,
  AlertTriangle,
  ShieldAlert,
  Activity,
  Server,
  UserCheck,
  Ban,
  Eye,
  Globe,
  MapPin,
  Clock,
  RefreshCcw,
  Zap,
  Lock,
  ChevronRight
} from "lucide-react";
import { toast } from "sonner";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

const SecurityPage = () => {
  const { loginLogs, user, role } = useAuth();
  const [stats, setStats] = useState<any>({
    high_risk_events: 0,
    suspicious_logins: 0,
    failed_attempts: 0,
    threat_events: 0
  });
  const [alerts, setAlerts] = useState<any[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [is2FAModalOpen, setIs2FAModalOpen] = useState(false);
  const [twoFaSetup, setTwoFaSetup] = useState<{ qrCode: string, secret: string } | null>(null);
  const [twoFaCode, setTwoFaCode] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);

  if (role !== 'admin' && role !== 'super_admin') {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center h-[60vh]">
        <ShieldAlert className="w-16 h-16 text-muted-foreground/30 mb-6" />
        <h2 className="text-2xl font-bold text-foreground italic">Security Handshake Denied</h2>
        <p className="text-muted-foreground mt-2 max-w-md">
          Only Infrastructure Admins and Super Admins are authorized to access global security telemetry.
          Please use the Settings page for your individual identity handshakes.
        </p>
      </div>
    );
  }

  const fetchSecurityData = async () => {
    setIsRefreshing(true);
    try {
      const token = localStorage.getItem('auth_token');
      const [statsRes, alertsRes] = await Promise.all([
        fetch(`${API_URL}/security/stats`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/security/alerts`, { headers: { 'Authorization': `Bearer ${token}` } })
      ]);

      if (statsRes.ok) setStats(await statsRes.json());
      if (alertsRes.ok) setAlerts(await alertsRes.json());
    } catch (err) {
      console.error("Failed to fetch security data:", err);
      toast.error("Telemetry connection delayed");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSetup2FA = async () => {
    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/auth/2fa/setup`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setTwoFaSetup(data);
        setIs2FAModalOpen(true);
      }
    } catch (err) {
      toast.error("Failed to initialize 2FA core");
    }
  };

  const handleVerify2FA = async () => {
    if (twoFaCode.length !== 6) {
      toast.error("Please enter a 6-digit code");
      return;
    }
    setIsVerifying(true);
    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/auth/2fa/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          token: twoFaCode,
          secret: twoFaSetup?.secret
        })
      });

      if (res.ok) {
        toast.success("Multifactor Authentication Secured");
        setIs2FAModalOpen(false);
        setTwoFaSetup(null);
        setTwoFaCode("");
      } else {
        const data = await res.json();
        toast.error(data.error || "Verification failed");
      }
    } catch (err) {
      toast.error("Handshake failed");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleDisable2FA = async () => {
    if (!window.confirm("WARNING: Disabling 2FA will lower your account security. Proceed?")) return;
    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/auth/2fa/disable`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (res.ok) {
        toast.success("Security Layer Removed. Please re-configure if needed.");
        // We might need to refresh the local user state if it's cached in AuthContext
        window.location.reload();
      } else {
        toast.error("Failed to disable 2FA");
      }
    } catch (err) {
      toast.error("Communication failure");
    }
  };

  useEffect(() => {
    fetchSecurityData();
    const interval = setInterval(fetchSecurityData, 30000); // 30s refresh
    return () => clearInterval(interval);
  }, []);

  const getSeverityColor = (sev: string) => {
    switch (sev.toLowerCase()) {
      case 'critical': return 'text-destructive bg-destructive/10 border-destructive/20 shadow-destructive/10';
      case 'high': return 'text-orange-500 bg-orange-500/10 border-orange-500/20 shadow-orange-500/10';
      case 'medium': return 'text-warning bg-warning/10 border-warning/20 shadow-warning/10';
      default: return 'text-success bg-success/10 border-success/20 shadow-success/10';
    }
  };

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="h-2 w-2 bg-primary rounded-full animate-pulse" />
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Intelligence Hub</span>
          </div>
          <h1 className="text-3xl font-black text-foreground tracking-tight">Security Monitoring</h1>
          <p className="text-muted-foreground text-sm mt-1 flex items-center gap-2">
            <Shield className="w-4 h-4 text-primary/60" />
            Real-time AI-powered threat detection and session integrity
          </p>
        </div>
        <button
          onClick={fetchSecurityData}
          disabled={isRefreshing}
          className="flex items-center gap-2 px-5 py-2.5 bg-secondary/80 border border-border hover:border-primary/20 rounded-xl text-xs font-bold transition-all hover:scale-105 active:scale-95 group backdrop-blur-sm shadow-sm"
        >
          <RefreshCcw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : 'group-hover:rotate-180 transition-transform duration-500'}`} />
          {isRefreshing ? "SYNCING..." : "LIVE TELEMETRY"}
        </button>
      </div>

      {/* Hero Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {[
          { label: "Critical Alerts", value: stats.threat_events, trend: "Active Threats", icon: ShieldAlert, color: "text-destructive", bg: "bg-destructive/10" },
          { label: "High Risk Events", value: stats.high_risk_events, trend: "Requires Audit", icon: Ban, color: "text-orange-500", bg: "bg-orange-500/10" },
          { label: "Suspicious Logins", value: stats.suspicious_logins, trend: "AI Flagged", icon: AlertTriangle, color: "text-warning", bg: "bg-warning/10" },
          { label: "Failed Attempts", value: stats.failed_attempts, trend: "Access Denied", icon: Lock, color: "text-success", bg: "bg-success/10" }
        ].map((stat, i) => (
          <div key={i} className="glass-card p-6 border-border relative overflow-hidden group hover:border-primary/30 transition-all duration-500">
            <div className={`absolute top-0 right-0 p-8 opacity-[0.03] group-hover:opacity-[0.08] transition-opacity`}>
              <stat.icon className="w-24 h-24 rotate-12" />
            </div>
            <div className="flex items-center justify-between mb-4 relative z-10">
              <div className={`p-2.5 rounded-xl ${stat.bg} ${stat.color}`}>
                <stat.icon className="w-5 h-5" />
              </div>
              <Activity className="w-4 h-4 text-muted-foreground/30 animate-pulse" />
            </div>
            <div className="relative z-10">
              <h3 className="text-3xl font-black text-foreground">{stat.value}</h3>
              <p className="text-[10px] font-black uppercase text-muted-foreground tracking-widest mt-1">{stat.label}</p>
              <div className="flex items-center gap-1.5 mt-3">
                <span className={`w-1 h-1 rounded-full ${stat.color}`}></span>
                <span className="text-[10px] font-bold text-muted-foreground/70 uppercase">{stat.trend}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        {/* Main Feed: Threat Events */}
        <div className="xl:col-span-2 space-y-6">
          <div className="flex items-center justify-between px-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary border border-primary/20">
                <Activity className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-black text-foreground tracking-tight">Active Threat Feed</h2>
            </div>
            <span className="text-[10px] font-bold text-muted-foreground bg-secondary/50 px-3 py-1 rounded-full border border-border">
              {alerts.length} RECENT EVENTS
            </span>
          </div>

          <div className="space-y-4">
            {alerts.length > 0 ? (
              alerts.map((alert, i) => (
                <div key={i} className="glass-card group hover:border-primary/20 transition-all duration-300 relative overflow-hidden">
                  <div className={`absolute left-0 top-0 bottom-0 w-1 ${alert.severity === 'critical' ? 'bg-destructive' :
                    alert.severity === 'high' ? 'bg-orange-500' :
                      alert.severity === 'medium' ? 'bg-warning' : 'bg-success'
                    }`} />

                  <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                    <div className="flex gap-4">
                      <div className={`mt-1 p-2 rounded-xl border shrink-0 h-fit ${getSeverityColor(alert.severity)}`}>
                        <ShieldAlert className="w-4 h-4" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-foreground">{alert.user_email}</span>
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md border ${getSeverityColor(alert.severity)}`}>
                            {alert.severity}
                          </span>
                          <span className="text-xs font-bold text-primary/80 bg-primary/5 px-2 py-0.5 rounded border border-primary/10">
                            {alert.risk_score}% Risk
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground leading-relaxed italic pr-4">\"{alert.details}\"</p>
                        <div className="flex items-center gap-4 pt-2">
                          <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
                            <MapPin className="w-3 h-3 opacity-60" />
                            {alert.location}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
                            <Server className="w-3 h-3 opacity-60" />
                            {alert.device}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground">
                        <Clock className="w-3 h-3 opacity-60" />
                        {new Date(alert.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      <button className="p-2 rounded-xl bg-secondary/50 text-muted-foreground hover:bg-primary/10 hover:text-primary border border-border transition-all">
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="glass-card py-20 text-center space-y-4">
                <div className="w-16 h-16 bg-primary/5 rounded-full flex items-center justify-center mx-auto border border-primary/10">
                  <ShieldCheck className="w-8 h-8 text-primary/40" />
                </div>
                <div className="space-y-1">
                  <p className="text-lg font-bold text-foreground">Infrastructure Secured</p>
                  <p className="text-sm text-muted-foreground">No critical threats currently detected</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sidebar: Security Insights */}
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2">
            <div className="w-10 h-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary border border-primary/20">
              <Zap className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-black text-foreground tracking-tight">AI Insights</h2>
          </div>

          <div className="space-y-4">
            <div className="glass-card p-6 border-l-4 border-l-primary">
              <h3 className="text-sm font-black uppercase text-foreground mb-3 flex items-center justify-between">
                Global Threat Level
                <span className="text-success font-black tracking-tighter">Normal</span>
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Traffic patterns are within normal operational parameters. Our AI model predicts low risk of automated attacks for the next 24 hours.
              </p>
              <div className="mt-4 pt-4 border-t border-border/50 flex items-center justify-between">
                <span className="text-[10px] font-bold text-muted-foreground">Protective Mode:</span>
                <span className="text-[10px] font-black text-primary uppercase">Active</span>
              </div>
            </div>

            <div className="glass-card p-6 space-y-4 bg-gradient-to-br from-background to-secondary/30">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase text-foreground">Top Risk Sources</h3>
                <Eye className="w-4 h-4 text-primary/40" />
              </div>
              <div className="space-y-3">
                {[
                  { country: "US-West", attempts: "12", color: "bg-primary" },
                  { country: "India-KA", attempts: "5", color: "bg-orange-500" },
                  { country: "UK-London", attempts: "2", color: "bg-warning" }
                ].map((risk, i) => (
                  <div key={i} className="space-y-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase">
                      <span className="text-muted-foreground">{risk.country}</span>
                      <span className="text-foreground">{risk.attempts} attps</span>
                    </div>
                    <div className="h-1 bg-secondary rounded-full overflow-hidden">
                      <div className={`h-full ${risk.color}`} style={{ width: `${(12 - i * 3) * 8}%` }}></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-card p-6 border-indigo-500/30 group hover:border-indigo-500/50 transition-all bg-indigo-500/[0.02]">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-500 border border-indigo-500/20 shadow-[0_0_15px_rgba(99,102,241,0.1)]">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase text-indigo-100 italic tracking-tighter">Identity Shield</h3>
                    <p className="text-[10px] text-indigo-400 font-bold uppercase tracking-widest">Google Auth (MFA)</p>
                  </div>
                </div>
                {user?.two_factor_enabled ? (
                  <span className="text-[9px] font-black bg-emerald-500 text-white px-2 py-0.5 rounded-full border border-emerald-400/50 shadow-emerald-500/50 shadow-lg animate-pulse">
                    ACTIVE
                  </span>
                ) : (
                  <span className="text-[9px] font-black bg-indigo-500 text-white px-2 py-0.5 rounded-full border border-indigo-400/50 shadow-indigo-500/50 shadow-lg animate-pulse">
                    CONFIG REQUIRED
                  </span>
                )}
              </div>

              <div className="space-y-4 mb-6">
                <p className="text-xs text-muted-foreground leading-relaxed italic">
                  Secure your workspace with TOTP-based authentication. This provides an additional layer of cryptographic security for your identity.
                </p>
                <div className="flex items-center justify-between p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                  <div className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                    <span className="text-[10px] font-bold text-indigo-300 uppercase">Protection Level</span>
                  </div>
                  <span className="text-[10px] font-black text-white bg-indigo-600 px-2 py-0.5 rounded">ULTRA-TIER</span>
                </div>
              </div>

              {!user?.two_factor_enabled && (
                <button
                  onClick={handleSetup2FA}
                  className="w-full py-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 text-xs font-black uppercase tracking-widest transition-all hover:scale-[1.02] active:scale-95 shadow-lg shadow-indigo-500/5 group"
                >
                  <span className="group-hover:tracking-[0.2em] transition-all">Configure 2FA Unit</span>
                </button>
              )}
              {user?.two_factor_enabled && (
                <div className="space-y-4">
                  <div className="text-center py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-emerald-400 text-[10px] font-black uppercase tracking-widest">
                    Authentication Unit Locked
                  </div>
                  <button
                    onClick={handleDisable2FA}
                    className="w-full py-2 px-4 rounded-lg text-[9px] font-bold text-muted-foreground hover:text-destructive hover:bg-destructive/5 transition-all uppercase tracking-widest border border-transparent hover:border-destructive/20"
                  >
                    Reset or Disable Security Layer
                  </button>
                </div>
              )}
            </div>

            <div className="glass-card p-6 border-border group hover:border-primary/20 transition-all cursor-pointer bg-gradient-to-br from-background to-indigo-500/[0.05]">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400">
                  <UserCheck className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-black uppercase text-foreground">Identity Audit</h3>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                <span className="text-indigo-400 font-black">98.4%</span> of login attempts successfully verified via 2FA. No session hijacking patterns detected.
              </p>
              <div className="mt-4 h-1.5 bg-indigo-500/10 rounded-full overflow-hidden">
                <div className="h-full bg-indigo-500 w-[98%]" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2FA Configuration Modal */}
      {is2FAModalOpen && twoFaSetup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md animate-in fade-in duration-300">
          <div className="glass-card w-full max-w-md p-8 border-primary/30 shadow-2xl shadow-primary/20 animate-in zoom-in-95 duration-300">
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary border border-primary/20 rotate-[-5deg]">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-black text-foreground tracking-tight">Setup MFA</h2>
                  <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest">Google Authenticator Sync</p>
                </div>
              </div>
              <button
                onClick={() => setIs2FAModalOpen(false)}
                className="p-2 rounded-xl hover:bg-secondary text-muted-foreground transition-colors"
              >
                <ChevronRight className="w-5 h-5 rotate-90" />
              </button>
            </div>

            <div className="space-y-8 text-center">
              <div className="bg-white p-4 rounded-3xl inline-block shadow-inner border border-border/50 mx-auto">
                <img
                  src={twoFaSetup.qrCode}
                  alt="2FA QR Code"
                  className="w-48 h-48 mx-auto"
                />
              </div>

              <div className="space-y-2 px-4">
                <p className="text-sm font-bold text-foreground">Scan QR Code</p>
                <p className="text-xs text-muted-foreground leading-relaxed italic">
                  Open Google Authenticator, tap the \"+\" icon, and scan the image above.
                </p>
              </div>

              <div className="bg-secondary/50 p-4 rounded-2xl border border-dashed border-border mb-4">
                <p className="text-[10px] font-black uppercase text-muted-foreground mb-1 tracking-widest">Manual Key</p>
                <p className="text-sm font-mono font-bold text-primary select-all">{twoFaSetup.secret}</p>
              </div>

              <div className="space-y-4">
                <div className="relative">
                  <input
                    type="text"
                    maxLength={6}
                    value={twoFaCode}
                    onChange={(e) => setTwoFaCode(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="Enter 6-digit code"
                    className="w-full bg-secondary border border-border rounded-2xl py-4 px-6 text-center text-xl font-black tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all placeholder:tracking-normal placeholder:font-bold placeholder:text-sm"
                  />
                </div>

                <div className="flex gap-4">
                  <button
                    onClick={() => setIs2FAModalOpen(false)}
                    className="flex-1 px-6 py-4 rounded-2xl bg-secondary text-foreground text-xs font-black uppercase tracking-widest hover:bg-secondary/80 transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleVerify2FA}
                    disabled={isVerifying || twoFaCode.length !== 6}
                    className="flex-1 px-6 py-4 rounded-2xl bg-primary text-white text-xs font-black uppercase tracking-widest shadow-xl shadow-primary/30 hover:scale-105 active:scale-95 transition-all disabled:opacity-50 disabled:scale-100"
                  >
                    {isVerifying ? "SYNCING..." : "VERIFY & SYNC"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Internal component for ShieldCheck icon which wasn't in imports
const ShieldCheck = ({ className }: { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

export default SecurityPage;
