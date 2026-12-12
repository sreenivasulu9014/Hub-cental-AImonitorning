import { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, RefreshCcw } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";

function formatDuration(seconds: number | null) {
  if (seconds == null) return "Ongoing";
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const remSec = seconds % 60;
  if (mins < 60) return `${mins}m ${remSec}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

const IncidentsPage = () => {
  const [incidents, setIncidents] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [search] = useSearchParams();
  const incidentId = search.get("incident");
  const fetchIncidents = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiFetch(incidentId ? `/uptime/incidents?incident=${encodeURIComponent(incidentId)}` : "/uptime/incidents");
      if (!res.ok) throw new Error("Failed to fetch incidents");
      setIncidents(await res.json());
    } catch {
      setIncidents([]);
      toast.error("Failed to load incidents from backend");
    } finally {
      setIsLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    fetchIncidents();
    const timer = setInterval(fetchIncidents, 15000);
    return () => clearInterval(timer);
  }, [fetchIncidents]);

  const openCount = incidents.filter((i) => i.status === "OPEN").length;

  return (
    <div className="space-y-6 animate-fade-in pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card/80 p-6 rounded-2xl border border-border">
        <div className="flex items-center gap-4">
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center border ${openCount > 0 ? "bg-destructive/15 border-destructive/30 text-destructive" : "bg-success/15 border-success/30 text-success"}`}>
            {openCount > 0 ? <AlertTriangle className="w-6 h-6 animate-pulse" /> : <CheckCircle2 className="w-6 h-6" />}
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Uptime Incidents</h1>
            <p className="text-xs text-muted-foreground mt-1">
              {openCount > 0
                ? `${openCount} ongoing website outage(s) detected`
                : "All monitored websites are currently operational"}
            </p>
          </div>
        </div>

        <button
          onClick={fetchIncidents}
          className="px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/80 border border-border text-sm font-semibold flex items-center gap-2 self-start sm:self-auto"
        >
          <RefreshCcw className={`w-4 h-4 ${isLoading ? "animate-spin text-primary" : ""}`} />
          Refresh
        </button>
      </div>

      {incidentId && <Link to="/app/incidents" className="inline-block text-sm font-semibold text-primary">View all incidents</Link>}
      <div className="glass-card rounded-2xl border border-border overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-sm text-muted-foreground">Loading incident history...</div>
        ) : incidents.length === 0 ? (
          <div className="p-12 text-center">
            <CheckCircle2 className="w-10 h-10 text-success mx-auto mb-3" />
            <p className="text-base font-semibold text-foreground">{incidentId ? "Incident unavailable" : "No incidents recorded"}</p>
            {!incidentId && <p className="text-xs text-muted-foreground mt-1">Downtime events and automatic recoveries will appear here.</p>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-secondary/50 border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="py-3.5 px-5">Status</th>
                  <th className="py-3.5 px-5">Website</th>
                  <th className="py-3.5 px-5">Error / Reason</th>
                  <th className="py-3.5 px-5">Started</th>
                  <th className="py-3.5 px-5">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {incidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="py-4 px-5">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase border ${
                          inc.status === "OPEN"
                            ? "bg-destructive/15 text-destructive border-destructive/30"
                            : "bg-success/15 text-success border-success/30"
                        }`}
                      >
                        {inc.status}
                      </span>
                    </td>
                    <td className="py-4 px-5">
                      <p className="font-semibold text-foreground">{inc.monitor_name}</p>
                      <a
                        href={inc.monitor_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-mono text-primary hover:underline inline-flex items-center gap-1"
                      >
                        {inc.monitor_url}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                    <td className="py-4 px-5 text-xs text-muted-foreground max-w-sm">
                      {inc.status_code ? `[HTTP ${inc.status_code}] ` : ""}
                      {inc.error_message || "Unreachable"}
                    </td>
                    <td className="py-4 px-5 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(inc.started_at).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-4 px-5 text-xs font-mono font-semibold text-foreground">
                      {formatDuration(inc.duration_seconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default IncidentsPage;
