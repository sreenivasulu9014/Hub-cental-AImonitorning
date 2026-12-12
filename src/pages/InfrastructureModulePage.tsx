import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { Activity, ArrowUpRight, CheckCircle2, ChevronDown, CircleDashed, Download, PlugZap, Search, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
type Monitor = { id: number; name: string; url: string; current_status: string; ssl_valid: number | null; ssl_days_remaining: number | null; ssl_expires_at: string | null; ssl_issuer: string | null; last_error: string | null; last_checked_at: string | null };
type ModuleConfig = { title: string; eyebrow: string; description: string; state: "live" | "partial" | "setup"; features: string[]; integrations?: string[] };

const configs: Record<string, ModuleConfig> = {
  wordpress: { title: "WordPress Monitoring", eyebrow: "CMS HEALTH", description: "Connect an authorized WordPress site to collect core, plugin, theme, backup, and security status.", state: "setup", features: ["Core and plugin version inventory", "Update status and failed updates", "REST API and admin availability", "Backup and file-integrity signals"], integrations: ["NEXWATCH WordPress connector", "Wordfence" ] },
  domains: { title: "Domain Monitoring", eyebrow: "REGISTRATION & EXPIRATION", description: "Track registrar data, renewal dates, ownership changes, and expiration windows from RDAP sources.", state: "setup", features: ["RDAP registration and expiration", "Registrar and nameserver inventory", "Renewal windows and reminders", "Domain-change history"], integrations: ["RDAP registry lookup"] },
  dns: { title: "DNS Monitoring", eyebrow: "RECORDS & RESOLUTION", description: "Website probes resolve hostnames before making requests. Full DNS record history and DNSSEC validation need a DNS collector.", state: "partial", features: ["Live hostname resolution during web checks", "DNS failures recorded as failed checks", "Record comparison and change history", "DNSSEC and propagation checks"], integrations: ["Website probe DNS resolution", "DNS record history collector"] },
  ssl: { title: "SSL / TLS Monitoring", eyebrow: "CERTIFICATE HEALTH", description: "Certificate validity, issuer, and expiry are collected during live HTTPS website checks.", state: "partial", features: ["Live HTTPS certificate inspection", "Issuer and expiry-day tracking", "Expired and invalid certificate status", "SAN, chain, and TLS protocol inventory"], integrations: ["HTTPS monitors"] },
  ip: { title: "IP Address Monitoring", eyebrow: "PUBLIC NETWORK ASSETS", description: "Resolve and track authorized public addresses, reverse DNS, reputation, and changes.", state: "setup", features: ["IPv4 and IPv6 availability", "PTR and reverse-DNS records", "ASN, ISP, and geolocation", "Reputation and blacklist checks"], integrations: ["IP intelligence provider"] },
  servers: { title: "Server Monitoring", eyebrow: "HOST TELEMETRY", description: "Host metrics require an authenticated agent or a configured Prometheus, Node Exporter, or Zabbix endpoint.", state: "setup", features: ["CPU, memory, disk, and inode metrics", "System load and uptime history", "Service health and process status", "Configurable warning thresholds"], integrations: ["NEXWATCH Linux agent", "Prometheus", "Zabbix"] },
  network: { title: "Network Monitoring", eyebrow: "CONNECTIVITY", description: "Network checks are limited to explicitly configured public assets. No internal-network scanning is enabled.", state: "setup", features: ["TCP availability and latency", "Packet-loss and route history", "Geographic probe comparisons", "Authorized asset change detection"], integrations: ["Distributed probe workers"] },
  ports: { title: "Port Monitoring", eyebrow: "SERVICE AVAILABILITY", description: "Port checks require an authorized public host and an explicit service configuration. Broad discovery scans are disabled.", state: "setup", features: ["TCP service connectivity", "HTTP, SSH, SMTP, and database ports", "Connection-time measurements", "Exposure review for owned assets"], integrations: ["Authorized endpoint inventory"] },
  databases: { title: "Database Monitoring", eyebrow: "READ-ONLY HEALTH", description: "Database monitoring is not connected. Configure a read-only MySQL or MariaDB account through a secret manager.", state: "setup", features: ["Availability and connection saturation", "Slow queries and deadlocks", "Database and table size", "Replication and InnoDB health"], integrations: ["MySQL / MariaDB connector"] },
  security: { title: "Security Monitoring", eyebrow: "EXPOSURE & POSTURE", description: "Website availability data is live. Reputation, malware, WordPress, and security-header providers are not connected.", state: "partial", features: ["HTTPS certificate state from live probes", "Security-header and DNSSEC analysis", "SPF, DKIM, and DMARC validation", "Vulnerability and malware findings"], integrations: ["Security intelligence provider", "WordPress connector"] },
  backups: { title: "Backup Monitoring", eyebrow: "RECOVERY READINESS", description: "Backup state is unavailable until a backup provider or agent is connected.", state: "setup", features: ["Last successful backup", "Backup size and retention", "Failure and stale-backup alerts", "Restore verification history"], integrations: ["Backup provider or server agent"] },
  email: { title: "Email Monitoring", eyebrow: "DELIVERY & AUTHENTICATION", description: "Mail delivery tests and provider telemetry require an SMTP/IMAP integration and domain authentication checks.", state: "setup", features: ["SMTP and IMAP connectivity", "SPF, DKIM, and DMARC posture", "Delivery and bounce trends", "Certificate and service expiry"], integrations: ["Mail provider API", "DNS checks"] },
  cron: { title: "Cron Job Monitoring", eyebrow: "SCHEDULED TASKS", description: "Cron health requires an authenticated server agent to report execution timestamps and exit status.", state: "setup", features: ["Expected run cadence", "Missed and delayed jobs", "Exit codes and execution duration", "Failure history and alerting"], integrations: ["NEXWATCH Linux agent"] },
  cloudflare: { title: "Cloudflare Monitoring", eyebrow: "EDGE & DNS", description: "Cloudflare telemetry is not connected. Add a scoped API token through server-side secret storage to enable zone and DNS status.", state: "setup", features: ["Zone and DNS record health", "Proxy and SSL mode status", "Traffic and 5xx trends", "Firewall event summaries"], integrations: ["Cloudflare API token"] },
  maintenance: { title: "Maintenance Windows", eyebrow: "CHANGE COORDINATION", description: "Maintenance scheduling is not connected to the incident notification engine yet.", state: "setup", features: ["Planned start and end times", "Affected monitor selection", "Incident suppression windows", "Change and audit history"], integrations: ["Incident policy engine"] },
  alerts: { title: "Alerts & Notifications", eyebrow: "INCIDENT EMAIL", description: "See current website failures and the status of outage and recovery email delivery.", state: "partial", features: ["Incident detection from probe failures", "Outage and recovery emails", "Delivery retries"], integrations: ["Email provider"] },
  reports: { title: "Reports & Analytics", eyebrow: "OPERATIONAL REPORTING", description: "Export the current monitor inventory as CSV. Scheduled reports still need setup.", state: "partial", features: ["Current monitor inventory export", "Uptime and response history", "Incident and expiration summaries", "Scheduled PDF and spreadsheet reports"], integrations: ["CSV export available"] },
  "status-pages": { title: "Public Status Pages", eyebrow: "CUSTOMER COMMUNICATIONS", description: "Public-facing status pages are not published. Create a page only after choosing which assets and incident details are safe to disclose.", state: "setup", features: ["Component availability", "Incident and maintenance history", "Custom domain and branding", "Historical uptime summaries"], integrations: ["Status-page publisher"] },
  integrations: { title: "Integrations", eyebrow: "CONNECTED SERVICES", description: "No external service credentials are currently connected. Credentials must be stored in the backend secret store, never in browser storage.", state: "setup", features: ["WordPress connector", "Cloudflare zone and DNS telemetry", "Prometheus and Zabbix", "Slack, Teams, email, and webhooks"], integrations: ["Connection catalog"] },
  team: { title: "Team Management", eyebrow: "ACCESS CONTROL", description: "Organization membership and role-based access are not enabled in this monitoring workspace yet.", state: "setup", features: ["Organization and team membership", "Admin, operator, and read-only roles", "Permission-scoped assets", "Audit events and API keys"], integrations: ["Authentication and organization service"] },
};

function saveCsv(name: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

const toolGroups = [
  { title: "Reporting & communication", slugs: ["reports", "status-pages"] },
  { title: "Infrastructure monitoring", slugs: ["wordpress", "domains", "dns", "ssl", "ip", "servers", "network", "ports", "databases", "security", "backups", "email", "cron"] },
];
const toolSlugs = new Set(toolGroups.flatMap((group) => group.slugs));

function useMonitorInventory(enabled: boolean) {
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [apiError, setApiError] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    apiFetch("/uptime/monitors", { signal: controller.signal }).then(async (r) => {
      if (!r.ok) throw new Error(`API returned ${r.status}`);
      return r.json();
    }).then((data) => {
      if (controller.signal.aborted) return;
      setMonitors(data.monitors || []);
      setLoaded(true);
    }).catch((err) => {
      if (!controller.signal.aborted) setApiError(err.message || "API unavailable");
    });
    return () => controller.abort();
  }, [enabled]);

  return { monitors, apiError, loaded };
}

