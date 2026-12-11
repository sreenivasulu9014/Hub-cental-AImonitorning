export interface User {
  id: string;
  email: string;
  name: string;
  team_id: string;
  role: "super_admin" | "admin" | "user" | "readonly";
  is_active: boolean;
  city: string;
  country: string;
  two_factor_enabled?: boolean;
  created_at: string;
}

export interface Team {
  id: string;
  team_name: string;
  wp_account_email: string;
  color: string;
}

export interface Site {
  id: string;
  site_name: string;
  site_url: string;
  server: string;
  active: boolean;
  team_id: string;
}

export interface LoginLog {
  id: string;
  user_email: string;
  team: string;
  site_id?: number;
  site_name?: string;
  site_url: string;
  ip_address: string;
  country: string;
  city: string;
  device: string;
  login_time: string;
  logout_time: string | null;
  status: "success" | "failed" | "suspicious";
  risk_score: number;
}

export const teams: Team[] = [
  { id: "1", team_name: "Infra", wp_account_email: "growth99infra@growth99.com", color: "hsl(174 85% 44%)" },
  { id: "2", team_name: "SEO", wp_account_email: "seo.loginuser@growth99.com", color: "hsl(210 80% 55%)" },
  { id: "3", team_name: "Support", wp_account_email: "support.loginuser@growth99.net", color: "hsl(38 92% 50%)" },
  { id: "4", team_name: "Onboarding", wp_account_email: "onboarding.india@growth99.com", color: "hsl(280 65% 55%)" },
];

export const mockUsers: User[] = [
  {
    id: "admin-2",
    email: "growth99infra@growth99.com",
    name: "Growth99 Infra",
    team_id: "1", // Infra
    role: "admin",
    is_active: true,
    city: "Hyderabad",
    country: "India",
    created_at: "2025-01-01",
  },
  {
    id: "user-1",
    email: "saidinesh@growth99.com",
    name: "Saidinesh",
    team_id: "4", // Onboarding
    role: "user",
    is_active: true,
    city: "Hyderabad",
    country: "India",
    created_at: "2025-02-12",
  },
  {
    id: "user-2",
    email: "sreenivasulu@growth99.com",
    name: "Sreenivasulu",
    team_id: "1", // Infra
    role: "user",
    is_active: true,
    city: "Hyderabad",
    country: "India",
    created_at: "2025-01-15",
  },
  {
    id: "user-3",
    email: "chanakya@growth99.com",
    name: "Chanakya",
    team_id: "2", // SEO
    role: "user",
    is_active: true,
    city: "San Francisco",
    country: "USA",
    created_at: "2025-02-01",
  },
  {
    id: "user-4",
    email: "reshmi.sukumar@growth99.com",
    name: "Reshmi",
    team_id: "3", // Support
    role: "user",
    is_active: true,
    city: "Berlin",
    country: "Germany",
    created_at: "2025-02-10",
  },
];

export const sites: Site[] = [
  // --- REAL WORDPRESS SITES (Install bridge plugin on these) ---
  {
    id: "real-1",
    site_name: "My WordPress Site",
    site_url: "your-wordpress-domain.com", // <-- UPDATE THIS TO YOUR REAL DOMAIN
    server: "Production",
    active: true,
    team_id: "1"
  },

  // --- DEMO / MOCK SITES ---
  { id: "1", site_name: "Plugin Test (Demo)", site_url: "plugin-test.gogroth.com", server: "Server 1", active: true, team_id: "1" },
  { id: "2", site_name: "Growth99 Main (Demo)", site_url: "growth99.com", server: "Server 1", active: true, team_id: "2" },
  { id: "6", site_name: "Support Docs", site_url: "docs.growth99.com", server: "Server 3", active: false, team_id: "3" },
];

// Initial logs
export const initialLoginLogs: LoginLog[] = [
  { id: "1", user_email: "sreenivasulu@growth99.com", team: "Infra", site_url: "plugin-test.gogroth.com", ip_address: "103.21.58.192", country: "India", city: "Hyderabad", device: "Chrome / Windows", login_time: "2026-02-12T09:15:00Z", logout_time: "2026-02-12T09:45:00Z", status: "success", risk_score: 5 },
  // ... rest same
  { id: "2", user_email: "chanakya@growth99.com", team: "SEO", site_url: "growth99.com", ip_address: "72.14.201.18", country: "USA", city: "San Francisco", device: "Firefox / macOS", login_time: "2026-02-12T08:30:00Z", logout_time: null, status: "success", risk_score: 10 },
  { id: "3", user_email: "reshmi.sukumar@growth99.com", team: "Support", site_url: "portal.growth99.com", ip_address: "185.220.101.45", country: "Germany", city: "Berlin", device: "Chrome / Linux", login_time: "2026-02-12T07:00:00Z", logout_time: "2026-02-12T07:30:00Z", status: "suspicious", risk_score: 72 },
  { id: "4", user_email: "saidinesh@growth99.com", team: "Onboarding", site_url: "marketing.gogrowth.com", ip_address: "49.37.152.88", country: "India", city: "Mumbai", device: "Safari / iPhone", login_time: "2026-02-11T22:15:00Z", logout_time: "2026-02-11T22:45:00Z", status: "success", risk_score: 8 },
  { id: "5", user_email: "unknown@growth99.com", team: "Infra", site_url: "staging.growth99.com", ip_address: "91.108.12.34", country: "Russia", city: "Moscow", device: "Chrome / Windows", login_time: "2026-02-11T18:00:00Z", logout_time: null, status: "failed", risk_score: 95 },
  { id: "6", user_email: "sreenivasulu@growth99.com", team: "Infra", site_url: "blog.growth99.com", ip_address: "103.21.58.192", country: "India", city: "Hyderabad", device: "Chrome / Windows", login_time: "2026-02-11T14:20:00Z", logout_time: "2026-02-11T15:00:00Z", status: "success", risk_score: 3 },
  { id: "7", user_email: "chanakya@growth99.com", team: "SEO", site_url: "landing.gogrowth.com", ip_address: "72.14.201.18", country: "USA", city: "San Francisco", device: "Chrome / macOS", login_time: "2026-02-11T11:00:00Z", logout_time: "2026-02-11T11:30:00Z", status: "success", risk_score: 6 },
  { id: "8", user_email: "reshmi.sukumar@growth99.com", team: "Support", site_url: "docs.growth99.com", ip_address: "103.87.45.12", country: "India", city: "Chennai", device: "Edge / Windows", login_time: "2026-02-10T16:00:00Z", logout_time: "2026-02-10T16:45:00Z", status: "success", risk_score: 12 },
];
