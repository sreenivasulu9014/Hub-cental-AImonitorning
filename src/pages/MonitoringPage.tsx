import { useState, useEffect, useMemo, useCallback } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Globe,
  Search,
  Plus,
  ExternalLink,
  ChevronDown,
  Ellipsis,
  PauseCircle,
  PlayCircle,
  Clock,
  Trash2,
  Edit3,
  Zap,
  BarChart3,
  X,
  AlertTriangle,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { toast } from "sonner";
import { apiFetch, API_BASE_URL } from "@/lib/api";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { defaultMonitorOptions, getMonitorOptions, MonitorForm } from "./MonitorForm";
import type { MonitorFormValues } from "./MonitorForm";

interface RecentCheck {
  monitor_id: number;
  status: "UP" | "DOWN";
  status_code: number | null;
  response_time_ms: number | null;
  error_message: string | null;
  checked_at: string;
}

interface UptimeMonitor {
  id: number;
  name: string;
  url: string;
  method: string;
  check_interval: number;
  timeout_ms: number;
  expected_status: number;
  is_paused: number;
  current_status: "UP" | "DOWN" | "PAUSED" | "UNKNOWN";
  last_status_code: number | null;
  last_response_time: number | null;
  last_error: string | null;
  ssl_valid: number | null;
  ssl_expires_at: string | null;
  ssl_days_remaining: number | null;
  ssl_issuer: string | null;
  measured_uptime_24h?: number | null;
  last_checked_at: string | null;
  recent_checks: RecentCheck[];
  monitor_options?: string | null;
}

interface SummaryStats {
  measured_uptime_24h?: number | null;
  checks_24h?: number;
  incidents_24h?: number;
}

type MonitorStatus = UptimeMonitor["current_status"];
const statusDisplay: Record<MonitorStatus, { label: string; dot: string; text: string }> = {
  UP: { label: "Up", dot: "bg-success", text: "text-success" },
  DOWN: { label: "Down", dot: "bg-destructive", text: "text-destructive" },
  PAUSED: { label: "Paused", dot: "bg-amber-400", text: "text-amber-400" },
  UNKNOWN: { label: "Pending", dot: "bg-muted-foreground", text: "text-muted-foreground" },
};
const statusOrder: MonitorStatus[] = ["UP", "DOWN", "UNKNOWN", "PAUSED"];
const monitorStatus = (monitor: UptimeMonitor): MonitorStatus => monitor.is_paused ? "PAUSED" : monitor.current_status;
const protocol = (monitor: UptimeMonitor) => /^https:/i.test(monitor.url) ? "HTTPS" : "HTTP";

