import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { Search, UserPlus, Mail, Shield, UserCheck, UserX, X, Edit, Trash2, Users, Monitor, Lock, RotateCcw } from "lucide-react";
import { toast } from "sonner";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

const teamColors: Record<string, string> = {
  "Infra": "bg-primary/10 text-primary",
  "SEO": "bg-info/10 text-info",
  "Support": "bg-warning/10 text-warning",
  "Onboarding": "bg-purple-500/10 text-purple-400",
};

const UsersPage = () => {
  const { role: currentUserRole, user: loggedInUser, refreshAuth } = useAuth();
  const [search, setSearch] = useState("");
  const [userList, setUserList] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = async () => {
    try {
      setIsLoading(true);
      const token = localStorage.getItem('auth_token');
      const [usersRes, teamsRes] = await Promise.all([
        fetch(`${API_URL}/users`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/teams`, { headers: { 'Authorization': `Bearer ${token}` } })
      ]);

      const usersData = usersRes.ok ? await usersRes.json() : [];
      const teamsData = teamsRes.ok ? await teamsRes.json() : [];

      setUserList(usersData.map((u: any) => ({
        ...u,
        team: teamsData.find((t: any) => String(t.id) === String(u.team_id))?.team_name || "Unknown",
        active: Boolean(u.is_active),
        avatar: (u.full_name || u.name || u.email).charAt(0).toUpperCase()
      })));
      setTeams(teamsData);
    } catch (error) {
      console.error("Critical: Users API failed", error);
      setUserList([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [selectedUserForAccess, setSelectedUserForAccess] = useState<any>(null);
  const [allSites, setAllSites] = useState<any[]>([]);
  const [assignedSiteIds, setAssignedSiteIds] = useState<number[]>([]);
  const [isSavingAccess, setIsSavingAccess] = useState(false);

  const [editingUser, setEditingUser] = useState<any>(null);
  const [newUser, setNewUser] = useState({
    name: "",
    email: "",
    team_id: "",
    role: "user",
    is_active: true
  });

  const filtered = userList.filter(
    (u) =>
      (u.full_name || u.name || "").toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      (u.team || "").toLowerCase().includes(search.toLowerCase())
  );

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = editingUser ? {
        full_name: editingUser.full_name || editingUser.name,
        team_id: editingUser.team_id,
        role: editingUser.role,
        is_active: editingUser.active ? 1 : 0
      } : {
        full_name: newUser.name,
        email: newUser.email,
        team_id: newUser.team_id,
        role: newUser.role,
        is_active: newUser.is_active ? 1 : 0
      };

      const token = localStorage.getItem('auth_token');
      const res = await fetch(editingUser ? `${API_URL}/users/${editingUser.id}` : `${API_URL}/users`, {
        method: editingUser ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        fetchData();
        // If updating own profile, refresh auth context immediately
        if (editingUser?.id === loggedInUser?.id || (!editingUser && newUser.email === loggedInUser?.email)) {
          console.log("Refreshing current user session after profile update");
          refreshAuth();
        }
        setIsModalOpen(false);
        setEditingUser(null);
        setNewUser({ name: "", email: "", team_id: "", role: "user", is_active: true });
      }
    } catch (error) {
      console.error("Save failed:", error);
    }
  };

  const handleDeleteUser = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this user?")) return;
    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/users/${id}`, {
        method: "DELETE",
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) fetchData();
    } catch (error) {
      console.error("Delete failed:", error);
    }
  };

  const toggleUserStatus = async (user: any) => {
    try {
      const updatedStatus = !user.active;
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/users/${user.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ ...user, is_active: updatedStatus ? 1 : 0 })
      });
      if (res.ok) fetchData();
    } catch (error) {
      console.error("Toggle failed:", error);
    }
  };

  const handleReset2FA = async (userId: string) => {
    if (!window.confirm("Are you sure you want to reset 2FA for this user? They will need to re-configure Google Authenticator.")) return;
    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/users/${userId}/2fa/reset`, {
        method: "POST",
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        toast.success("User 2FA has been reset");
        fetchData();
      }
    } catch (error) {
      console.error("Reset 2FA failed:", error);
      toast.error("Failed to reset 2FA");
    }
  };

  const openEditModal = (user: any) => {
    setEditingUser({ ...user, full_name: user.full_name || user.name });
    setIsModalOpen(true);
  };

  const openAccessModal = async (user: any) => {
    setSelectedUserForAccess(user);
    setIsAccessModalOpen(true);
    try {
      const token = localStorage.getItem('auth_token');
      const [sitesRes, assignedRes] = await Promise.all([
        fetch(`${API_URL}/sites`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/users/${user.id}/sites`, { headers: { 'Authorization': `Bearer ${token}` } })
      ]);

      if (sitesRes.ok) setAllSites(await sitesRes.json());
      if (assignedRes.ok) {
        const assigned = await assignedRes.json();
        setAssignedSiteIds(assigned.map((s: any) => s.id));
      }
    } catch (error) {
      console.error("Failed to fetch access data:", error);
    }
  };

  const handleSaveAccess = async () => {
    if (!selectedUserForAccess) return;
    setIsSavingAccess(true);
    try {
      const token = localStorage.getItem('auth_token');
      const res = await fetch(`${API_URL}/users/${selectedUserForAccess.id}/sites`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ site_ids: assignedSiteIds })
      });

      if (res.ok) {
        toast.success(`Access finalized for ${selectedUserForAccess.full_name || selectedUserForAccess.email}`);
        setIsAccessModalOpen(false);
      } else {
        toast.error("Handshake synchronization failed");
      }
    } catch (error) {
      console.error("Failed to save access:", error);
    } finally {
      setIsSavingAccess(false);
    }
  };

  if (currentUserRole !== "admin" && currentUserRole !== "super_admin") {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center">
        <Shield className="w-12 h-12 text-muted-foreground mb-4" />
        <h2 className="text-xl font-bold text-foreground">Access Denied</h2>
        <p className="text-muted-foreground mt-1">Only admins can manage users.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in relative">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Users</h1>
          <p className="text-muted-foreground text-sm mt-1">Manage team members and access</p>
        </div>
        <button
          onClick={() => {
            setEditingUser(null);
            setNewUser({ name: "", email: "", team_id: "", role: "user", is_active: true });
            setIsModalOpen(true);
          }}
          className="gradient-button rounded-xl px-5 py-2.5 flex items-center gap-2 text-sm shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Add User
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search users..."
          className="w-full bg-secondary border border-border rounded-xl py-2.5 pl-11 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
        />
      </div>

      <div className="glass-card overflow-hidden border-border/40 shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border/50 bg-secondary/30">
                <th className="text-left py-5 px-8 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">User Profile</th>
                <th className="text-left py-5 px-8 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Team Unit</th>
                <th className="text-left py-5 px-8 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Network ID</th>
                <th className="text-left py-5 px-8 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">System Role</th>
                <th className="text-left py-5 px-8 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">MFA Status</th>
                <th className="text-left py-5 px-8 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Last Activity</th>
                <th className="text-left py-5 px-8 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                <th className="text-right py-5 px-8 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {isLoading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={5} className="py-6 px-6">
                      <div className="h-8 bg-secondary/50 rounded-lg w-full" />
                    </td>
                  </tr>
                ))
              ) : filtered.map((user) => {
                const teamData = teams.find(t => String(t.id) === String(user.team_id));
                const initials = (user.full_name || user.name || user.email || "?").substring(0, 2).toUpperCase();

                return (
                  <tr key={user.id} className="hover:bg-primary/[0.02] transition-colors group">
                    <td className="py-5 px-8">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-gradient-primary flex items-center justify-center text-primary-foreground font-bold shadow-glow relative overflow-hidden group-hover:scale-110 transition-transform shrink-0">
                          <span className="relative z-10">{initials}</span>
                          <div className="absolute inset-0 bg-white/10" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                            {user.full_name || user.name || "Unnamed User"}
                          </p>
                          <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5 truncate">
                            {user.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-5 px-8">
                      <span className="inline-flex items-center px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-tight bg-primary/5 text-primary border border-primary/20 shadow-sm whitespace-nowrap">
                        {teamData?.team_name || user.team || "HQ"}
                      </span>
                    </td>
                    <td className="py-5 px-8">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <Monitor className="w-3.5 h-3.5 text-primary/60" />
                          <a
                            href={`https://ipchecker.live/IP/growth99/?ip=${user.ip_address || "0.0.0.0"}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-mono text-primary/80 hover:text-primary transition-colors"
                          >
                            {user.ip_address || "0.0.0.0"}
                          </a>
                        </div>
                        {user.country && (
                          <span className="text-[10px] text-muted-foreground italic font-medium">
                            {user.country} {user.city ? `- ${user.city}` : ""}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-5 px-8">
                      <div className="flex items-center gap-2">
                        <div className={`p-1.5 rounded-lg ${user.role === 'super_admin' ? 'bg-purple-500/10 text-purple-400' :
                          user.role === 'admin' ? 'bg-blue-500/10 text-blue-400' :
                            'bg-muted text-muted-foreground'
                          }`}>
                          <Shield className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest">{user.role}</span>
                      </div>
                    </td>
                    <td className="py-5 px-8">
                      {user.two_factor_enabled ? (
                        <div className="flex items-center gap-1.5 text-indigo-400">
                          <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
                          <span className="text-[10px] font-semibold uppercase tracking-widest">Active 2FA</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-muted-foreground/40">
                          <Lock className="w-3 h-3" />
                          <span className="text-[10px] font-bold uppercase tracking-widest whitespace-nowrap">Disabled</span>
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex flex-col">
                        <span className="text-[11px] font-bold text-foreground">
                          {user.last_login ? new Date(user.last_login).toLocaleDateString() : "Never"}
                        </span>
                        <span className="text-[10px] text-muted-foreground font-medium">
                          {user.last_login ? new Date(user.last_login).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "No data"}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 px-6">
                      <button
                        onClick={() => toggleUserStatus(user)}
                        className={`inline-flex items-center gap-2 text-[10px] font-semibold px-3 py-1.5 rounded-xl border transition-all ${user.active || user.is_active
                          ? "bg-success/5 text-success border-success/20 hover:bg-success/10"
                          : "bg-muted text-muted-foreground border-border hover:bg-muted-foreground/10"
                          } active:scale-95`}
                      >
                        <UserCheck className={`w-3.5 h-3.5 ${user.active || user.is_active ? "animate-pulse" : "hidden"}`} />
                        <UserX className={`w-3.5 h-3.5 ${user.active || user.is_active ? "hidden" : ""}`} />
                        {(user.active || user.is_active) ? "AUTHORIZED" : "REVOKED"}
                      </button>
                    </td>
                    <td className="py-4 px-8 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {user.role !== 'super_admin' && (
                          <button
                            onClick={() => openAccessModal(user)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-info/5 hover:bg-info/10 text-info border border-info/10 transition-all hover:scale-105"
                            title="Manage Site Access"
                          >
                            <Monitor className="w-3.5 h-3.5" />
                            <span className="text-[10px] font-bold uppercase">Sites</span>
                          </button>
                        )}
                        <button
                          onClick={() => openEditModal(user)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/5 hover:bg-primary/10 text-primary border border-primary/10 transition-all hover:scale-105"
                          title="Edit User Details"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span className="text-[10px] font-bold uppercase">Edit</span>
                        </button>
                        {user.two_factor_enabled && (
                          <button
                            onClick={() => handleReset2FA(user.id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/5 hover:bg-indigo-500/10 text-indigo-400 border border-indigo-500/10 transition-all hover:scale-105"
                            title="Reset 2FA"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span className="text-[10px] font-bold uppercase">Reset 2FA</span>
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteUser(user.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive/5 hover:bg-destructive/10 text-destructive border border-destructive/10 transition-all hover:scale-105"
                          title="Remove User"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="text-[10px] font-bold uppercase">Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!isLoading && filtered.length === 0 && (
          <div className="p-16 text-center text-muted-foreground animate-fade-in">
            <div className="w-16 h-16 bg-secondary/50 rounded-full flex items-center justify-center mx-auto mb-4">
              <Users className="w-8 h-8 text-muted-foreground/40" />
            </div>
            <p className="text-sm font-medium">No system users found matching "{search}"</p>
          </div>
        )}
      </div>

      {/* Manage Site Access Modal */}
      {isAccessModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="glass-card w-full max-w-lg p-8 shadow-2xl animate-in zoom-in-95 duration-200 border-primary/20">
            <div className="flex items-center justify-between mb-8">
              <div>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-3">
                  <Monitor className="w-6 h-6 text-primary" />
                  Site Access Control
                </h2>
                <p className="text-xs text-muted-foreground mt-1">Assign WordPress environments to <b>{selectedUserForAccess?.full_name || selectedUserForAccess?.email}</b></p>
              </div>
              <button
                onClick={() => setIsAccessModalOpen(false)}
                className="p-2 rounded-xl hover:bg-secondary transition-colors"
              >
                <X className="w-6 h-6 text-muted-foreground" />
              </button>
            </div>

            <div className="space-y-6">
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Filter sites..."
                  className="w-full bg-secondary/50 border border-border rounded-xl py-2.5 pl-11 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                />
              </div>

              <div className="max-h-[350px] overflow-y-auto pr-2 space-y-2 custom-scrollbar">
                {allSites.length > 0 ? allSites.map((site) => (
                  <label
                    key={site.id}
                    className={`flex items-center justify-between p-4 rounded-xl border cursor-pointer transition-all ${assignedSiteIds.includes(site.id)
                      ? "bg-primary/5 border-primary/40 shadow-sm"
                      : "bg-secondary/20 border-border/40 hover:bg-secondary/40"
                      }`}
                  >
                    <div className="flex items-center gap-4">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold ${assignedSiteIds.includes(site.id) ? "bg-primary text-primary-foreground shadow-glow" : "bg-secondary text-muted-foreground"}`}>
                        {site.site_name.charAt(0)}
                      </div>
                      <div>
                        <p className={`text-sm font-bold ${assignedSiteIds.includes(site.id) ? "text-primary" : "text-foreground"}`}>{site.site_name}</p>
                        <p className="text-[10px] font-mono text-muted-foreground">{site.site_url.replace(/^https?:\/\//, '')}</p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={assignedSiteIds.includes(site.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setAssignedSiteIds(prev => [...prev, site.id]);
                        } else {
                          setAssignedSiteIds(prev => prev.filter(id => id !== site.id));
                        }
                      }}
                      className="w-5 h-5 rounded-lg border-primary/20 text-primary focus:ring-primary/50 cursor-pointer"
                    />
                  </label>
                )) : (
                  <p className="text-center py-8 text-muted-foreground italic">No sites available to assign.</p>
                )}
              </div>

              <div className="flex gap-4 pt-4 border-t border-border/50">
                <button
                  type="button"
                  onClick={() => setIsAccessModalOpen(false)}
                  className="flex-1 px-4 py-3 rounded-2xl bg-secondary text-foreground text-xs font-bold uppercase tracking-widest hover:bg-secondary/80 transition-all active:scale-95"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveAccess}
                  disabled={isSavingAccess}
                  className="flex-1 px-4 py-3 rounded-2xl gradient-button text-xs font-bold uppercase tracking-widest shadow-glow active:scale-95 disabled:opacity-50 disabled:animate-pulse"
                >
                  {isSavingAccess ? "Syncing Access..." : "Finalize Assignments"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit User Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="glass-card w-full max-w-md p-6 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold text-foreground">
                {editingUser ? "Edit User" : "Add New User"}
              </h2>
              <button
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingUser(null);
                }}
                className="p-1 rounded-lg hover:bg-secondary transition-colors"
              >
                <X className="w-5 h-5 text-muted-foreground" />
              </button>
            </div>

            <form onSubmit={handleAddUser} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">Full Name</label>
                  <input
                    required
                    type="text"
                    value={editingUser ? (editingUser.full_name || editingUser.name) : newUser.name}
                    onChange={e => editingUser
                      ? setEditingUser({ ...editingUser, full_name: e.target.value })
                      : setNewUser(prev => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="e.g. John Doe"
                    className="w-full bg-secondary border border-border rounded-xl py-2 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">Email</label>
                  <input
                    required
                    disabled={!!editingUser}
                    type="email"
                    value={editingUser ? editingUser.email : newUser.email}
                    onChange={e => editingUser
                      ? null
                      : setNewUser(prev => ({ ...prev, email: e.target.value }))
                    }
                    placeholder="e.g. john@growth99.net"
                    className="w-full bg-secondary border border-border rounded-xl py-2 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">Team</label>
                <select
                  value={editingUser ? editingUser.team_id : newUser.team_id}
                  onChange={e => editingUser
                    ? setEditingUser({ ...editingUser, team_id: e.target.value })
                    : setNewUser(prev => ({ ...prev, team_id: e.target.value }))
                  }
                  className="w-full bg-secondary border border-border rounded-xl py-2 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                >
                  {teams.map(team => (
                    <option key={team.id} value={team.id}>{team.team_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">Role</label>
                <select
                  value={editingUser ? editingUser.role : newUser.role}
                  onChange={e => editingUser
                    ? setEditingUser({ ...editingUser, role: e.target.value })
                    : setNewUser(prev => ({ ...prev, role: e.target.value }))
                  }
                  className="w-full bg-secondary border border-border rounded-xl py-2 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                >
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">Account Status</label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => editingUser
                      ? setEditingUser({ ...editingUser, is_active: !editingUser.is_active, active: !editingUser.active })
                      : setNewUser(prev => ({ ...prev, is_active: !prev.is_active }))
                    }
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-bold transition-all ${(editingUser ? (editingUser.active || editingUser.is_active) : newUser.is_active)
                      ? "bg-success/5 text-success border-success/20"
                      : "bg-destructive/5 text-destructive border-destructive/20"
                      }`}
                  >
                    {(editingUser ? (editingUser.active || editingUser.is_active) : newUser.is_active) ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        AUTHORIZED
                      </>
                    ) : (
                      <>
                        <UserX className="w-3.5 h-3.5" />
                        REVOKED
                      </>
                    )}
                  </button>
                  <p className="text-[10px] text-muted-foreground italic">
                    Click to toggle system access for this user.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingUser(null);
                  }}
                  className="flex-1 px-4 py-2 rounded-xl bg-secondary text-foreground text-sm font-medium hover:bg-secondary/80 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 rounded-xl gradient-button text-sm font-medium"
                >
                  {editingUser ? "Save Changes" : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default UsersPage;
