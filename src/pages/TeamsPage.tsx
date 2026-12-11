import { useState, useEffect } from "react";
import { Globe, Users, Mail, Plus, X, Edit, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

const TeamsPage = () => {
  const { role } = useAuth();
  const [teams, setTeams] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<any>(null);
  const [newTeam, setNewTeam] = useState({
    team_name: "",
    wp_account_email: "",
    wp_account_username: "",
    color_code: "#6366f1",
    description: ""
  });

  const fetchData = async () => {
    try {
      setIsLoading(true);
      const token = localStorage.getItem('auth_token');
      const [teamsRes, usersRes, sitesRes] = await Promise.all([
        fetch(`${API_URL}/teams`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/users`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/sites`, { headers: { 'Authorization': `Bearer ${token}` } })
      ]);

      if (!teamsRes.ok) throw new Error("API Connection Failed");

      const teamsData = await teamsRes.json();
      const usersData = await usersRes.json();
      const sitesData = await sitesRes.json();

      setTeams(teamsData.map((t: any) => ({
        ...t,
        name: t.team_name,
        wp_email: t.wp_account_email,
        sites: sitesData.filter((s: any) => String(s.team_id) === String(t.id) || (s.team_ids && s.team_ids.includes(t.id))).length,
        members: usersData.filter((u: any) => String(u.team_id) === String(t.id)).map((u: any) => u.full_name || u.name || u.email),
        color: t.color_code
      })));
    } catch (error) {
      console.error("Critical: Teams API failed", error);
      setTeams([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const teamData = editingTeam || newTeam;
      const url = editingTeam ? `${API_URL}/teams/${editingTeam.id}` : `${API_URL}/teams`;
      const method = editingTeam ? "PUT" : "POST";

      const token = localStorage.getItem('auth_token');
      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(teamData)
      });

      if (res.ok) {
        toast.success(`Team ${editingTeam ? "updated" : "created"} successfully`);
        fetchData();
        setIsModalOpen(false);
        setEditingTeam(null);
        setNewTeam({
          team_name: "",
          wp_account_email: "",
          wp_account_username: "",
          color_code: "#6366f1",
          description: ""
        });
      } else {
        throw new Error("Failed to save team");
      }
    } catch (error) {
      toast.error("Operation failed");
    }
  };

  const handleDeleteTeam = async (id: number) => {
    if (!window.confirm("Are you sure? This will affect users and sites linked to this team.")) return;
    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/teams/${id}`, {
        method: "DELETE",
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        toast.success("Team deleted");
        fetchData();
      }
    } catch (error) {
      toast.error("Delete failed");
    }
  };

  if (role !== "admin" && role !== "super_admin") {
    return (
      <div className="p-12 text-center text-foreground">
        <h2 className="text-xl font-bold">Access Denied</h2>
        <p className="text-muted-foreground">Only admins can view team management.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in relative">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Teams</h1>
          <p className="text-muted-foreground text-sm mt-1">Manage organizational units</p>
        </div>
        <button
          onClick={() => {
            setEditingTeam(null);
            setIsModalOpen(true);
          }}
          className="gradient-button rounded-xl px-5 py-2.5 flex items-center gap-2 text-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add New Team
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pb-12">
        {isLoading ? (
          [...Array(4)].map((_, i) => (
            <div key={i} className="glass-card p-6 animate-pulse">
              <div className="h-6 bg-secondary/50 rounded w-1/3 mb-4" />
              <div className="h-4 bg-secondary/50 rounded w-2/3 mb-8" />
              <div className="h-12 bg-secondary/50 rounded w-full" />
            </div>
          ))
        ) : teams.map((team) => (
          <div key={team.id}
            className="glass-card-hover p-8 border-l-4 transition-all hover:-translate-y-1 relative overflow-hidden group"
            style={{ borderLeftColor: team.color || 'var(--primary)' }}
          >
            <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-3xl group-hover:bg-primary/10 transition-colors" />

            <div className="flex justify-between items-start mb-8 relative z-10">
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-foreground group-hover:text-primary transition-colors">
                  {team.name}
                </h3>
                <p className="text-[11px] text-muted-foreground flex items-center gap-2 font-medium uppercase tracking-wider">
                  <Mail className="w-3.5 h-3.5 text-primary/60" />
                  {team.wp_email || "no-email@hub.core"}
                </p>
              </div>
              <div className="flex items-center gap-2 bg-primary/10 text-primary font-bold px-4 py-2 rounded-xl border border-primary/20 shadow-glow/10">
                <Globe className="w-4 h-4 animate-spin-slow" />
                <span className="text-lg">{team.sites}</span>
              </div>
            </div>

            <div className="space-y-4 relative z-10">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Personnel Fleet</span>
                <span className="flex items-center gap-2 bg-secondary/50 px-2.5 py-1 rounded-lg border border-border/50">
                  <Users className="w-3.5 h-3.5 text-primary" />
                  <span className="text-xs font-semibold">{team.members.length}</span>
                </span>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {team.members.map((member: string, i: number) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 bg-background/50 hover:bg-primary/5 text-foreground px-3 py-1.5 rounded-xl text-[11px] font-bold border border-border/50 hover:border-primary/20 transition-all hover:scale-105"
                  >
                    <div className="w-1.5 h-1.5 rounded-full bg-primary/40" />
                    {member}
                  </div>
                ))}
                {team.members.length === 0 && (
                  <div className="text-[11px] text-muted-foreground italic bg-secondary/30 w-full p-4 rounded-xl border border-dashed border-border text-center font-bold">
                    UNITS DEPLOYMENT PENDING
                  </div>
                )}
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-border/50 flex justify-between items-center opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest">ID: {team.id}</span>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setEditingTeam(team);
                    setIsModalOpen(true);
                  }}
                  className="p-2 hover:bg-primary/10 text-primary rounded-lg transition-colors"
                >
                  <Edit className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDeleteTeam(team.id)}
                  className="p-2 hover:bg-destructive/10 text-destructive rounded-lg transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="glass-card w-full max-w-md p-6 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold text-foreground">
                {editingTeam ? "Edit Team Configuration" : "Deploy New Organizational Unit"}
              </h2>
              <button
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingTeam(null);
                }}
                className="p-1 rounded-lg hover:bg-secondary transition-colors"
              >
                <X className="w-5 h-5 text-muted-foreground" />
              </button>
            </div>

            <form onSubmit={handleSaveTeam} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">Team Name</label>
                <input
                  required
                  type="text"
                  value={editingTeam ? editingTeam.team_name : newTeam.team_name}
                  onChange={e => editingTeam
                    ? setEditingTeam({ ...editingTeam, team_name: e.target.value })
                    : setNewTeam(prev => ({ ...prev, team_name: e.target.value }))
                  }
                  placeholder="e.g. SEO, Infra"
                  className="w-full bg-secondary border border-border rounded-xl py-2 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">WP Email</label>
                  <input
                    required
                    type="email"
                    value={editingTeam ? editingTeam.wp_account_email : newTeam.wp_account_email}
                    onChange={e => editingTeam
                      ? setEditingTeam({ ...editingTeam, wp_account_email: e.target.value })
                      : setNewTeam(prev => ({ ...prev, wp_account_email: e.target.value }))
                    }
                    placeholder="email@growth99.net"
                    className="w-full bg-secondary border border-border rounded-xl py-2 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">WP Username</label>
                  <input
                    required
                    type="text"
                    value={editingTeam ? editingTeam.wp_account_username : newTeam.wp_account_username}
                    onChange={e => editingTeam
                      ? setEditingTeam({ ...editingTeam, wp_account_username: e.target.value })
                      : setNewTeam(prev => ({ ...prev, wp_account_username: e.target.value }))
                    }
                    placeholder="admin_username"
                    className="w-full bg-secondary border border-border rounded-xl py-2 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">Identity Color</label>
                <div className="flex gap-3">
                  <input
                    type="color"
                    value={editingTeam ? editingTeam.color_code : newTeam.color_code}
                    onChange={e => editingTeam
                      ? setEditingTeam({ ...editingTeam, color_code: e.target.value })
                      : setNewTeam(prev => ({ ...prev, color_code: e.target.value }))
                    }
                    className="w-12 h-10 bg-secondary border border-border rounded-xl p-1 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={editingTeam ? editingTeam.color_code : newTeam.color_code}
                    readOnly
                    className="flex-1 bg-secondary border border-border rounded-xl py-2 px-4 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 px-4 py-2 rounded-xl bg-secondary text-foreground text-sm font-medium hover:bg-secondary/80 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 rounded-xl gradient-button text-sm font-medium"
                >
                  {editingTeam ? "Update Unit" : "Deploy Unit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamsPage;
