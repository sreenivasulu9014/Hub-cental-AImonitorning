import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Loader2, LockKeyhole, Mail, Radio, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:3001/api";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
          renderButton: (element: HTMLElement, options: Record<string, string | number>) => void;
        };
      };
    };
  }
}

const LoginPage = () => {
  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const requestedIncident = search.get("next")?.match(/^\/app\/incidents\?incident=([1-9][0-9]{0,18})$/);
  const destination = requestedIncident ? requestedIncident[0] : "/app/overview";
  const googleButton = useRef<HTMLDivElement>(null);
  const googleLoginRef = useRef(loginWithGoogle);
  googleLoginRef.current = loginWithGoogle;
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [code, setCode] = useState("");
  const [debugCode, setDebugCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [loading, setLoading] = useState(false);
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleReady, setGoogleReady] = useState(false);
  const [googleStatus, setGoogleStatus] = useState("Checking Google sign-in availability…");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_URL}/auth/google/config`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Sign-in server unavailable");
        return response.json();
      })
      .then((data) => {
        const clientId = typeof data?.client_id === "string" ? data.client_id.trim() : "";
        setGoogleClientId(clientId);
        setGoogleStatus(clientId ? "Loading Google sign-in…" : "Google sign-in is unavailable until NEXWATCH is configured. You can continue with email.");
      })
      .catch(() => {
        if (!controller.signal.aborted) setGoogleStatus("Cannot reach the sign-in server. Refresh the page when the server is available.");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!googleClientId || !googleButton.current) return;
    const render = () => {
      if (!window.google?.accounts.id || !googleButton.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async ({ credential }) => {
          setLoading(true);
          setError("");
          try {
            await googleLoginRef.current(credential);
            navigate(destination, { replace: true });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Google sign-in failed.");
          } finally { setLoading(false); }
        },
      });
      window.google.accounts.id.renderButton(googleButton.current, {
        type: "standard", theme: "outline", size: "large", text: "sign_in_with", shape: "rectangular", width: 356,
      });
      setGoogleReady(true);
    };

    if (window.google?.accounts.id) { render(); return; }
    const existingScript = document.querySelector<HTMLScriptElement>('script[data-google-identity="true"]');
    if (existingScript) {
      existingScript.addEventListener("load", render, { once: true });
      return () => existingScript.removeEventListener("load", render);
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.dataset.googleIdentity = "true";
    script.onload = render;
    script.onerror = () => {
      script.remove();
      setGoogleStatus("Google sign-in could not load. Refresh the page or continue with email.");
    };
    document.head.appendChild(script);
  }, [destination, googleClientId, navigate]);

  const requestCode = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/auth/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not request a sign-in code");
      setDebugCode(data.debug_otp || "");
      setStep("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in service unavailable");
    } finally { setLoading(false); }
  };

  const verifyCode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) { setError("Enter the six-digit code."); return; }
    setLoading(true);
    setError("");
    try {
      const result = await login(email, code, fullName);
      if (result.success) navigate(destination, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally { setLoading(false); }
  };

  return <div className="min-h-screen bg-background flex items-center justify-center p-4 relative overflow-hidden">
    <div className="absolute -top-40 -right-32 w-[500px] h-[500px] rounded-full bg-primary/10 blur-[120px]" />
    <div className="absolute -bottom-48 -left-32 w-[500px] h-[500px] rounded-full bg-sky-500/10 blur-[140px]" />
    <div className="relative w-full max-w-[420px]">
      <div className="flex items-center justify-center gap-3 mb-8"><div className="w-11 h-11 rounded-xl bg-gradient-to-br from-primary to-primary/40 flex items-center justify-center"><Radio className="w-5 h-5 text-white" /></div><div><div className="font-bold tracking-tight text-xl">NEX<span className="text-primary">WATCH</span></div><div className="text-[10px] text-muted-foreground uppercase tracking-[0.18em]">Complete visibility. Intelligent monitoring.</div></div></div>
      <div className="rounded-2xl border border-border bg-card/90 backdrop-blur-xl p-6 md:p-8 shadow-2xl">
        <div className="mb-6"><span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Public account access</span><h1 className="mt-2 text-2xl font-semibold">{step === "email" ? "Welcome to NEXWATCH" : "Check your email"}</h1><p className="mt-2 text-sm text-muted-foreground">{step === "email" ? "Sign in or create a workspace with your email address." : `Enter the one-time code sent to ${email}.`}</p></div>
        {step === "email" ? <>
          <div className="mb-5">
            <div ref={googleButton} className="min-h-10 flex justify-center" />
            {!googleReady && <button type="button" disabled aria-describedby="google-signin-status" className="w-full h-11 rounded-lg border border-border bg-background font-medium text-sm flex items-center justify-center gap-3 disabled:opacity-70"><span aria-hidden="true" className="font-bold text-lg text-[#4285F4]">G</span>Sign in with Google</button>}
            {!googleReady && <p id="google-signin-status" role="status" className="mt-2 text-center text-[11px] text-muted-foreground">{googleStatus}</p>}
          </div>
          <div className="flex items-center gap-3 mb-5 text-[10px] uppercase tracking-widest text-muted-foreground"><span className="h-px flex-1 bg-border" />or use email<span className="h-px flex-1 bg-border" /></div>
          <form onSubmit={requestCode} className="space-y-4">
            <label className="block"><span className="mb-2 block text-xs font-medium">Name <span className="text-muted-foreground">(optional)</span></span><input type="text" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full h-11 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" placeholder="Your name" /></label>
            <label className="block"><span className="mb-2 block text-xs font-medium">Email address</span><span className="relative block"><Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-11 rounded-lg border border-border bg-background pl-10 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" placeholder="you@example.com" /></span></label>
            <button disabled={loading} className="w-full h-11 rounded-lg bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60">{loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}Continue with email</button>
          </form>
        </> : <form onSubmit={verifyCode} className="space-y-4"><label className="block"><span className="mb-2 block text-xs font-medium">Six-digit code</span><input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-full h-12 rounded-lg border border-border bg-background px-3 text-center font-mono text-xl tracking-[0.35em] outline-none focus:ring-2 focus:ring-primary/30" /></label>{debugCode && <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs text-amber-500">Local development code: <strong className="font-mono tracking-widest">{debugCode}</strong></div>}<button disabled={loading || code.length !== 6} className="w-full h-11 rounded-lg bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60">{loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}Verify and continue</button></form>}
        {error && <p role="alert" className="mt-4 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive">{error}</p>}
        <div className="mt-6 flex items-center gap-2 border-t border-border pt-4 text-[10px] text-muted-foreground"><LockKeyhole className="w-3.5 h-3.5" />A verified email address is required to create an account.</div>
      </div>
    </div>
  </div>;
};

export default LoginPage;
