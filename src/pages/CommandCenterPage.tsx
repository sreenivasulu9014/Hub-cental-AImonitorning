import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, ArrowRight, Clock3, Globe2, RefreshCw, ShieldCheck, Wifi } from "lucide-react";
import { Link } from "react-router-dom";
import { apiFetch } from "@/lib/api";

type Monitor = { id: number; name: string; url: string; current_status: string; last_error?: string | null; last_checked_at?: string | null; last_response_time?: number | null; recent_checks?: { status: string; checked_at: string; response_time_ms: number | null }[] };
type Incident = { id: number; monitor_name: string; monitor_url: string; status: string; error_message?: string; started_at: string };

export default function CommandCenterPage() {
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const [monitorResponse, incidentResponse] = await Promise.all([apiFetch("/uptime/monitors"), apiFetch("/uptime/incidents")]);
      if (!monitorResponse.ok || !incidentResponse.ok) throw new Error("Operations API is unavailable");
      const [monitorData, incidentData] = await Promise.all([monitorResponse.json(), incidentResponse.json()]);
      setMonitors(monitorData.monitors || []);
      setIncidents(incidentData || []);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not refresh operations data"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); const timer = window.setInterval(refresh, 15000); return () => window.clearInterval(timer); }, [refresh]);

  const counts = useMemo(() => ({
    total: monitors.length,
    up: monitors.filter((m) => m.current_status === "UP").length,
    down: monitors.filter((m) => m.current_status === "DOWN").length,
    unknown: monitors.filter((m) => !["UP", "DOWN", "PAUSED"].includes(m.current_status)).length,
  }), [monitors]);
  const failedMonitors = monitors.filter((m) => m.current_status === "DOWN");
  const openIncidents = incidents.filter((incident) => incident.status === "OPEN");
  const feed = [
    ...openIncidents.map((incident) => ({ key: `incident-${incident.id}`, title: incident.monitor_name, detail: incident.error_message || "Incident is open", time: incident.started_at, critical: true })),
    ...monitors.filter((m) => m.last_checked_at).map((m) => ({ key: `check-${m.id}`, title: `${m.name} check`, detail: m.current_status === "UP" ? `HTTP check completed${m.last_response_time ? ` in ${m.last_response_time} ms` : ""}` : m.last_error || m.current_status, time: m.last_checked_at || "", critical: m.current_status === "DOWN" })),
  ].sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()).slice(0, 8);

  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-primary">REAL-TIME OPERATIONS</p><h1 className="mt-2 text-2xl font-bold tracking-tight">Command center</h1><p className="mt-1 text-sm text-muted-foreground">A live view of configured website probes and recorded incidents.</p></div><button onClick={refresh} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-secondary"><RefreshCw className="h-3.5 w-3.5" />Refresh</button></div>
    {error && <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive">{error}</div>}
    <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.04] px-4 py-3 text-xs leading-5 text-amber-200"><ShieldCheck className="mr-2 inline h-4 w-4" />Only results returned by live website checks are shown here. Geographic coverage, server telemetry, and network traces are unavailable until their integrations are connected.</div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Configured monitors", loading ? "—" : counts.total, Activity, "text-primary"], ["Operational", loading ? "—" : counts.up, Wifi, "text-emerald-400"], ["Offline", loading ? "—" : counts.down, AlertTriangle, "text-destructive"], ["Open incidents", loading ? "—" : openIncidents.length, Clock3, "text-amber-400"]].map(([label, value, Icon, tone]) => <div key={label as string} className="rounded-xl border border-border bg-card p-4"><div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">{label as string}</span><Icon className={`h-4 w-4 ${tone}`} /></div><p className="mt-4 text-2xl font-bold">{value as string | number}</p><p className="mt-1 text-[10px] text-muted-foreground">Source: live workspace records</p></div>)}</div>
    <div className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
      <section className="rounded-xl border border-border bg-card"><div className="flex items-center justify-between border-b border-border px-4 py-3"><div><h2 className="text-sm font-semibold">Live incident stream</h2><p className="text-[10px] text-muted-foreground">Most recent checks and open incidents</p></div><Link to="/app/incidents" className="text-xs font-semibold text-primary">All incidents <ArrowRight className="ml-1 inline h-3.5 w-3.5" /></Link></div>{feed.length ? <div className="divide-y divide-border">{feed.map((event) => <div key={event.key} className="flex items-center gap-3 px-4 py-3"><span className={`flex h-8 w-8 items-center justify-center rounded-lg ${event.critical ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-400"}`}>{event.critical ? <AlertTriangle className="h-4 w-4" /> : <Activity className="h-4 w-4" />}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{event.title}</p><p className="mt-0.5 truncate text-[10px] text-muted-foreground">{event.detail}</p></div><time className="shrink-0 text-[10px] text-muted-foreground">{event.time ? new Date(event.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</time></div>)}</div> : <div className="p-8 text-center text-xs text-muted-foreground">{loading ? "Loading live activity…" : "No completed checks or incidents have been recorded yet."}</div>}</section>
      <section className="rounded-xl border border-border bg-card"><div className="flex items-center justify-between border-b border-border px-4 py-3"><div><h2 className="text-sm font-semibold">Asset health</h2><p className="text-[10px] text-muted-foreground">Configured website probes only</p></div><Globe2 className="h-4 w-4 text-primary" /></div><div className="space-y-3 p-4">{monitors.slice(0, 6).map((monitor) => <div key={monitor.id} className="flex items-center gap-3"><span className={`h-2 w-2 rounded-full ${monitor.current_status === "UP" ? "bg-emerald-400" : monitor.current_status === "DOWN" ? "bg-destructive" : "bg-amber-400"}`} /><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{monitor.name}</p><p className="truncate text-[10px] text-muted-foreground">{monitor.url}</p></div><span className={`text-[9px] font-bold uppercase ${monitor.current_status === "UP" ? "text-emerald-400" : monitor.current_status === "DOWN" ? "text-destructive" : "text-amber-400"}`}>{monitor.current_status}</span></div>)}{!loading && monitors.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">No website monitors in this workspace yet.</p>}</div><div className="border-t border-border p-4"><Link to="/app/websites" className="text-xs font-semibold text-primary">Manage website checks <ArrowRight className="ml-1 inline h-3.5 w-3.5" /></Link></div></section>
    </div>
    <div className="grid gap-4 lg:grid-cols-2"><div className="rounded-xl border border-dashed border-border p-5"><h2 className="text-sm font-semibold">Geographic coverage</h2><p className="mt-2 text-xs leading-5 text-muted-foreground">The current single-process worker does not run multi-region probes. No map or regional status is shown as live.</p><span className="mt-3 inline-flex rounded-full bg-secondary px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">Probe regions · setup required</span></div><div className="rounded-xl border border-dashed border-border p-5"><h2 className="text-sm font-semibold">Server and network telemetry</h2><p className="mt-2 text-xs leading-5 text-muted-foreground">CPU, memory, packet loss, and service events will appear after a secure agent or metrics provider is connected.</p><span className="mt-3 inline-flex rounded-full bg-secondary px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">Not connected</span></div></div>
    {failedMonitors.length > 0 && <p className="sr-only">{counts.unknown} monitors have no current check result.</p>}
  </div>;
}
