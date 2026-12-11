import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Globe, Zap } from "lucide-react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-8 overflow-hidden relative">
      <div className="absolute inset-0 bg-gradient-glow opacity-50 pointer-events-none" />
      <div className="text-center glass-card p-12 max-w-lg border-border/40 shadow-2xl relative z-10 animate-fade-in">
        <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-6 shadow-glow/20">
          <Globe className="w-10 h-10 text-primary animate-pulse" />
        </div>
        <h1 className="mb-4 text-7xl font-black text-foreground italic tracking-tighter">404</h1>
        <p className="mb-8 text-lg font-bold text-muted-foreground uppercase tracking-widest">Navigation Link Severed</p>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-border to-transparent mb-8" />
        <a
          href="/dashboard"
          className="gradient-button px-8 py-3 rounded-xl inline-flex items-center gap-2 group"
        >
          <Zap className="w-4 h-4 group-hover:rotate-12 transition-transform" />
          BACK TO COMMAND CENTER
        </a>
      </div>
    </div>
  );
};

export default NotFound;
