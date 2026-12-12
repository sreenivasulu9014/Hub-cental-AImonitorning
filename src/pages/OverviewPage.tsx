import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Clock3, Globe2, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiFetch, monitoringError } from "@/lib/api";
type Check = { status: string; response_time_ms: number | null; checked_at: string };
type Monitor = { id: number; name: string; url: string; current_status: string; uptime_24h: number; last_response_time: number | null; last_checked_at: string | null; recent_checks: Check[] };

function StatCard({ label, value, foot, icon: Icon, tone = "primary" }: { label: string; value: string | number; foot: string; icon: typeof Activity; tone?: string }) {
  const toneClass: Record<string, string> = {
    primary: "bg-primary/10 text-primary",
    "emerald-500": "bg-emerald-500/10 text-emerald-500",
    destructive: "bg-destructive/10 text-destructive",
    "sky-500": "bg-sky-500/10 text-sky-500",
    "violet-500": "bg-violet-500/10 text-violet-500",
  };
  return <div className="rounded-xl border border-border bg-card p-4 md:p-5">
    <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">{label}</span><span className={`w-8 h-8 rounded-lg flex items-center justify-center ${toneClass[tone] || toneClass.primary}`}><Icon className="w-4 h-4" /></span></div>
    <div className="mt-4 text-2xl font-semibold tracking-tight">{value}</div><div className="mt-1 text-[11px] text-muted-foreground">{foot}</div>
  </div>;
}