function ModuleStatus({ state }: { state: ModuleConfig["state"] }) {
  const presentation = {
    live: { label: "Live", icon: CheckCircle2, style: "border-emerald-500/20 bg-emerald-500/10 text-emerald-500" },
    partial: { label: "Partially available", icon: Activity, style: "border-amber-500/20 bg-amber-500/10 text-amber-500" },
    setup: { label: "Integration required", icon: CircleDashed, style: "border-border bg-secondary/40 text-muted-foreground" },
  }[state];
  const Icon = presentation.icon;
  return <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium ${presentation.style}`}>
    <Icon aria-hidden="true" className="h-3.5 w-3.5" />{presentation.label}
  </span>;
}

function ModuleContent({ slug, inventory, embedded = false }: {
  slug: string;
  inventory: ReturnType<typeof useMonitorInventory>;
  embedded?: boolean;
}) {
  const config = configs[slug] || configs.integrations;
  const { monitors, apiError, loaded } = inventory;
  const [query, setQuery] = useState("");

  const tlsMonitors = useMemo(() => monitors.filter((m) => /^https:/i.test(m.url) && m.ssl_valid !== null && m.ssl_valid !== undefined).filter((m) => `${m.name} ${m.url} ${m.ssl_issuer || ""}`.toLowerCase().includes(query.toLowerCase())), [monitors, query]);
  const dnsMonitorRows = useMemo(() => monitors.filter((m) => m.last_checked_at).filter((m) => `${m.name} ${m.url}`.toLowerCase().includes(query.toLowerCase())), [monitors, query]);
  const showTls = slug === "ssl";
  const showDns = slug === "dns";
  const showAlerts = slug === "alerts";
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  useEffect(() => {
    if (!showAlerts) return;
    const controller = new AbortController();
    apiFetch("/uptime/status", { signal: controller.signal }).then(async (response) => {
      if (response.ok) setEmailConfigured((await response.json()).incident_email_configured === true);
    }).catch(() => {});
    return () => controller.abort();
  }, [showAlerts]);

  const exportData = () => {
    if (showTls) saveCsv("infrawatch-ssl-inventory.csv", [["Name", "URL", "Status", "Valid", "Issuer", "Expires", "Days remaining"], ...tlsMonitors.map((m) => [m.name, m.url, m.current_status, m.ssl_valid === 1 ? "Valid" : "Invalid", m.ssl_issuer || "", m.ssl_expires_at || "", String(m.ssl_days_remaining ?? "")])]);
    else saveCsv(`infrawatch-${slug}.csv`, [["Name", "URL", "Status", "Last checked", "Last error"], ...monitors.map((m) => [m.name, m.url, m.current_status, m.last_checked_at || "", m.last_error || ""])]);
  };

  return <div className="space-y-6">
    {!embedded && <div className="flex flex-wrap items-start justify-between gap-4">
      <div><div className="text-[11px] text-muted-foreground">NEXWATCH / {config.eyebrow}</div><h1 className="mt-2 text-2xl md:text-3xl font-semibold tracking-tight">{config.title}</h1><p className="mt-1 max-w-3xl text-sm text-muted-foreground">{config.description}</p></div>
      {showAlerts ? <span className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium">{emailConfigured === null ? "Email status unavailable" : emailConfigured ? "Email provider configured" : "Email setup required"}</span> : <ModuleStatus state={config.state} />}
    </div>}
    {slug === "reports" && <button onClick={exportData} disabled={!loaded} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium hover:bg-secondary disabled:opacity-50"><Download aria-hidden="true" className="h-3.5 w-3.5" />Export live inventory</button>}

    {apiError && (!embedded || config.state === "partial") && <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">Live monitor API unavailable: {apiError}.</div>}

    {(showTls || showDns || showAlerts) && <section className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-border">
        <div><h2 className="text-sm font-semibold">{showTls ? "Live certificate observations" : showDns ? "Host resolution observations" : "Recorded website failures"}</h2><p className="mt-1 text-xs text-muted-foreground">{showTls ? "Captured by real HTTPS checks; fields are empty until a probe has run." : showDns ? "DNS is resolved as part of the live website check. Record history and DNSSEC are not collected." : emailConfigured ? "Outage and recovery emails go to the account that created the monitor." : "Set up the email provider to notify the account that created the monitor."}</p></div>
        <div className="flex gap-2"><input aria-label="Search assets" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter assets…" className="h-9 w-40 rounded-md border border-border bg-background px-3 text-xs outline-none focus:ring-1 focus:ring-primary" /><button onClick={exportData} className="h-9 px-3 rounded-md border border-border text-xs flex items-center gap-1.5 hover:bg-secondary"><Download className="w-3.5 h-3.5" />Export CSV</button></div>
      </div>
      {showTls ? <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground"><th className="px-4 py-3 font-medium">Website</th><th className="px-4 py-3 font-medium">TLS status</th><th className="px-4 py-3 font-medium">Issuer</th><th className="px-4 py-3 font-medium">Expiry</th><th className="px-4 py-3 font-medium">Remaining</th></tr></thead><tbody>{tlsMonitors.map((m) => <tr key={m.id} className="border-b border-border/60 last:border-0"><td className="px-4 py-3"><div className="text-xs font-medium">{m.name}</div><div className="text-[10px] text-muted-foreground mt-1">{m.url}</div></td><td className="px-4 py-3"><span className={`text-xs ${m.ssl_valid === 1 ? "text-emerald-500" : "text-destructive"}`}>{m.ssl_valid === 1 ? "Valid" : "Invalid"}</span></td><td className="px-4 py-3 text-xs">{m.ssl_issuer || "Not reported"}</td><td className="px-4 py-3 text-xs">{m.ssl_expires_at ? new Date(m.ssl_expires_at).toLocaleDateString() : "—"}</td><td className="px-4 py-3 text-xs">{m.ssl_days_remaining == null ? "—" : `${m.ssl_days_remaining} days`}</td></tr>)}{!tlsMonitors.length && <tr><td className="px-4 py-8 text-center text-xs text-muted-foreground" colSpan={5}>{apiError ? "Live data unavailable." : "No completed HTTPS certificate observations yet."}</td></tr>}</tbody></table></div>
        : <div className="divide-y divide-border">{(showDns ? dnsMonitorRows : monitors.filter((m) => m.current_status === "DOWN")).filter((m) => `${m.name} ${m.url}`.toLowerCase().includes(query.toLowerCase())).map((m) => <div key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3"><div className={`w-8 h-8 rounded-lg flex items-center justify-center ${m.current_status === "UP" ? "bg-emerald-500/10 text-emerald-500" : "bg-destructive/10 text-destructive"}`}><Activity className="w-4 h-4" /></div><div className="flex-1 min-w-[180px]"><div className="text-xs font-medium">{m.name}</div><div className="text-[10px] text-muted-foreground mt-1">{m.url}</div></div><span className={`text-[10px] font-semibold ${m.current_status === "UP" ? "text-emerald-500" : "text-destructive"}`}>{m.current_status}</span><span className="text-[10px] text-muted-foreground max-w-[240px] truncate">{m.last_error || "DNS resolution succeeded during the last check"}</span></div>)}{!(showDns ? dnsMonitorRows : monitors.filter((m) => m.current_status === "DOWN")).length && <div className="p-8 text-center text-xs text-muted-foreground">{showDns ? "No completed live web checks are available." : "No current failed website probes."}</div>}</div>}
      <div className="px-4 py-3 border-t border-border text-[10px] text-muted-foreground flex items-center gap-2"><ShieldCheck className="w-3.5 h-3.5 text-primary" />Only monitor results stored by this backend are shown here. No demo assets are mixed in.</div>
    </section>}

    {!(showTls || showDns || showAlerts) && <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_.8fr] gap-4">
      <section className="rounded-xl border border-border bg-card p-5"><div className="flex items-center gap-2"><PlugZap className="w-4 h-4 text-primary" /><h2 className="text-sm font-semibold">Capabilities</h2></div><div className="mt-4 space-y-2">{config.features.map((feature, index) => <div key={feature} className="flex items-start gap-3 rounded-lg border border-border/70 p-3"><span className="mt-0.5 w-5 h-5 rounded-md bg-secondary flex items-center justify-center text-[10px] text-muted-foreground">{index + 1}</span><span className="text-xs leading-5 text-foreground/90">{feature}</span></div>)}</div></section>
      <section className="rounded-xl border border-border bg-card p-5"><h2 className="text-sm font-semibold">Data source status</h2><p className="text-xs text-muted-foreground mt-1">This workspace reports connection state honestly.</p><div className="mt-4 space-y-2">{(config.integrations || []).map((integration, index) => { const available = (slug === "ssl" && index === 0) || (slug === "dns" && index === 0) || (slug === "reports" && index === 0); return <div key={integration} className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-3"><span className="flex items-center gap-2 text-xs">{available ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <CircleDashed className="w-3.5 h-3.5 text-amber-500" />}{integration}</span><span className={`text-[9px] uppercase tracking-wider ${available ? "text-emerald-500" : "text-amber-500"}`}>{available ? "Available" : "Not connected"}</span></div>; })}</div><Link to="/app/integrations" className="mt-4 inline-flex items-center gap-1.5 text-xs text-primary hover:underline">Review integrations <ArrowUpRight className="w-3.5 h-3.5" /></Link></section>
    </div>}
  </div>;
};

function WorkspaceTools() {
  const inventory = useMonitorInventory(true);
  const [search, setSearch] = useState("");
  const { hash } = useLocation();
  const filter = search.trim().toLowerCase();
  const groups = toolGroups.map((group) => ({
    ...group,
    slugs: group.slugs.filter((slug) => {
      const { title, eyebrow, description, features } = configs[slug];
      return [title, eyebrow, description, ...features].some((text) => text.toLowerCase().includes(filter));
    }),
  })).filter((group) => group.slugs.length > 0);

  useEffect(() => {
    const slug = hash.slice(1);
    if (!toolSlugs.has(slug)) return;
    const details = document.getElementById(slug);
    if (details instanceof HTMLDetailsElement) {
      details.open = true;
      details.scrollIntoView({ block: "start" });
    }
  }, [hash]);

  return <div className="space-y-7">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Monitoring Tools</h1>
        <p className="mt-2 text-sm text-muted-foreground">Open a tool to view its data, available actions, and setup status.</p>
      </div>
      <label className="flex items-center gap-2 rounded-lg border border-border bg-card px-3">
        <Search aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
        <input type="search" aria-label="Find a monitoring tool" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a tool…" className="h-10 min-w-0 bg-transparent text-sm outline-none focus-visible:ring-1 focus-visible:ring-primary" />
      </label>
    </header>

    {groups.map((group) => <section key={group.title} className="space-y-3">
      <h2 className="text-sm font-semibold text-foreground">{group.title}</h2>
      {group.slugs.map((slug) => {
        const config = configs[slug];
        return <details key={slug} id={slug} className="group scroll-mt-4 rounded-xl border border-border bg-card">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{config.title}</span>
              <span className="mt-1 block max-w-3xl text-xs leading-5 text-muted-foreground">{config.description}</span>
            </span>
            <span className="flex w-full items-center justify-between gap-2 sm:w-auto">
              <ModuleStatus state={config.state} />
              <ChevronDown aria-hidden="true" className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
            </span>
          </summary>
          <div className="border-t border-border p-4">
            <ModuleContent slug={slug} inventory={inventory} embedded />
          </div>
        </details>;
      })}
    </section>)}
    {groups.length === 0 && <p role="status" className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">No tools match your search.</p>}
  </div>;
}

function StandaloneModule({ slug }: { slug: string }) {
  const inventory = useMonitorInventory(slug === "alerts");
  return <ModuleContent slug={slug} inventory={inventory} />;
}

export default function InfrastructureModulePage({ allTools = false }: { allTools?: boolean }) {
  const { slug = "integrations" } = useParams();
  if (allTools) return <WorkspaceTools />;
  if (toolSlugs.has(slug)) return <Navigate to={`/app/tools#${slug}`} replace />;
  return <StandaloneModule key={slug} slug={slug} />;
}
