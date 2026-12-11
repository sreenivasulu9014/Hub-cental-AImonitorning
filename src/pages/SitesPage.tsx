import { useState, useEffect } from "react";
import { teams } from "@/lib/mock-data";
import { useAuth } from "@/lib/auth-context";
import { Search, Plus, ExternalLink, Globe, Server, Power, X, Edit, Trash2, Zap, ShieldCheck, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { storage } from "@/lib/storage-utils";

import { sites as mockSites, teams as mockTeams } from "@/lib/mock-data";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

const SitesPage = () => {
  const { user, teamName, role, recordMagicLogin, loginLogs } = useAuth();
  const [search, setSearch] = useState("");
  const [siteList, setSiteList] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Calculate risk score for a site based on login logs
  const calculateSiteRisk = (siteUrl: string) => {
    const siteLogs = loginLogs.filter(l => l.site_url && l.site_url.includes(siteUrl.replace(/^https?:\/\//, '').split('/')[0]));
    if (siteLogs.length === 0) return 0;

    const failures = siteLogs.filter(l => l.status === 'failed').length;
    const suspicious = siteLogs.filter(l => l.status === 'suspicious').length;

    // Scale: Failure = 15pts, Suspicious = 30pts, capped at 100
    return Math.min(100, (failures * 15) + (suspicious * 30));
  };

  const fetchSitesData = async () => {
    try {
      setIsLoading(true);
      const token = localStorage.getItem('auth_token');
      const [sitesRes, teamsRes] = await Promise.all([
        fetch(`${API_URL}/sites`, {
          cache: 'no-store',
          headers: { 'Authorization': `Bearer ${token}` }
        }),
        fetch(`${API_URL}/teams`, {
          cache: 'no-store',
          headers: { 'Authorization': `Bearer ${token}` }
        })
      ]);

      if (!sitesRes.ok || !teamsRes.ok) throw new Error("Failed to fetch data");

      const sitesData = await sitesRes.json();
      const teamsData = await teamsRes.json();

      setSiteList(sitesData.map((s: any) => ({
        ...s,
        active: s.status === 'active',
        server: s.server_name || s.server || 'Production'
      })));
      setTeams(teamsData);
    } catch (error) {
      console.error("Critical: Sites API failed", error);
      setSiteList([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSitesData();
  }, []);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<any>(null);
  const [newSite, setNewSite] = useState({
    site_name: "",
    site_url: "",
    server: "Production",
    ip_address: "0.0.0.0",
    country: "Global",
    active: true,
    team_id: "",
  });

  const handleAddSite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingSite) {
        const token = localStorage.getItem('auth_token');
        const res = await fetch(`${API_URL}/sites/${editingSite.id}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({
            ...editingSite,
            site_name: editingSite.site_name,
            site_url: editingSite.site_url,
            server_name: editingSite.server,
            status: editingSite.active ? 'active' : 'inactive',
            team_ids: [Number(editingSite.team_id || (editingSite.team_ids && editingSite.team_ids[0]) || 1)]
          })
        });
        if (res.ok) {
          toast.success("Site configuration synchronized");
          fetchSitesData();
          setEditingSite(null);
        } else {
          const err = await res.json();
          toast.error(`Sync failed: ${err.error || 'Unknown error'}`);
        }
      } else {
        const siteToSave = {
          site_name: newSite.site_name,
          site_url: newSite.site_url,
          server_name: newSite.server,
          ip_address: newSite.ip_address,
          country: newSite.country,
          status: newSite.active ? 'active' : 'inactive',
          team_ids: [Number(newSite.team_id)]
        };
        const token = localStorage.getItem('auth_token');
        const res = await fetch(`${API_URL}/sites`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify(siteToSave)
        });
        if (res.ok) {
          toast.success("New site added to Identity Hub");
          fetchSitesData();
          setNewSite({ site_name: "", site_url: "", server: "Production", ip_address: "0.0.0.0", country: "Global", active: true, team_id: "" });
          setIsModalOpen(false);
        } else {
          const err = await res.json();
          toast.error(`Addition failed: ${err.error || 'Verification error'}`);
          // Keep modal open so user can fix and retry
        }
      }
    } catch (error) {
      console.error("Critical: Save failed", error);
      toast.error("Network or server connection failure");
    }
  };

  const handleDeleteSite = async (id: string) => {
    if (!window.confirm("Delete this site permanently?")) return;
    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/sites/${id}`, {
        method: "DELETE",
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) fetchSitesData();
    } catch (error) {
      console.error("Delete failed:", error);
    }
  };

  const toggleSiteStatus = async (site: any) => {
    // Optimistically update the UI for instant feedback
    const originalStatus = site.active;
    const newActiveState = !originalStatus;

    setSiteList(prev => prev.map(s =>
      s.id === site.id ? { ...s, active: newActiveState } : s
    ));

    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/sites/${site.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          id: site.id,
          active: newActiveState,
          status: newActiveState ? 'active' : 'inactive' // Send both forms for maximum backend compatibility
        })
      });

      if (res.ok) {
        toast.success(`Identity Hub ${newActiveState ? 'Enabled' : 'Disabled'} for ${site.site_name}`);
        // Refresh silently in background to ensure sync
        fetchSitesData();
      } else {
        const errorData = await res.json();
        throw new Error(errorData.error || "Failed to sync status");
      }
    } catch (error: any) {
      console.error("Status toggle failed:", error);
      toast.error(`Sync failed: ${error.message}`);
      // Revert optimistic update on failure
      setSiteList(prev => prev.map(s =>
        s.id === site.id ? { ...s, active: originalStatus } : s
      ));
    }
  };

  const openEditModal = (site: any) => {
    setEditingSite({
      ...site,
      team_id: site.team_id || (site.team_ids && site.team_ids[0]) || "1"
    });
    setIsModalOpen(true);
  };

  const filteredSites = siteList.filter(
    (s: any) =>
      s.site_name.toLowerCase().includes(search.toLowerCase()) ||
      s.site_url.toLowerCase().includes(search.toLowerCase())
  );

  const handleOpenWpAdmin = async (site: any) => {
    const { site_url: url, id: siteId } = site;
    try {
      if (!user?.email) throw new Error("User email missing for auth");

      toast.loading("Securing handshake...", { id: "sso-toast" });

      // 1. Request signed JWT from backend
      const authToken = localStorage.getItem('auth_token');
      const ssoResponse = await fetch(`${API_URL}/auth/sso/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${authToken}`
        },
        body: JSON.stringify({ site_id: siteId })
      });

      if (!ssoResponse.ok) {
        const errorData = await ssoResponse.json();
        throw new Error(errorData.error || "SSO generation failed");
      }

      const { token } = await ssoResponse.json();

      // Ensure we have a clean base URL with protocol
      let siteUrl = url.trim();

      // Auto-fix common issues: no protocol, double slashes, etc.
      if (!siteUrl.startsWith('http')) {
        siteUrl = `https://${siteUrl}`;
      }

      const baseUrl = siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`;
      const authEndpoint = "wp-login.php";
      const targetPage = "about.php";

      // We only pass the secure JWT now. hub_token is kept for legacy but uses the same JWT.
      const finalUrl = `${baseUrl}${authEndpoint}?growth99_token=${token}&hub_token=${token}&redirect_to=${encodeURIComponent(targetPage)}`;

      window.open(finalUrl, '_blank');
      toast.success("Identity verified! Redirecting to Console...", { id: "sso-toast" });

      // 3. Record log (Heartbeat)
      recordMagicLogin(siteId, siteUrl, teamName);

      if (url.includes('gowithweb.in')) {
        toast.info("Tip: If login fails, check if the site requires 'www.' prefix.", { duration: 6000 });
      }
    } catch (error: any) {
      console.error("Magic login failed:", error);
      toast.error("Could not generate secure session");
      // Fallback to normal admin link
      const adminUrl = url.endsWith('/') ? `${url}wp-admin` : `${url}/wp-admin`;
      window.open(adminUrl.startsWith('http') ? adminUrl : `https://${adminUrl}`, '_blank');
    }
  };

  const isEditor = role === "admin" || role === "super_admin";

  return (
    <div className="space-y-6 animate-fade-in relative">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">All Sites</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage and access WordPress sites
          </p>
        </div>
        {isEditor && (
          <button
            onClick={() => {
              setEditingSite(null);
              setNewSite({ site_name: "", site_url: "", server: "Production", ip_address: "0.0.0.0", country: "Global", active: true, team_id: "" });
              setIsModalOpen(true);
            }}
            className="gradient-button rounded-xl px-5 py-2.5 flex items-center gap-2 text-sm shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add New Site
          </button>
        )}
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search sites..."
          className="w-full bg-secondary border border-border rounded-xl py-2.5 pl-11 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
        />
      </div>

      {/* Sites Table */}
      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5 bg-sidebar/40 backdrop-blur-md sticky top-0 z-20">
                <th className="text-left py-6 px-8 text-[11px] font-bold text-primary/80 uppercase tracking-[0.2em]">Asset Profile</th>
                <th className="text-left py-6 px-6 text-[11px] font-bold text-muted-foreground/60 uppercase tracking-[0.2em]">Network ID</th>
                <th className="text-left py-6 px-6 text-[11px] font-bold text-muted-foreground/60 uppercase tracking-[0.2em]">Region</th>
                <th className="text-left py-6 px-6 text-[11px] font-bold text-muted-foreground/60 uppercase tracking-[0.2em]">Security Health</th>
                <th className="text-right py-6 px-6 text-[11px] font-bold text-muted-foreground/60 uppercase tracking-[0.2em]">Console Action</th>
                <th className="text-right py-6 px-8 text-[11px] font-bold text-muted-foreground/60 uppercase tracking-[0.2em]">Identity Hub</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/20">
              {isLoading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={6} className="py-8 px-8">
                      <div className="h-10 bg-secondary/30 rounded-2xl w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredSites.map((site) => {
                const riskScore = calculateSiteRisk(site.site_url);
                return (
                  <tr
                    key={site.id}
                    className="hover:bg-primary/[0.03] transition-all group duration-300"
                  >
                    <td className="py-6 px-8">
                      <div className="flex items-center gap-5">
                        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-primary/10 to-transparent border border-primary/20 flex items-center justify-center text-primary relative group-hover:scale-110 transition-transform shadow-inner">
                          <Globe className="w-5 h-5" />
                          {riskScore > 50 && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-destructive rounded-full border-2 border-background animate-pulse shadow-glow" />
                          )}
                        </div>
                        <div className="flex flex-col">
                          <span className="text-base font-semibold text-foreground group-hover:text-primary transition-colors leading-tight">{site.site_name}</span>
                          <span className="text-[10px] text-muted-foreground font-medium uppercase mt-1">Growth99 Managed</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-6 px-6">
                      <div className="flex flex-col gap-1.5">
                        <span className="text-sm text-foreground font-semibold font-mono bg-secondary/40 px-3 py-1 rounded-xl w-fit border border-border/50">
                          {site.site_url.replace(/^https?:\/\//, '')}
                        </span>
                        <div className="flex items-center gap-4 pl-1">
                          <span className="text-[10px] text-primary/60 font-semibold flex items-center gap-1.5 uppercase">
                            <Zap className="w-3.5 h-3.5" />
                            {site.ip_address || "0.0.0.0"}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-6 px-6">
                      <span className={`inline-flex items-center gap-2 text-[10px] font-semibold px-3 py-1.5 rounded-xl uppercase tracking-wider ${site.server?.toLowerCase() === 'production'
                        ? "bg-destructive/10 text-destructive border border-destructive/20"
                        : "bg-info/10 text-info border border-info/20"
                        }`}>
                        <Globe className="w-3.5 h-3.5" />
                        {site.country || "Global"}
                      </span>
                    </td>
                    <td className="py-6 px-6">
                      <div className="flex flex-col gap-2 min-w-[140px]">
                        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-tight">
                          <span className={riskScore > 70 ? "text-destructive" : riskScore > 30 ? "text-warning" : "text-success"}>
                            {riskScore > 70 ? "Critical" : riskScore > 30 ? "Warning" : "Secure"}
                          </span>
                          <span className="text-muted-foreground font-medium">{riskScore}% Risk</span>
                        </div>
                        <div className="h-2 w-full bg-secondary rounded-full overflow-hidden border border-border/50 shadow-inner">
                          <div
                            className={`h-full transition-all duration-1000 ${riskScore > 70 ? "bg-destructive shadow-glow" : riskScore > 30 ? "bg-warning" : "bg-success"}`}
                            style={{ width: `${riskScore}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-6 px-6 text-right">
                      <div className="flex items-center justify-end gap-4">
                        {isEditor && (
                          <button
                            onClick={() => openEditModal(site)}
                            className="w-10 h-10 rounded-xl bg-secondary/50 border border-border/50 text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary/5 transition-all flex items-center justify-center shrink-0"
                            title="Site Settings"
                          >
                            <Edit className="w-4.5 h-4.5" />
                          </button>
                        )}
                        <button
                          onClick={() => handleOpenWpAdmin(site)}
                          disabled={!site.active}
                          className="h-10 px-6 rounded-xl bg-primary text-white text-[11px] font-bold uppercase tracking-[0.1em] hover:brightness-110 disabled:opacity-20 disabled:grayscale transition-all hover:translate-x-1 active:scale-95 group shadow-glow flex items-center gap-2.5"
                        >
                          <Zap className="w-4 h-4" />
                          <span>Console</span>
                          <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </button>
                      </div>
                    </td>
                    <td className="py-6 px-8 text-right">
                      <div className="flex items-center justify-end gap-3">
                        <button
                          onClick={() => isEditor && toggleSiteStatus(site)}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:ring-offset-2 focus:ring-offset-background ${site.active ? 'bg-success' : 'bg-muted-foreground/20'} ${!isEditor ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:scale-105'}`}
                        >
                          <span
                            className={`${site.active ? 'translate-x-6' : 'translate-x-1'} inline-block h-4 w-4 transform rounded-full bg-white transition-transform duration-300 shadow-sm`}
                          />
                        </button>
                        <span className={`text-[10px] font-bold uppercase tracking-widest ${site.active ? 'text-success' : 'text-muted-foreground'} min-w-[32px]`}>
                          {site.active ? 'Live' : 'Off'}
                        </span>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!isLoading && filteredSites.length === 0 && (
          <div className="p-12 text-center text-muted-foreground text-sm">
            No sites found matching "{search}"
          </div>
        )}
      </div>

      {/* Add/Edit Site Modal */}
      {
        isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="glass-card w-full max-w-md p-6 shadow-2xl animate-in zoom-in-95 duration-200">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-foreground flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center">
                    <Zap className="w-5 h-5 text-primary" />
                  </div>
                  {editingSite ? "Override Configuration" : "Initialize New Asset"}
                </h2>
                <button
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingSite(null);
                  }}
                  className="p-2 rounded-xl hover:bg-white/5 transition-all"
                >
                  <X className="w-5 h-5 text-muted-foreground" />
                </button>
              </div>

              <form onSubmit={handleAddSite} className="space-y-6">
                <div>
                  <label className="block text-[10px] font-bold text-primary/60 uppercase tracking-widest mb-2">Asset Identity</label>
                  <input
                    required
                    type="text"
                    value={editingSite ? editingSite.site_name : newSite.site_name}
                    onChange={e => editingSite
                      ? setEditingSite({ ...editingSite, site_name: e.target.value })
                      : setNewSite(prev => ({ ...prev, site_name: e.target.value }))
                    }
                    placeholder="e.g. CORE PRODUCTION HUB"
                    className="w-full bg-secondary/30 border border-white/10 rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/50 transition-all font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-primary/60 uppercase tracking-widest mb-2">Network Endpoint</label>
                  <input
                    required
                    type="text"
                    value={editingSite ? editingSite.site_url : newSite.site_url}
                    onChange={e => editingSite
                      ? setEditingSite({ ...editingSite, site_url: e.target.value })
                      : setNewSite(prev => ({ ...prev, site_url: e.target.value }))
                    }
                    placeholder="e.g. blog.growth99.net"
                    className="w-full bg-secondary/30 border border-white/10 rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/50 transition-all font-medium"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-primary/60 uppercase tracking-widest mb-2">Environment</label>
                    <select
                      value={editingSite ? editingSite.server : newSite.server}
                      onChange={e => editingSite
                        ? setEditingSite({ ...editingSite, server: e.target.value })
                        : setNewSite(prev => ({ ...prev, server: e.target.value }))
                      }
                      className="w-full bg-secondary/30 border border-white/10 rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/50 transition-all font-medium appearance-none"
                    >
                      <option className="bg-neutral-900">Production</option>
                      <option className="bg-neutral-900">Staging</option>
                      <option className="bg-neutral-900">Development</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-primary/60 uppercase tracking-widest mb-2">IP Allocation</label>
                    <input
                      type="text"
                      value={editingSite ? editingSite.ip_address : newSite.ip_address}
                      onChange={e => editingSite
                        ? setEditingSite({ ...editingSite, ip_address: e.target.value })
                        : setNewSite(prev => ({ ...prev, ip_address: e.target.value }))
                      }
                      placeholder="0.0.0.0"
                      className="w-full bg-secondary/30 border border-white/10 rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/50 transition-all font-medium"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-primary/60 uppercase tracking-widest mb-2">Regional Metadata</label>
                  <input
                    type="text"
                    value={editingSite ? editingSite.country : newSite.country}
                    onChange={e => editingSite
                      ? setEditingSite({ ...editingSite, country: e.target.value })
                      : setNewSite(prev => ({ ...prev, country: e.target.value }))
                    }
                    placeholder="e.g. USA, UK, INDIA"
                    className="w-full bg-secondary/30 border border-white/10 rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/50 transition-all font-medium"
                  />
                </div>
                <div className="flex items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    id="site-active"
                    checked={editingSite ? editingSite.active : newSite.active}
                    onChange={e => editingSite
                      ? setEditingSite({ ...editingSite, active: e.target.checked })
                      : setNewSite(prev => ({ ...prev, active: e.target.checked }))
                    }
                    className="w-4 h-4 rounded border-border text-primary focus:ring-primary/50 bg-secondary"
                  />
                  <label htmlFor="site-active" className="text-sm font-medium text-foreground">Active Status</label>
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setIsModalOpen(false);
                      setEditingSite(null);
                    }}
                    className="flex-1 px-4 py-2 rounded-xl bg-secondary text-foreground text-sm font-medium hover:bg-secondary/80 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 px-4 py-2 rounded-xl gradient-button text-sm font-medium"
                  >
                    {editingSite ? "Save Changes" : "Add Site"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )
      }
    </div >
  );
};

export default SitesPage;
