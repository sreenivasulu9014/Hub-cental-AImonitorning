import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface MonitorOptions {
  group: string;
  tags: string[];
  metadata: { key: string; value: string }[];
  status_groups: string[];
  check_tls: boolean;
  follow_redirects: boolean;
  slow_threshold_ms: number | null;
}

export const defaultMonitorOptions: MonitorOptions = {
  group: "", tags: [], metadata: [], status_groups: [], check_tls: false,
  follow_redirects: false, slow_threshold_ms: null,
};

export function getMonitorOptions(value?: string | null): MonitorOptions {
  try { return { ...defaultMonitorOptions, ...JSON.parse(value || "{}") }; }
  catch { return defaultMonitorOptions; }
}

export interface MonitorFormValues {
  name: string;
  url: string;
  method: string;
  check_interval: number;
  timeout_ms: number;
  expected_status: number;
  monitor_options: MonitorOptions;
}

const field = "mt-1.5 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function Field({ name, help, children }: { name: string; help?: string; children: ReactNode }) {
  return <label className="block text-sm font-medium">
    {name}{children}
    {help && <span className="mt-1.5 block text-xs font-normal text-muted-foreground">{help}</span>}
  </label>;
}

function Section({ title, children, initialOpen }: { title: string; children: ReactNode; initialOpen?: boolean }) {
  return <details open={initialOpen} className="group rounded-xl border border-border bg-card">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-semibold focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
      {title}<ChevronDown aria-hidden="true" className="h-4 w-4 -rotate-90 text-muted-foreground group-open:rotate-0" />
    </summary>
    <div className="space-y-4 border-t border-border px-4 py-4">{children}</div>
  </details>;
}

