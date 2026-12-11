import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bell, Blocks, KeyRound, MessageSquare, Search, Webhook } from "lucide-react";
import { apiFetch } from "@/lib/api";

const categories = [
  { id: "chat", label: "Chat platforms", icon: MessageSquare },
  { id: "webhooks", label: "Webhooks", icon: Webhook },
  { id: "connectors", label: "Connectors & incident management", icon: Blocks },
  { id: "push", label: "Push notifications", icon: Bell },
  { id: "api", label: "API", icon: KeyRound },
] as const;
type Category = typeof categories[number]["id"];
type Integration = { name: string; category: Category; description: string };

const integrations: Integration[] = [
  { name: "Slack webhook (legacy)", category: "webhooks", description: "Send monitor alerts to a Slack channel with an incoming webhook." },
  { name: "Slack", category: "chat", description: "Route website availability and certificate alerts to a Slack channel." },
  { name: "Telegram", category: "chat", description: "Send monitor alerts to a Telegram chat or group." },
  { name: "Webhook", category: "webhooks", description: "Forward monitor events to an endpoint in your own application." },
  { name: "Discord", category: "chat", description: "Post changes in monitor status to a Discord channel." },
  { name: "Mattermost", category: "chat", description: "Deliver monitor status updates to a Mattermost channel." },
  { name: "Microsoft Teams (MS Teams)", category: "chat", description: "Send monitor notifications to your team’s channel." },
  { name: "Google Chat", category: "chat", description: "Send monitor notifications to a Google Chat space." },
  { name: "Zapier", category: "connectors", description: "Use monitor events to trigger workflows in Zapier." },
  { name: "PagerDuty", category: "connectors", description: "Route outages and recovery events to your on-call team." },
  { name: "Splunk", category: "connectors", description: "Include monitor events in your Splunk operational data." },
  { name: "Android", category: "push", description: "Receive website monitoring notifications on Android." },
  { name: "iOS", category: "push", description: "Receive website monitoring notifications on iPhone or iPad." },
  { name: "Pushbullet", category: "push", description: "Deliver monitor alerts through Pushbullet." },
  { name: "Pushover", category: "push", description: "Receive monitor alerts on devices registered with Pushover." },
  { name: "MCP", category: "api", description: "Connect an AI assistant to authorized monitor data through the Model Context Protocol." },
];

const unavailable = "Unavailable";
const searchClass = "flex items-center gap-2 rounded-lg border border-border bg-card px-3";
type Monitor = { id: number; name: string; url: string };

function MonitorKeyOptions() {
  const [query, setQuery] = useState("");
  const [monitors, setMonitors] = useState<Monitor[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch("/uptime/monitors", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Monitor inventory unavailable");
        return response.json();
      })
      .then((data: { monitors?: Monitor[] }) => {
        if (!controller.signal.aborted) setMonitors(data.monitors ?? []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);

  const term = query.trim().toLowerCase();
  const shown = monitors?.filter(({ name, url }) => [name, url].some((value) => value.toLowerCase().includes(term)));
  return <section className="rounded-xl border border-border bg-card p-5">
    <h3 className="font-semibold">Monitor-specific API keys</h3>
    <p className="mt-1 text-sm text-muted-foreground">Search monitors in your workspace. Per-monitor key creation is unavailable.</p>
    <label className={searchClass + " mt-4 max-w-md"}>
      <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <input type="search" aria-label="Search by monitor name or URL" placeholder="Search by monitor name or URL…" value={query} onChange={(event) => setQuery(event.target.value)}
        className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:ring-1 focus-visible:ring-primary" />
    </label>
    <div className="mt-4">
      {error ? <p role="status" className="text-sm text-destructive">Could not load your workspace monitors.</p>
        : !shown ? <p role="status" className="text-sm text-muted-foreground">Loading monitors…</p>
        : shown.length === 0 ? <p role="status" className="text-sm text-muted-foreground">{term ? "No monitors match your search." : "No monitors in this workspace."}</p>
        : <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {shown.map((monitor) => <li key={monitor.id} className="px-3 py-2">
            <Link to={`/app/monitors?q=${encodeURIComponent(monitor.name)}`} className="block hover:text-primary">
              <span className="block text-sm font-medium">{monitor.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{monitor.url}</span>
            </Link>
          </li>)}
        </ul>}
    </div>
  </section>;
}

export default function IntegrationsPage() {
  const [params, setParams] = useSearchParams();
  const category = categories.find(({ id }) => id === params.get("category"))?.id ?? "all";
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const matches = (...values: string[]) => values.some((value) => value.toLowerCase().includes(term));
  const visible = integrations.filter((item) =>
    (category === "all" || item.category === category) &&
    matches(item.name, item.description, categories.find(({ id }) => id === item.category)?.label ?? ""),
  );
  const showKeys = (category === "all" || category === "api") && matches("API", "Main API keys", "Account", "Read-only");
  const showMonitorKeys = (category === "all" || category === "api") && matches("API", "Monitor-specific API keys");

  const selectCategory = (id: Category | "all") => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (id === "all") next.delete("category");
      else next.set("category", id);
      return next;
    });
  };

  return <div className="space-y-5 pb-12">
    <header>
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Integrations</h1>
      <p className="mt-1 text-sm text-muted-foreground">Browse alert destinations, connectors, and API options for your workspace.</p>
    </header>
    <section aria-label="Integration filters" className="space-y-3 rounded-xl border border-border bg-card p-3">
      <label className={searchClass + " max-w-lg bg-background"}>
        <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <input type="search" aria-label="Search by integration type" placeholder="Search by integration type…" value={search} onChange={(event) => setSearch(event.target.value)}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:ring-1 focus-visible:ring-primary" />
      </label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Integration categories">
        {[{ id: "all", label: "All" }, ...categories].map(({ id, label }) => (
          <button type="button" key={id} aria-pressed={category === id} onClick={() => selectCategory(id as Category | "all")}
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${category === id ? "border-primary/30 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}>
            {label}
          </button>
        ))}
      </div>
    </section>
    {visible.length > 0 && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {visible.map(({ name, category: type, description }) => {
        const { icon: Icon, label } = categories.find(({ id }) => id === type)!;
        return <article key={name} className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-start justify-between gap-2">
            <span className="rounded-lg bg-primary/10 p-2 text-primary"><Icon aria-hidden="true" className="h-4 w-4" /></span>
            <span className="rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground">{unavailable}</span>
          </div>
          <h2 className="mt-3 text-sm font-semibold">{name}</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
          <p className="mt-3 text-[11px] text-muted-foreground">{label}</p>
        </article>;
      })}
    </div>}
    {showKeys && <section className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Main API keys</h2>
          <p className="mt-1 text-sm text-muted-foreground">This workspace does not issue API keys.</p>
        </div>
        <Link to="/api-docs" className="text-sm font-medium text-primary hover:underline">Read API documentation</Link>
      </div>
      <dl className="mt-4 grid gap-2 sm:grid-cols-2">
        {["Main API key", "Read-only API key"].map((name) => <div key={name} className="rounded-lg border border-border px-3 py-2">
          <dt className="text-sm font-medium">{name}</dt><dd className="mt-1 text-xs text-muted-foreground">{unavailable}</dd>
        </div>)}
      </dl>
    </section>}
    {showMonitorKeys && <MonitorKeyOptions />}
    {!visible.length && !showKeys && !showMonitorKeys && <p role="status" className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">No integrations match your search.</p>}
  </div>;
}