const OverviewPage = () => {
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const load = useCallback(async () => {
    try {
      const response = await apiFetch("/uptime/monitors");
      if (!response.ok) {
        setErrorStatus(response.status);
        return;
      }
      const data = await response.json();
      setMonitors(data.monitors || []);
      setErrorStatus(null);
    } catch {
      setErrorStatus(0);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    load();
    const id = window.setInterval(load, 15000);
    return () => window.clearInterval(id);
  }, [load]);

  const stats = useMemo(() => {
    const live = monitors.filter((m) => m.current_status !== "PAUSED");
    const up = monitors.filter((m) => m.current_status === "UP").length;
    const down = monitors.filter((m) => m.current_status === "DOWN").length;
    const latencies = monitors.filter((m) => m.current_status === "UP" && m.last_response_time != null).map((m) => Number(m.last_response_time));
    return {
      total: monitors.length,
      up,
      down,
      uptime: live.length ? `${(live.reduce((acc, m) => acc + Number(m.uptime_24h || 0), 0) / live.length).toFixed(2)}%` : "—",
      latency: latencies.length ? `${Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)} ms` : "—",
    };
  }, [monitors]);

  const chartData = useMemo(() => {
    const checks = monitors.flatMap((monitor) => monitor.recent_checks.map((check) => ({ ...check, monitor: monitor.name })));
    const byMinute = new Map<string, { time: string; response: number[]; down: number }>();
    for (const check of checks) {
      const date = new Date(check.checked_at);
      const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}-${date.getMinutes()}`;
      if (!byMinute.has(key)) byMinute.set(key, { time: date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), response: [], down: 0 });
      const point = byMinute.get(key)!;
      if (check.response_time_ms != null && check.status === "UP") point.response.push(Number(check.response_time_ms));
      if (check.status === "DOWN") point.down += 1;
    }
    return [...byMinute.values()].slice(-30).map((point) => ({ time: point.time, response: point.response.length ? Math.round(point.response.reduce((a, b) => a + b, 0) / point.response.length) : null, down: point.down }));
  }, [monitors]);

  const openIncidents = monitors.filter((m) => m.current_status === "DOWN");

  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><div className="flex items-center gap-2 text-[11px] text-muted-foreground"><span>Workspace</span><span>/</span><span className="text-foreground">Overview</span></div><h1 className="mt-2 text-2xl md:text-3xl font-semibold tracking-tight">Infrastructure overview</h1><p className="mt-1 text-sm text-muted-foreground">Live health from configured website monitors and TLS probes.</p></div>
      <div className="flex items-center gap-2"><span className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground"><span className={`w-2 h-2 rounded-full ${errorStatus !== null ? "bg-destructive" : loading ? "bg-amber-400" : "bg-emerald-500"}`} />{errorStatus !== null ? "Data unavailable" : loading ? "Loading" : "Live data"}</span><button onClick={() => { setLoading(true); load(); }} className="rounded-lg border border-border bg-card p-2.5 hover:bg-secondary" title="Refresh"><RefreshCw className="w-4 h-4" /></button></div>
    </div>

    {errorStatus !== null && <div role="status" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{monitoringError(errorStatus)} {errorStatus === 401 && <Link to="/login" className="underline">Sign in</Link>}</div>}

    <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
      <StatCard label="Monitored websites" value={loading ? "—" : stats.total} foot="Live monitors stored in MySQL" icon={Globe2} />
      <StatCard label="Online" value={loading ? "—" : stats.up} foot="Latest probe is successful" icon={ArrowUpRight} tone="emerald-500" />
      <StatCard label="Offline" value={loading ? "—" : stats.down} foot="Latest probe failed" icon={ArrowDownRight} tone="destructive" />
      <StatCard label="Average uptime · 24h" value={loading ? "—" : stats.uptime} foot="Based on recorded checks" icon={Activity} tone="sky-500" />
      <StatCard label="Average response" value={loading ? "—" : stats.latency} foot="Online monitors only" icon={Clock3} tone="violet-500" />
    </div>

    <div className="grid grid-cols-1 xl:grid-cols-[1.6fr_1fr] gap-4">
      <section className="rounded-xl border border-border bg-card p-4 md:p-5 min-h-[300px]">
        <div className="flex items-start justify-between"><div><h2 className="text-sm font-semibold">Response-time history</h2><p className="text-xs text-muted-foreground mt-1">Average of successful probes · latest recorded checks</p></div><span className="rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-500">LIVE HISTORY</span></div>
        {chartData.length ? <div className="h-[235px] mt-4"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}><defs><linearGradient id="latencyFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.28} /><stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} /><XAxis dataKey="time" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} /><YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 12 }} /><Area type="monotone" dataKey="response" name="Response ms" stroke="hsl(var(--primary))" fill="url(#latencyFill)" connectNulls /></AreaChart></ResponsiveContainer></div> : <div className="h-[230px] flex items-center justify-center text-sm text-muted-foreground">{loading ? "Loading live probe history…" : "No successful check history has been recorded yet."}</div>}
      </section>

      <section className="rounded-xl border border-border bg-card p-4 md:p-5">
        <div className="flex items-start justify-between"><div><h2 className="text-sm font-semibold">Current incidents</h2><p className="text-xs text-muted-foreground mt-1">Assets with a failing latest check</p></div><Link to="/app/incidents" className="text-xs text-primary hover:underline">View all</Link></div>
        <div className="mt-4 space-y-2">
          {openIncidents.slice(0, 5).map((m) => <Link key={m.id} to="/app/incidents" className="flex items-start gap-3 rounded-lg border border-destructive/15 bg-destructive/[0.035] p-3 hover:bg-destructive/[0.07]"><ShieldAlert className="w-4 h-4 text-destructive mt-0.5 shrink-0" /><span className="min-w-0 flex-1"><span className="block text-xs font-medium truncate">{m.name}</span><span className="block text-[10px] text-muted-foreground truncate mt-1">{m.url}</span></span><span className="text-[10px] text-destructive font-medium">DOWN</span></Link>)}
          {!loading && !openIncidents.length && <div className="rounded-lg border border-emerald-500/15 bg-emerald-500/[0.04] p-4 text-xs text-muted-foreground flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-500" />No current website failures.</div>}
          {loading && <div className="text-xs text-muted-foreground py-5 text-center">Loading incident state…</div>}
        </div>
        <div className="mt-5 border-t border-border pt-4"><div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Monitoring tools</span><Link to="/app/tools" className="text-primary hover:underline">View all tools</Link></div><p className="text-[11px] text-muted-foreground mt-2">Find reports, status pages, and infrastructure monitoring in one place.</p></div>
      </section>
    </div>

    <section className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="flex items-center justify-between px-4 md:px-5 py-4 border-b border-border"><div><h2 className="text-sm font-semibold">Monitored assets</h2><p className="text-xs text-muted-foreground mt-1">Latest real HTTP and HTTPS probe results</p></div><Link to="/app/monitors" className="text-xs text-primary hover:underline">Open all monitors</Link></div>
      {loading ? <div className="p-6 text-sm text-muted-foreground">Loading monitored assets…</div> : monitors.length ? <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border"><th className="px-5 py-3 font-medium">Asset</th><th className="px-5 py-3 font-medium">Status</th><th className="px-5 py-3 font-medium">Uptime · 24h</th><th className="px-5 py-3 font-medium">Response</th><th className="px-5 py-3 font-medium">Last checked</th></tr></thead><tbody>{monitors.slice(0, 8).map((m) => <tr key={m.id} className="border-b border-border/60 last:border-0 hover:bg-secondary/20"><td className="px-5 py-3"><span className="block text-xs font-medium">{m.name}</span><span className="block max-w-[260px] truncate text-[10px] text-muted-foreground mt-1">{m.url}</span></td><td className="px-5 py-3"><span className={`inline-flex items-center gap-1.5 text-[10px] font-semibold ${m.current_status === "UP" ? "text-emerald-500" : m.current_status === "PAUSED" ? "text-muted-foreground" : "text-destructive"}`}><span className="w-1.5 h-1.5 rounded-full bg-current" />{m.current_status}</span></td><td className="px-5 py-3 text-xs">{Number(m.uptime_24h || 0).toFixed(2)}%</td><td className="px-5 py-3 text-xs">{m.last_response_time == null ? "—" : `${m.last_response_time} ms`}</td><td className="px-5 py-3 text-[11px] text-muted-foreground">{m.last_checked_at ? new Date(m.last_checked_at).toLocaleString() : "Never"}</td></tr>)}</tbody></table></div> : <div className="p-8 text-center text-sm text-muted-foreground"><Globe2 className="w-6 h-6 mx-auto mb-2 opacity-50" />No website monitors configured. <Link className="text-primary hover:underline" to="/app/monitors">Add your first monitor</Link></div>}
    </section>
    <p className="text-[10px] text-muted-foreground flex items-center gap-1.5"><AlertTriangle className="w-3 h-3" />Metrics reflect actual checks saved in this workspace. Unconnected integrations are not represented as healthy or unhealthy.</p>
  </div>;
};

export default OverviewPage;