function formatInterval(seconds: number) {
  return seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} sec`;
}

function formatUptime(value: number | null | undefined) {
  return value == null ? "—" : `${Number(value).toFixed(2)}%`;
}

function formatRelativeTime(dateStr: string | null) {
  if (!dateStr) return "Never checked";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(dateStr).toLocaleDateString();
}

const MonitoringPage = () => {
  const location = useLocation();
  const [monitors, setMonitors] = useState<UptimeMonitor[]>([]);
  const [summary, setSummary] = useState<SummaryStats>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isCheckingAll, setIsCheckingAll] = useState(false);
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [backendOffline, setBackendOffline] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | MonitorStatus | "SSL">("ALL");
  const [sort, setSort] = useState("up");
  const [showGroups, setShowGroups] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);

  useEffect(() => {
    setSearch(new URLSearchParams(location.search).get("q") || "");
  }, [location.search]);

  // Add / Edit modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMonitor, setEditingMonitor] = useState<UptimeMonitor | null>(null);
  const [formState, setFormState] = useState<MonitorFormValues>({
    name: "",
    url: "",
    method: "GET",
    check_interval: 60,
    timeout_ms: 10000,
    expected_status: 200,
    monitor_options: defaultMonitorOptions,
  });
  const [isSaving, setIsSaving] = useState(false);

  // Detail modal state
  const [detailMonitor, setDetailMonitor] = useState<UptimeMonitor | null>(null);
  const [detailHistory, setDetailHistory] = useState<any[]>([]);
  const [detailIncidents, setDetailIncidents] = useState<any[]>([]);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const fetchMonitors = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await apiFetch("/uptime/monitors");
      if (!res.ok) throw new Error("Failed to fetch monitors");
      const data = await res.json();
      setMonitors(data.monitors || []);
      setSummary(data.summary || {});
      setHasLoaded(true);
      setBackendOffline(false);
    } catch (err) {
      setBackendOffline(true);
      if (!silent) toast.error(`Cannot reach uptime backend server (${new URL(API_BASE_URL).host})`);
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMonitors(false);
    const intervalSec = Number(localStorage.getItem("uptime_ui_refresh_sec") || "15");
    const timer = setInterval(() => fetchMonitors(true), Math.max(5, intervalSec) * 1000);
    return () => clearInterval(timer);
  }, [fetchMonitors]);

  const handleCheckAll = async () => {
    setIsCheckingAll(true);
    try {
      const res = await apiFetch("/uptime/check-all", { method: "POST" });
      if (res.ok) {
        toast.success("Live uptime check completed across all websites");
        await fetchMonitors(true);
      } else {
        toast.error("Failed to run batch check");
      }
    } catch {
      toast.error("Backend unreachable");
    } finally {
      setIsCheckingAll(false);
    }
  };

  const handleCheckOne = async (monitor: UptimeMonitor) => {
    setCheckingId(monitor.id);
    try {
      const res = await apiFetch(`/uptime/monitors/${monitor.id}/check`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        const st = data.monitor?.current_status;
        const ms = data.monitor?.last_response_time;
        if (st === "UP") {
          toast.success(`${monitor.name} is UP (${ms} ms)`);
        } else {
          toast.error(`${monitor.name} is DOWN (${data.monitor?.last_error || "Error"})`);
        }
        await fetchMonitors(true);
      } else {
        toast.error("Live ping failed");
      }
    } catch {
      toast.error("Backend unreachable");
    } finally {
      setCheckingId(null);
    }
  };

  const handleTogglePause = async (monitor: UptimeMonitor) => {
    const nextPaused = monitor.is_paused ? 0 : 1;
    try {
      const res = await apiFetch(`/uptime/monitors/${monitor.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_paused: nextPaused }),
      });
      if (res.ok) {
        toast.success(nextPaused ? `Paused ${monitor.name}` : `Resumed ${monitor.name}`);
        await fetchMonitors(true);
      }
    } catch {
      toast.error("Failed to update monitor");
    }
  };

  const handleDelete = async (monitor: UptimeMonitor) => {
    if (!window.confirm(`Remove "${monitor.name}" from uptime monitoring?`)) return;
    try {
      const res = await apiFetch(`/uptime/monitors/${monitor.id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success(`Removed ${monitor.name}`);
        await fetchMonitors(true);
      }
    } catch {
      toast.error("Failed to delete monitor");
    }
  };

  const openAddModal = () => {
    setEditingMonitor(null);
    setFormState({
      name: "",
      url: "",
      method: "GET",
      check_interval: 60,
      timeout_ms: 30000,
      expected_status: 200,
      monitor_options: { ...defaultMonitorOptions, status_groups: ["2xx"], check_tls: true },
    });
    setIsFormOpen(true);
  };

  const openEditModal = (monitor: UptimeMonitor) => {
    setEditingMonitor(monitor);
    setFormState({
      name: monitor.name,
      url: monitor.url,
      method: monitor.method || "GET",
      check_interval: monitor.check_interval,
      timeout_ms: monitor.timeout_ms,
      expected_status: monitor.expected_status,
      monitor_options: getMonitorOptions(monitor.monitor_options),
    });
    setIsFormOpen(true);
  };

  const handleSaveMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.name.trim() || !formState.url.trim()) {
      toast.error("Please enter both a website name and URL");
      return;
    }

    setIsSaving(true);
    try {
      const endpoint = editingMonitor
        ? `/uptime/monitors/${editingMonitor.id}`
        : "/uptime/monitors";
      const method = editingMonitor ? "PUT" : "POST";

      const res = await apiFetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formState),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save monitor");
        return;
      }

      toast.success(editingMonitor ? "Monitor updated" : "Monitor added");
      setIsFormOpen(false);
      setEditingMonitor(null);
      await fetchMonitors(true);
    } catch {
      toast.error("Network error while saving monitor");
    } finally {
      setIsSaving(false);
    }
  };

  const openDetailModal = async (monitor: UptimeMonitor) => {
    setDetailMonitor(monitor);
    setDetailHistory([]);
    setDetailIncidents([]);
    setIsLoadingDetail(true);
    try {
      const res = await apiFetch(`/uptime/monitors/${monitor.id}/history`);
      if (res.ok) {
        const data = await res.json();
        setDetailMonitor({ ...monitor, ...data.monitor });
        setDetailHistory(
          (data.checks || []).map((c: any) => ({
            ...c,
            time: new Date(c.checked_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
            latency: c.response_time_ms || 0,
          }))
        );
        setDetailIncidents(data.incidents || []);
      }
    } catch {
      toast.error("Failed to fetch monitor history");
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const filteredMonitors = useMemo(() => {
    const query = search.trim().toLowerCase();
    return monitors.filter((m) => {
      const options = getMonitorOptions(m.monitor_options);
      const matchesSearch = [m.name, m.url, options.group, ...options.tags, ...options.metadata.flatMap(({ key, value }) => [key, value])]
        .some((entry) => entry.toLowerCase().includes(query));
      if (!matchesSearch) return false;
      if (statusFilter === "SSL") return m.ssl_days_remaining !== null && m.ssl_days_remaining <= 30;
      return statusFilter === "ALL" || monitorStatus(m) === statusFilter;
    }).sort((a, b) => {
      const byName = a.name.localeCompare(b.name);
      if (sort === "name") return byName;
      if (sort === "recent") return (Date.parse(b.last_checked_at || "") || 0) - (Date.parse(a.last_checked_at || "") || 0) || byName;
      if (sort === "down") return Number(monitorStatus(b) === "DOWN") - Number(monitorStatus(a) === "DOWN") || byName;
      return statusOrder.indexOf(monitorStatus(a)) - statusOrder.indexOf(monitorStatus(b)) || byName;
    });
  }, [monitors, search, statusFilter, sort]);

  const counts = useMemo(() => {
    const totals = { UP: 0, DOWN: 0, PAUSED: 0, UNKNOWN: 0 };
    for (const monitor of monitors) totals[monitorStatus(monitor)]++;
    return totals;
  }, [monitors]);

  const groupNames = [...new Set(monitors.map((monitor) => getMonitorOptions(monitor.monitor_options).group).filter(Boolean))].sort();
  const groups = showGroups
    ? ["Monitors (default)", ...groupNames.filter((name) => name !== "Monitors (default)")].map((name) => ({
      name, rows: filteredMonitors.filter((monitor) => (getMonitorOptions(monitor.monitor_options).group || "Monitors (default)") === name),
    })).filter(({ rows }) => rows.length)
    : [{ name: "Website monitors", rows: filteredMonitors }];

  const exportMonitors = () => {
    const rows = [
      ["Name", "URL", "Method", "Status", "Interval seconds", "Timeout ms", "Expected status", "Uptime 24h", "Last checked", "Last error"],
      ...filteredMonitors.map((m) => [m.name, m.url, m.method, monitorStatus(m), String(m.check_interval), String(m.timeout_ms), String(m.expected_status), m.measured_uptime_24h == null ? "" : m.measured_uptime_24h.toFixed(2), m.last_checked_at || "", m.last_error || ""]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = "nexwatch-monitors.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div className="space-y-5 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">All Monitoring</h1>
          <p className="mt-1 text-sm text-muted-foreground">Website checks, uptime history, and monitor settings.</p>
        </div>
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Monitoring actions" className="rounded-lg border border-border bg-card p-2.5 hover:bg-secondary">
                <Ellipsis aria-hidden="true" className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void fetchMonitors()}>Refresh monitors</DropdownMenuItem>
              <DropdownMenuItem disabled={isCheckingAll || backendOffline || !monitors.length} onSelect={() => void handleCheckAll()}>
                {isCheckingAll ? "Checking monitors…" : "Check all now"}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!filteredMonitors.length} onSelect={exportMonitors}>Export visible monitors</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button type="button" onClick={openAddModal} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
            <Plus aria-hidden="true" className="h-4 w-4" />New monitor
          </button>
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_13rem] xl:grid-cols-[minmax(0,1fr)_15rem]">
        <section aria-label="Website monitors" className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 text-xs">
            <span className="rounded-md bg-secondary px-2.5 py-2 tabular-nums text-muted-foreground">
              {hasLoaded ? [filteredMonitors.length, " of ", monitors.length].join("") : "—"} monitors
            </span>
            <label className="flex cursor-pointer items-center gap-2 rounded-md bg-secondary px-2.5 py-2">
              <input type="checkbox" checked={showGroups} onChange={(event) => setShowGroups(event.target.checked)} className="accent-primary" />
              Show groups
            </label>
            <label className="flex min-w-36 flex-1 items-center gap-2 rounded-md border border-border bg-background px-2.5">
              <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input type="search" aria-label="Search monitors by name, URL, or tag" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search monitors…" className="h-8 w-full min-w-0 bg-transparent outline-none focus-visible:ring-1 focus-visible:ring-primary" />
            </label>
            <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="h-8 rounded-md border border-border bg-background px-2">
              <option value="ALL">All statuses</option>
              <option value="UP">Up</option>
              <option value="DOWN">Down</option>
              <option value="PAUSED">Paused</option>
              <option value="UNKNOWN">Pending</option>
              <option value="SSL">TLS expiry within 30 days</option>
            </select>
            <select aria-label="Sort monitors" value={sort} onChange={(event) => setSort(event.target.value)} className="h-8 rounded-md border border-border bg-background px-2">
              <option value="up">Up first</option>
              <option value="down">Down first</option>
              <option value="name">Name A–Z</option>
              <option value="recent">Last checked</option>
            </select>
          </div>

          {backendOffline && <p role="status" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {hasLoaded ? "The monitor API is unavailable. Showing the last results loaded." : "Unable to load monitors. Use Refresh monitors to try again."}
          </p>}

          {isLoading && !hasLoaded ? <div role="status" className="rounded-xl border border-border bg-card px-4 py-12 text-center text-sm text-muted-foreground">Loading monitors…</div>
            : hasLoaded && !filteredMonitors.length ? (
              <div className="rounded-xl border border-dashed border-border bg-card px-4 py-12 text-center">
                <Globe aria-hidden="true" className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
                <h2 className="text-sm font-semibold">{monitors.length ? "No matching monitors" : "No monitors in this workspace"}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{monitors.length ? "Try a different search or status filter." : "Add a website to start collecting availability and response times."}</p>
                {!monitors.length && <button type="button" onClick={openAddModal} className="mt-4 text-sm font-semibold text-primary hover:underline">Add your first monitor</button>}
              </div>
            ) : groups.map(({ name, rows }) => rows.length > 0 && (
              <details key={name} open className="group rounded-xl border border-border bg-card">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                  <ChevronDown aria-hidden="true" className="h-4 w-4 -rotate-90 text-muted-foreground group-open:rotate-0" />
                  {name}
                  <span className="ml-auto text-xs font-normal text-muted-foreground">{rows.length}</span>
                </summary>
                <ul className="divide-y divide-border border-t border-border">
                  {rows.map((monitor) => {
                    const status = statusDisplay[monitorStatus(monitor)];
                    const checks = monitor.recent_checks || [];
                    const { tags } = getMonitorOptions(monitor.monitor_options);
                    return <li key={monitor.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 hover:bg-secondary/35 sm:flex-nowrap">
                      <span aria-hidden="true" className={"h-2.5 w-2.5 shrink-0 rounded-full " + status.dot} />
                      <button type="button" onClick={() => void openDetailModal(monitor)} className="min-w-0 flex-1 text-left hover:text-primary">
                        <span className="block truncate text-sm font-semibold">{monitor.name}</span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="rounded border border-border px-1 font-medium">{protocol(monitor)}</span>
                          <span className={"shrink-0 " + status.text}>{status.label}</span>
                          <span className="truncate">{monitor.url}</span>
                          {tags.slice(0, 2).map((tag) => <span key={tag} className="hidden max-w-24 truncate rounded bg-secondary px-1.5 py-0.5 xl:inline">{tag}</span>)}
                        </span>
                      </button>
                      <div className="order-last flex basis-full items-center justify-between gap-3 pl-5 sm:order-none sm:basis-auto sm:pl-0">
                        <span title="Check interval" className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Clock aria-hidden="true" className="h-3 w-3" />{formatInterval(monitor.check_interval)}
                        </span>
                        <div className="min-w-20 text-right text-[11px] tabular-nums text-muted-foreground">
                          <div aria-label={checks.length ? checks.length + " recent checks" : "No recent checks"} role="img" className="flex h-3 justify-end gap-px">
                            {checks.slice(-24).map((check, index) => <span aria-hidden="true" key={check.checked_at + index} title={new Date(check.checked_at).toLocaleString() + " · " + check.status} className={"w-[3px] rounded-sm " + statusDisplay[check.status].dot} />)}
                          </div>
                          <span title="Uptime from checks in the last 24 hours">{formatUptime(monitor.measured_uptime_24h)}</span>
                        </div>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button type="button" aria-label={"Actions for " + monitor.name} className="shrink-0 rounded-md p-2 text-muted-foreground hover:bg-secondary hover:text-foreground"><Ellipsis aria-hidden="true" className="h-4 w-4" /></button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => void openDetailModal(monitor)}><BarChart3 className="mr-2 h-4 w-4" />View history</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => openEditModal(monitor)}><Edit3 className="mr-2 h-4 w-4" />Monitor settings</DropdownMenuItem>
                          <DropdownMenuItem disabled={!!monitor.is_paused || checkingId !== null || backendOffline} onSelect={() => void handleCheckOne(monitor)}><Zap className="mr-2 h-4 w-4" />{checkingId === monitor.id ? "Checking…" : "Check now"}</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => void handleTogglePause(monitor)}>
                            {monitor.is_paused ? <PlayCircle className="mr-2 h-4 w-4" /> : <PauseCircle className="mr-2 h-4 w-4" />}
                            {monitor.is_paused ? "Resume monitor" : "Pause monitor"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onSelect={() => void handleDelete(monitor)}><Trash2 className="mr-2 h-4 w-4" />Remove monitor</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>;
                  })}
                </ul>
              </details>
            ))}
        </section>

        <aside aria-label="Monitoring summary" className="grid gap-3 sm:grid-cols-2 lg:sticky lg:top-0 lg:grid-cols-1">
          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-semibold">Current status</h2>
            <dl className="mt-4 grid grid-cols-2 gap-2">
              {statusOrder.map((status) => <div key={status} className="rounded-lg bg-secondary/60 px-2.5 py-2">
                <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><span aria-hidden="true" className={"h-1.5 w-1.5 rounded-full " + statusDisplay[status].dot} />{statusDisplay[status].label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{hasLoaded ? counts[status] : "—"}</dd>
              </div>)}
            </dl>
          </section>
          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-semibold">Last 24 hours</h2>
            <p className="mt-3 text-2xl font-semibold tabular-nums text-primary">{formatUptime(summary.measured_uptime_24h)}</p>
            <p className="mt-1 text-xs text-muted-foreground">{summary.checks_24h === 0 ? "No completed checks" : "Overall uptime"}</p>
            <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-3">
              <div><dt className="text-[11px] text-muted-foreground">Checks</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{summary.checks_24h ?? "—"}</dd></div>
              <div><dt className="text-[11px] text-muted-foreground">New incidents</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{summary.incidents_24h ?? "—"}</dd></div>
            </dl>
            <Link to="/app/incidents" className="mt-3 inline-flex text-xs font-medium text-primary hover:underline">View incidents</Link>
          </section>
        </aside>
      </div>


      <MonitorForm
        open={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        values={formState}
        onChange={setFormState}
        onSubmit={handleSaveMonitor}
        editing={Boolean(editingMonitor)}
        saving={isSaving}
        groups={groupNames}
      />

      {/* Detail Chart & History Modal */}
      {detailMonitor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md">
          <div className="glass-card w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border p-6 shadow-2xl space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-xl font-bold text-foreground">{detailMonitor.name}</h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      detailMonitor.current_status === "UP"
                        ? "bg-success/15 text-success"
                        : "bg-destructive/15 text-destructive"
                    }`}
                  >
                    {detailMonitor.current_status}
                  </span>
                </div>
                <a
                  href={detailMonitor.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-mono text-primary hover:underline inline-flex items-center gap-1 mt-1"
                >
                  {detailMonitor.url} <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <button
                onClick={() => setDetailMonitor(null)}
                className="p-2 rounded-xl bg-secondary hover:bg-secondary/80 text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Detail Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl bg-secondary/40 border border-border">
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">24h Uptime</p>
                <p className="text-xl font-bold text-foreground mt-1">{formatUptime(detailMonitor.measured_uptime_24h)}</p>
              </div>
              <div className="p-4 rounded-xl bg-secondary/40 border border-border">
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">Latest Latency</p>
                <p className="text-xl font-bold text-foreground mt-1">
                  {detailMonitor.last_response_time != null ? `${detailMonitor.last_response_time} ms` : "—"}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-secondary/40 border border-border">
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">SSL Status</p>
                <p className="text-sm font-bold text-foreground mt-1">
                  {detailMonitor.ssl_days_remaining != null ? `${detailMonitor.ssl_days_remaining} days left` : "N/A"}
                </p>
                {detailMonitor.ssl_issuer && (
                  <p className="text-[10px] text-muted-foreground truncate">{detailMonitor.ssl_issuer}</p>
                )}
              </div>
              <div className="p-4 rounded-xl bg-secondary/40 border border-border">
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">HTTP Code</p>
                <p className="text-xl font-bold font-mono text-foreground mt-1">
                  {detailMonitor.last_status_code || "ERR"}
                </p>
              </div>
            </div>

            {/* Response Time Chart */}
            <div className="p-5 rounded-2xl bg-secondary/20 border border-border">
              <h3 className="text-sm font-bold text-foreground mb-4">Response Time (ms) — Recent Checks</h3>
              {isLoadingDetail ? (
                <div className="h-56 flex items-center justify-center text-sm text-muted-foreground">
                  Loading chart...
                </div>
              ) : detailHistory.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-sm text-muted-foreground">
                  No check history yet. Click Check Now to record data.
                </div>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={detailHistory}>
                      <defs>
                        <linearGradient id="latencyGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#14b8a6" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                      <XAxis dataKey="time" stroke="#94a3b8" fontSize={10} />
                      <YAxis stroke="#94a3b8" fontSize={10} unit="ms" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0f172a",
                          border: "1px solid #334155",
                          borderRadius: "10px",
                          fontSize: "12px",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="latency"
                        stroke="#14b8a6"
                        strokeWidth={2.5}
                        fill="url(#latencyGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Recent Check Logs */}
            <div>
              <h3 className="text-sm font-bold text-foreground mb-3">Recent Check Logs</h3>
              <div className="rounded-xl border border-border overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-secondary/60 text-muted-foreground uppercase">
                    <tr>
                      <th className="py-2.5 px-4">Time</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">HTTP</th>
                      <th className="py-2.5 px-4">Latency</th>
                      <th className="py-2.5 px-4">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {detailHistory.slice().reverse().slice(0, 20).map((c) => (
                      <tr key={c.id} className="hover:bg-secondary/20">
                        <td className="py-2 px-4 text-muted-foreground">{new Date(c.checked_at).toLocaleString()}</td>
                        <td className="py-2 px-4">
                          <span className={`font-bold ${c.status === "UP" ? "text-success" : "text-destructive"}`}>
                            {c.status}
                          </span>
                        </td>
                        <td className="py-2 px-4 font-mono">{c.status_code || "—"}</td>
                        <td className="py-2 px-4 font-mono">{c.response_time_ms != null ? `${c.response_time_ms} ms` : "—"}</td>
                        <td className="py-2 px-4 text-muted-foreground truncate max-w-xs">{c.error_message || "OK"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {detailIncidents.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-foreground mb-3">Incidents</h3>
                <div className="space-y-2">
                  {detailIncidents.map((inc) => (
                    <div key={inc.id} className="p-3 rounded-xl bg-destructive/5 border border-destructive/20 flex items-center justify-between text-xs">
                      <div>
                        <span className={`font-bold mr-2 ${inc.status === "OPEN" ? "text-destructive" : "text-success"}`}>
                          [{inc.status}]
                        </span>
                        <span className="text-foreground">{inc.error_message}</span>
                      </div>
                      <span className="text-muted-foreground">{new Date(inc.started_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MonitoringPage;