export function MonitorForm({ open, onClose, values, onChange, onSubmit, editing, saving, groups }: {
  open: boolean;
  onClose: () => void;
  values: MonitorFormValues;
  onChange: (values: MonitorFormValues) => void;
  onSubmit: (event: FormEvent) => void;
  editing: boolean;
  saving: boolean;
  groups: string[];
}) {
  const options = values.monitor_options;
  const update = <K extends keyof MonitorFormValues>(key: K, value: MonitorFormValues[K]) => onChange({ ...values, [key]: value });
  const configure = (change: Partial<MonitorOptions>) => update("monitor_options", { ...options, ...change });
  const updateMetadata = (index: number, change: Partial<MonitorOptions["metadata"][number]>) =>
    configure({ metadata: options.metadata.map((entry, row) => row === index ? { ...entry, ...change } : entry) });

  return <Dialog open={open} onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
    <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0">
      <DialogHeader className="shrink-0 border-b border-border px-5 py-4 text-left sm:px-6">
        <DialogTitle>{editing ? "Monitor settings" : "Add single monitor"}</DialogTitle>
        <DialogDescription>Set up a live availability check for a public website or HTTP API.</DialogDescription>
      </DialogHeader>
      <form onSubmit={onSubmit} onInvalidCapture={(event) => {
        const section = (event.target as HTMLElement).closest("details");
        if (section) section.open = true;
      }} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-3 overflow-y-auto px-5 py-4 sm:px-6">
          <Section title="Monitor details" initialOpen>
            <Field name="Monitor type"><input value="HTTP / website monitoring" readOnly className={field} /></Field>
            <Field name="URL to monitor" help="Use a public HTTP or HTTPS URL.">
              <input required inputMode="url" maxLength={500} value={values.url} onChange={(event) => update("url", event.target.value)} placeholder="https://example.com" className={field} />
            </Field>
            <Field name="Monitor name"><input required maxLength={200} value={values.name} onChange={(event) => update("name", event.target.value)} placeholder="Example homepage" className={field} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="Group" help="Choose an existing group or enter a new name.">
                <input list="monitor-group-options" maxLength={60} value={options.group} placeholder="Monitors (default)" onChange={(event) => configure({ group: event.target.value })} className={field} />
                <datalist id="monitor-group-options">{groups.map((group) => <option value={group} key={group} />)}</datalist>
              </Field>
              <Field name="Tags" help="Separate up to 12 tags with commas.">
                <input value={options.tags.join(",")} onChange={(event) => configure({ tags: event.target.value.split(",") })} placeholder="production, website" className={field} />
              </Field>
              <Field name="Monitor interval"><select value={values.check_interval} onChange={(event) => update("check_interval", Number(event.target.value))} className={field}>
                {[30, 60, 120, 300, 600, 900, 1800].map((seconds) => <option key={seconds} value={seconds}>{seconds < 60 ? `${seconds} seconds` : `${seconds / 60} min`}</option>)}
              </select></Field>
              <Field name="Location to monitor from" help="Checks run from your NEXWATCH backend."><input readOnly value="Default monitoring server" className={field} /></Field>
            </div>
          </Section>
          <Section title="Notifications & integrations">
            <p className="text-sm text-muted-foreground">Monitor failures appear under Incidents. Email, SMS, voice, push, and integration delivery are unavailable in this workspace.</p>
            <div className="flex flex-wrap gap-3 text-sm font-medium text-primary">
              <Link to="/app/settings?section=notifications" className="hover:underline">Notification settings</Link>
              <Link to="/app/integrations" className="hover:underline">Browse integrations</Link>
            </div>
          </Section>
          <Section title="TLS certificate & domain checks" initialOpen={editing}>
            <label className="flex items-start gap-2 text-sm"><input className="mt-1 accent-primary" type="checkbox" checked={options.check_tls} onChange={(event) => configure({ check_tls: event.target.checked })} />
              <span>Fail HTTPS checks on certificate errors<span className="mt-1 block text-xs text-muted-foreground">Certificate observations are collected for HTTPS monitors.</span></span>
            </label>
            <p className="text-xs text-muted-foreground">TLS and domain expiry reminders require notification delivery. Domain expiry checks also need an RDAP integration.</p>
          </Section>
          <Section title="Advanced request settings" initialOpen={editing || undefined}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="HTTP method"><select value={values.method} onChange={(event) => update("method", event.target.value)} className={field}><option>GET</option><option>HEAD</option></select></Field>
              <Field name="Request timeout"><select value={values.timeout_ms} onChange={(event) => update("timeout_ms", Number(event.target.value))} className={field}>
                {[...new Set([2000, 5000, 10000, 15000, 30000, values.timeout_ms])].sort((a, b) => a - b).map((ms) => <option value={ms} key={ms}>{ms / 1000} sec</option>)}
              </select></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={options.follow_redirects} onChange={(event) => configure({ follow_redirects: event.target.checked })} />Follow redirects on the same origin</label>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Up HTTP status codes</legend>
              <div className="flex flex-wrap gap-4">
                {["2xx", "3xx"].map((range) => <label key={range} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="accent-primary" checked={options.status_groups.includes(range)} onChange={(event) => configure({ status_groups: event.target.checked ? [...options.status_groups, range] : options.status_groups.filter((value) => value !== range) })} />{range}
                </label>)}
              </div>
              {!options.status_groups.length && <Field name="Exact status" help="Used when no status range is selected.">
                <input required type="number" min={100} max={599} value={values.expected_status} onChange={(event) => update("expected_status", Number(event.target.value))} className={field + " max-w-44"} />
              </Field>}
            </fieldset>
            <Field name="Slow response threshold (ms)" help="Optional. Opens a monitor incident when the threshold is exceeded.">
              <input type="number" min={100} max={30000} placeholder="Off" value={options.slow_threshold_ms ?? ""} onChange={(event) => configure({ slow_threshold_ms: event.target.value ? Number(event.target.value) : null })} className={field} />
            </Field>
            <p className="text-xs text-muted-foreground">IP selection uses the monitoring server’s network defaults. Custom authentication, request headers, and request bodies are unavailable.</p>
          </Section>
          <Section title="Metadata" initialOpen={editing}>
            <p className="text-xs text-muted-foreground">Add labels such as service owner or environment. Keep credentials out of metadata.</p>
            {options.metadata.map((entry, index) => <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
              <Field name={`Key ${index + 1}`}><input required maxLength={60} value={entry.key} onChange={(event) => updateMetadata(index, { key: event.target.value })} className={field} /></Field>
              <Field name={`Value ${index + 1}`}><input maxLength={200} value={entry.value} onChange={(event) => updateMetadata(index, { value: event.target.value })} className={field} /></Field>
              <button type="button" aria-label={`Remove metadata field ${index + 1}`} onClick={() => configure({ metadata: options.metadata.filter((_, row) => row !== index) })} className="h-10 rounded-lg px-2 text-muted-foreground hover:bg-secondary"><X className="h-4 w-4" /></button>
            </div>)}
            <button type="button" disabled={options.metadata.length >= 12} onClick={() => configure({ metadata: [...options.metadata, { key: "", value: "" }] })} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-secondary disabled:opacity-50"><Plus className="h-3.5 w-3.5" />Add field</button>
          </Section>
        </div>
        <div className="flex shrink-0 justify-end gap-2 border-t border-border bg-background px-5 py-4 sm:px-6">
          <button type="button" disabled={saving} onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-secondary disabled:opacity-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{saving ? "Saving monitor…" : editing ? "Save monitor" : "Start monitoring"}</button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
