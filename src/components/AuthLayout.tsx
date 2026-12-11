import React from "react";
import { Shield, Lock, Eye } from "lucide-react";

interface AuthLayoutProps {
    children: React.ReactNode;
}

const AuthLayout = ({ children }: AuthLayoutProps) => {
    return (
        <div className="min-h-screen bg-neutral-950 relative overflow-hidden text-neutral-50 font-['Bricolage_Grotesque']">
            {/* Dynamic Mesh Glow */}
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(20,184,166,0.1),transparent_50%),radial-gradient(circle_at_100%_100%,rgba(99,102,241,0.05),transparent_50%)] pointer-events-none" />

            {/* Precision Grid Pattern - "Good Sah" (Size) */}
            <div className="absolute inset-0 opacity-[0.07]" style={{
                backgroundImage: 'linear-gradient(hsl(175 80% 46%) 1.5px, transparent 1.5px), linear-gradient(90deg, hsl(175 80% 46%) 1.5px, transparent 1.5px)',
                backgroundSize: '40px 40px'
            }} />

            <div className="relative z-10 flex min-h-screen">
                {/* Left panel - branding */}
                <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12">
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-gradient-primary flex items-center justify-center">
                            <Shield className="h-5 w-5 text-primary-foreground" />
                        </div>
                        <span className="text-xl font-bold tracking-tight">Growth99 Auth</span>
                    </div>

                    <div className="space-y-6 max-w-lg">
                        <h1 className="text-5xl font-extrabold tracking-tight leading-none mb-4">
                            Central Auth
                            <span className="text-primary block mt-2">Environment</span>
                        </h1>
                        <p className="text-neutral-400 text-xl leading-relaxed font-medium">
                            Enterprise-grade security gateway for the Growth99 WordPress fleet.
                            <br /><br />
                            Multi-factor verification, live telemetry, and zero-trust protocol enforcement.
                        </p>

                        <div className="flex gap-6 pt-4">
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                <Lock className="h-4 w-4 text-primary" />
                                <span>OTP Verified</span>
                            </div>
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                <Eye className="h-4 w-4 text-primary" />
                                <span>AI Risk Detection</span>
                            </div>
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                <Shield className="h-4 w-4 text-primary" />
                                <span>Zero Trust</span>
                            </div>
                        </div>
                    </div>

                    <p className="text-xs text-muted-foreground">
                        © 2026 Growth99. All rights reserved.
                    </p>
                </div>

                {/* Right panel - form */}
                <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
                    <div className="w-full max-w-md animate-slide-up">
                        {/* Mobile branding */}
                        <div className="lg:hidden flex items-center gap-3 mb-8">
                            <div className="h-10 w-10 rounded-lg bg-gradient-primary flex items-center justify-center">
                                <Shield className="h-5 w-5 text-primary-foreground" />
                            </div>
                            <span className="text-xl font-bold tracking-tight">Growth99 Auth</span>
                        </div>

                        <div className="bg-neutral-900/80 backdrop-blur-xl border border-white/10 rounded-3xl p-10 shadow-2xl relative">
                            <div className="absolute top-0 left-0 w-1.5 h-full bg-primary" />
                            {children}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AuthLayout;
