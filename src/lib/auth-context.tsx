import React, { createContext, useContext, useState, ReactNode, useEffect } from "react";
import { User, LoginLog, mockUsers, initialLoginLogs, teams as mockTeams } from "@/lib/mock-data";
import { toast } from "sonner";

interface AuthContextType {
  isAuthenticated: boolean;
  authReady: boolean;
  user: User | null;
  teamName: string;
  role: "super_admin" | "admin" | "user" | "readonly";
  loginLogs: LoginLog[];
  login: (email: string, otp: string, fullName?: string) => Promise<{ success: boolean }>;
  loginWithGoogle: (credential: string) => Promise<void>;
  verify2FA: (email: string, token: string) => Promise<boolean>;
  logout: () => void;
  refreshAuth: () => Promise<void>;
  recordMagicLogin: (siteId: number, siteUrl: string, teamName: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [logs, setLogs] = useState<LoginLog[]>(initialLoginLogs);
  const [dbTeams, setDbTeams] = useState<any[]>(mockTeams);

  const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:3001/api";

  useEffect(() => {
    const checkSession = async () => {
      const token = localStorage.getItem('auth_token');
      if (token) {
        try {
          const res = await fetch(`${API_URL}/auth/me`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            const { user: userData } = await res.json();
            setUser({
              id: userData.id,
              email: userData.email,
              name: userData.name,
              role: userData.role,
              team_id: userData.team_id,
              active: Boolean(userData.is_active)
            } as any);
            setIsAuthenticated(true);
          } else {
            localStorage.removeItem('auth_token');
          }
        } catch (error) {
          console.error("Session recovery failed:", error);
        }
      }
    };

    const fetchData = async () => {
      const token = localStorage.getItem('auth_token');
      if (!token) return;

      try {
        const [logsRes, teamsRes] = await Promise.all([
          fetch(`${API_URL}/logs`, { headers: { 'Authorization': `Bearer ${token}` } }),
          fetch(`${API_URL}/teams`, { headers: { 'Authorization': `Bearer ${token}` } })
        ]).catch(() => [null, null]);

        if (logsRes && logsRes.ok) {
          const fetchedLogs = await logsRes.json();
          setLogs(fetchedLogs.length > 0 ? fetchedLogs : initialLoginLogs);
        } else {
          setLogs(initialLoginLogs);
        }

        if (teamsRes && teamsRes.ok) {
          const fetchedTeams = await teamsRes.json();
          setDbTeams(fetchedTeams.length > 0 ? fetchedTeams : mockTeams);
        } else {
          setDbTeams(mockTeams);
        }
      } catch (error) {
        console.warn("Backend unreachable. Using mock data fallback.");
        setLogs(initialLoginLogs);
        setDbTeams(mockTeams);
      }
    };

    checkSession().finally(() => setAuthReady(true));
    fetchData();
  }, []);

  // Inactivity Timeout Logic (15 minutes)
  useEffect(() => {
    let timeout: NodeJS.Timeout;

    const resetTimer = () => {
      if (timeout) clearTimeout(timeout);
      if (isAuthenticated) {
        timeout = setTimeout(() => {
          logout();
          toast.error("Session expired due to inactivity", {
            description: "You have been logged out after 15 minutes of idle time."
          });
        }, 15 * 60 * 1000); // 15 minutes
      }
    };

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    if (isAuthenticated) {
      events.forEach(event => window.addEventListener(event, resetTimer));
      resetTimer();
    }

    return () => {
      if (timeout) clearTimeout(timeout);
      events.forEach(event => window.removeEventListener(event, resetTimer));
    };
  }, [isAuthenticated]);

  const teamName = user && dbTeams.length > 0
    ? dbTeams.find((t) => String(t.id) === String(user.team_id))?.team_name || "Unknown"
    : "";

  const role = user?.role || "user";

  const saveAuthenticatedUser = (token: string, userData: any) => {
    localStorage.setItem('auth_token', token);
    setUser({
      id: userData.id,
      email: userData.email,
      name: userData.name,
      role: userData.role,
      team_id: userData.team_id,
      active: Boolean(userData.is_active)
    } as any);
    setIsAuthenticated(true);
  };

  const login = async (email: string, otp: string, fullName?: string): Promise<{ success: boolean }> => {
    try {
      // Step 1: Verify OTP against Backend
      const verifyRes = await fetch(`${API_URL}/auth/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp, full_name: fullName })
      });

      if (!verifyRes.ok) {
        const errData = await verifyRes.json();
        throw new Error(errData.error || "Invalid OTP or Database error");
      }

      const data = await verifyRes.json();

      const { token, user: userData } = data;
      saveAuthenticatedUser(token, userData);
      toast.success("You are signed in to NEXWATCH.");
      return { success: true };
    } catch (error: any) {
      console.error("Auth Failure:", error);
      const message = error.message === "Failed to fetch"
        ? "Cannot reach backend server. Please ensure 'npm run dev' is running in the backend folder."
        : (error.message || "Database connection failed");

      toast.error(message);
      setIsAuthenticated(false);
      setUser(null);
      return { success: false };
    }
  };

  const loginWithGoogle = async (credential: string): Promise<void> => {
    const response = await fetch(`${API_URL}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Google sign-in failed.");
    saveAuthenticatedUser(data.token, data.user);
    toast.success("You are signed in to NEXWATCH.");
  };

  const verify2FA = async (email: string, token: string): Promise<boolean> => {
    try {
      const res = await fetch(`${API_URL}/auth/2fa/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token })
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Authenticator code not accepted");
      }

      const { token: authToken, user: userData } = await res.json();
      localStorage.setItem('auth_token', authToken);
      setUser({
        id: userData.id,
        email: userData.email,
        name: userData.name,
        role: userData.role,
        team_id: userData.team_id,
        active: Boolean(userData.is_active)
      } as any);
      setIsAuthenticated(true);
      toast.success("Account Secured. Welcome back!");
      return true;
    } catch (error: any) {
      toast.error(error.message);
      return false;
    }
  };

  const refreshAuth = async () => {
    try {
      const token = localStorage.getItem('auth_token');
      if (!token) return;

      const res = await fetch(`${API_URL}/auth/me`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.ok) {
        const { user: userData } = await res.json();
        setUser({
          id: userData.id,
          email: userData.email,
          name: userData.name,
          role: userData.role,
          team_id: userData.team_id,
          active: Boolean(userData.is_active)
        } as any);
      } else if (res.status === 401) {
        logout();
      }
    } catch (e) {
      console.error("Auth refresh failed", e);
    }
  };

  const logout = () => {
    localStorage.removeItem('auth_token');
    setUser(null);
    setIsAuthenticated(false);
  };

  const recordMagicLogin = async (siteId: number, siteUrl: string, teamName: string) => {
    if (!user) return;

    let clientIp = "127.0.0.1";
    try {
      const ipRes = await fetch("https://api.ipify.org?format=json");
      if (ipRes.ok) {
        const data = await ipRes.json();
        clientIp = data.ip;
      }
    } catch (e) {
      console.warn("Failed to fetch public IP, falling back to backend detection");
      clientIp = ""; // Let backend decide
    }

    const teamMetadata = dbTeams.find(t => String(t.id) === String(user.team_id));
    const finalTeamName = teamMetadata?.team_name || teamName || "Unknown";

    const newLog: Partial<LoginLog> = {
      user_email: user.email,
      team: finalTeamName,
      site_url: siteUrl,
      status: "success",
      login_time: new Date().toISOString(),
      ip_address: clientIp || "0.0.0.0",
      city: user.city || "Remote",
      country: user.country || "Global",
      device: "Chrome / Windows",
      risk_score: 0
    };

    try {
      const response = await fetch(`${API_URL}/logs/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${localStorage.getItem('auth_token')}`
        },
        body: JSON.stringify({
          ...newLog,
          ip_address: clientIp,
          site_id: siteId,
          team_name: finalTeamName
        })
      });

      if (response.ok) {
        // Update local state for "live" feel
        setLogs(prev => [{ ...newLog, id: String(Date.now()) } as LoginLog, ...prev]);
      }
    } catch (error) {
      console.error("Failed to record magic login:", error);
    }
  };

  return (
    <AuthContext.Provider value={{
      isAuthenticated,
      authReady,
      user,
      teamName,
      role,
      loginLogs: logs,
      login,
      loginWithGoogle,
      verify2FA,
      logout,
      refreshAuth,
      recordMagicLogin
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
