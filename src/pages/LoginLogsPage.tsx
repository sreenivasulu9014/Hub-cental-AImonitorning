import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { Search, Filter, MapPin, Monitor, Clock } from "lucide-react";

const LoginLogsPage = () => {
  const { loginLogs } = useAuth();
  const [logs, setLogs] = useState<any[]>(loginLogs);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [month, setMonth] = useState<string>("");
  const [year, setYear] = useState<string>("");
  const [date, setDate] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

  const fetchFilteredLogs = async () => {
    setIsLoading(true);
    try {
      const token = localStorage.getItem('auth_token');
      const params = new URLSearchParams();
      if (month) params.append("month", month);
      if (year) params.append("year", year);
      if (date) params.append("date", date);

      const res = await fetch(`${API_URL}/logs/login?${params.toString()}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setLogs(data);
      }
    } catch (err) {
      console.error("Filter Fetch Failed:", err);
    } finally {
      setIsLoading(false);
    }
  };

  // Trigger fetch when time filters change
  useEffect(() => {
    if (month || year || date) {
      fetchFilteredLogs();
    } else {
      setLogs(loginLogs);
    }
  }, [month, year, date, loginLogs]);

  const filtered = (logs || []).filter((log) => {
    const matchesSearch =
      (log.user_email || "").toLowerCase().includes(search.toLowerCase()) ||
      (log.site_url || "").toLowerCase().includes(search.toLowerCase()) ||
      (log.city || "").toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || log.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Login Logs</h1>
        <p className="text-muted-foreground text-sm mt-1">Complete audit trail of all access events</p>
      </div>

      <div className="flex flex-col gap-4">
        {/* Top bar: Search and Status */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by email, site, or city..."
              className="w-full bg-secondary border border-border rounded-xl py-2.5 pl-11 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
            />
          </div>
          <div className="flex gap-2 p-1.5 bg-secondary/50 rounded-xl border border-border/50">
            {["all", "success", "failed", "suspicious"].map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-5 py-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${statusFilter === s
                  ? "bg-primary text-white shadow-glow"
                  : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Bottom bar: Time Filters */}
        <div className="flex flex-wrap items-center gap-4 p-4 glass-card bg-secondary/20 border-border/40 shadow-inner rounded-2xl">
          <div className="flex items-center gap-3">
            <Filter className="w-3.5 h-3.5 text-primary" />
            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mr-2">Advanced Intelligence Filters</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex flex-col">
              <span className="text-[9px] font-black text-muted-foreground uppercase ml-1 mb-1">Month</span>
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="bg-background border border-border/50 rounded-lg px-3 py-1.5 text-[11px] font-bold text-foreground focus:ring-1 focus:ring-primary/30 outline-none"
              >
                <option value="">Month</option>
                {["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((m, i) => (
                  <option key={m} value={i + 1}>{m}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col">
              <span className="text-[9px] font-black text-muted-foreground uppercase ml-1 mb-1">Year</span>
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="bg-background border border-border/50 rounded-lg px-3 py-1.5 text-[11px] font-bold text-foreground focus:ring-1 focus:ring-primary/30 outline-none"
              >
                <option value="">Year</option>
                {[2024, 2025, 2026].map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col">
              <span className="text-[9px] font-black text-muted-foreground uppercase ml-1 mb-1">Exact Date</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-background border border-border/50 rounded-lg px-3 py-1 text-[11px] font-bold text-foreground focus:ring-1 focus:ring-primary/30 outline-none"
              />
            </div>

            <button
              onClick={() => { setMonth(""); setYear(""); setDate(""); }}
              className="mt-4 px-3 py-1.5 text-[10px] font-black text-destructive uppercase hover:bg-destructive/10 rounded-lg transition-colors"
            >
              Reset
            </button>
          </div>

          {isLoading && (
            <div className="ml-auto flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
              <span className="text-[9px] font-black text-primary uppercase">Decrypting Audit Logs...</span>
            </div>
          )}
        </div>
      </div>

      <div className="glass-card overflow-hidden border-border/40 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border/50 bg-secondary/30">
                <th className="text-left py-5 px-8 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Operator</th>
                <th className="text-left py-5 px-8 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Asset Profile</th>
                <th className="text-left py-5 px-8 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Origin</th>
                <th className="text-left py-5 px-8 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Network ID</th>
                <th className="text-left py-5 px-8 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Timestamp</th>
                <th className="text-left py-5 px-8 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Identity State</th>
                <th className="text-right py-5 px-8 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Vulnerability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-primary/[0.02] transition-colors group">
                  <td className="py-5 px-8">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">{(log.user_email || "System").split("@")[0]}</span>
                      <span className="text-[10px] font-bold text-primary/60 uppercase tracking-tight">{log.team || "HQ UNIT"}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <span className="text-xs font-mono text-muted-foreground bg-secondary/50 px-2 py-1 rounded-md border border-border/50">
                      {(log.site_url || "PORTAL").replace(/^https?:\/\//, '')}
                    </span>
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-primary/60" />
                      <span className="text-[11px] font-bold text-foreground">{log.city || "Unknown"}, {log.country || "Global"}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-2">
                      <Monitor className="w-3.5 h-3.5 text-primary/60" />
                      <a
                        href={`https://ipchecker.live/IP/growth99/?ip=${log.ip_address}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-mono text-primary/80 hover:text-primary transition-colors"
                      >
                        {log.ip_address}
                      </a>
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex flex-col">
                      <span className="text-[11px] font-bold text-foreground">{formatTime(log.login_time).split(',')[0]}</span>
                      <span className="text-[10px] text-muted-foreground">{formatTime(log.login_time).split(',')[1]}</span>
                    </div>
                  </td>
                  <td className="py-5 px-8">
                    <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider ${log.status === "success" ? "bg-success/5 text-success border-success/20" :
                      log.status === "failed" ? "bg-destructive/5 text-destructive border-destructive/20" :
                        "bg-warning/5 text-warning border-warning/20"
                      }`}>
                      <div className={`w-1 h-1 rounded-full ${log.status === 'success' ? 'bg-success animate-pulse' : 'bg-current'}`} />
                      {log.status}
                    </div>
                  </td>
                  <td className="py-4 px-6 text-right">
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="w-20 bg-secondary rounded-full h-1.5 overflow-hidden border border-border/50">
                        <div
                          className={`h-full transition-all duration-1000 ${log.risk_score > 70 ? "bg-destructive shadow-glow" :
                            log.risk_score > 30 ? "bg-warning shadow-glow" : "bg-success/60"
                            }`}
                          style={{ width: `${log.risk_score}%` }}
                        />
                      </div>
                      <span className={`text-[10px] font-black ${log.risk_score > 70 ? "text-destructive" :
                        log.risk_score > 30 ? "text-warning" : "text-success/80"
                        }`}>{log.risk_score}/100</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <div className="p-20 text-center animate-fade-in">
            <div className="w-16 h-16 bg-secondary/50 rounded-full flex items-center justify-center mx-auto mb-4 border border-border/50 shadow-inner">
              <Search className="w-8 h-8 text-muted-foreground/30" />
            </div>
            <p className="text-sm font-bold text-muted-foreground tracking-tight">No intelligence logs matched your filter parameters</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default LoginLogsPage;
