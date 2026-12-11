import React, { useEffect, useState } from 'react';
import { AlertTriangle, Shield, MapPin, Smartphone, Clock, X, Bell } from 'lucide-react';
import { SecurityAlert } from '@/lib/aiSecurityService';
import { useAuth } from '@/lib/auth-context';

const SecurityAlertBanner = () => {
    const { role } = useAuth();
    const [alerts, setAlerts] = useState<SecurityAlert[]>([]);

    useEffect(() => {
        // Listen for custom security events
        const handleSecurityAlert = (event: any) => {
            const newAlert = event.detail;
            setAlerts(prev => [newAlert, ...prev].slice(0, 3));

            // Auto-dismiss after 15 seconds
            setTimeout(() => {
                setAlerts(prev => prev.filter(a => a.id !== newAlert.id));
            }, 15000);
        };

        window.addEventListener('aiSecurityAlert', handleSecurityAlert);
        return () => window.removeEventListener('aiSecurityAlert', handleSecurityAlert);
    }, []);

    // Only show for super_admin as regular users "non need Security"
    if (role !== "super_admin" || alerts.length === 0) return null;

    return (
        <div className="fixed bottom-6 right-6 space-y-4 z-[100] w-full max-w-sm pointer-events-none">
            {alerts.map((alert) => (
                <div
                    key={alert.id}
                    className={`pointer-events-auto p-4 rounded-2xl shadow-2xl border-l-4 backdrop-blur-md animate-in slide-in-from-right duration-300
            ${alert.severity === 'critical'
                            ? 'bg-destructive/95 border-destructive text-white'
                            : 'bg-warning/95 border-warning text-warning-foreground'}`}
                >
                    <div className="flex items-start">
                        <div className={`p-2 rounded-xl mr-3 ${alert.severity === 'critical' ? 'bg-white/20' : 'bg-black/10'}`}>
                            <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                                <h4 className="font-bold text-sm flex items-center gap-1.5 truncate">
                                    <Shield className="w-3.5 h-3.5" />
                                    Security Alert: {alert.riskScore} Risk
                                </h4>
                                <button
                                    onClick={() => setAlerts(prev => prev.filter(a => a.id !== alert.id))}
                                    className="opacity-60 hover:opacity-100 transition-opacity"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <p className="text-xs mt-1.5 font-medium leading-relaxed line-clamp-2 opacity-90">
                                {alert.email} - {alert.details}
                            </p>

                            <div className="flex items-center gap-4 mt-3 text-[10px] font-semibold opacity-70">
                                <span className="flex items-center gap-1">
                                    <MapPin className="w-3 h-3" />
                                    {alert.location}
                                </span>
                                <span className="flex items-center gap-1">
                                    <Smartphone className="w-3 h-3" />
                                    {alert.device}
                                </span>
                            </div>

                            <div className="mt-4 flex gap-2">
                                <button className="flex-1 py-1.5 px-3 rounded-lg bg-white/20 hover:bg-white/30 text-[10px] font-bold transition-colors">
                                    Investigate
                                </button>
                                <button className={`flex-1 py-1.5 px-3 rounded-lg text-[10px] font-bold transition-colors ${alert.severity === 'critical' ? 'bg-black/40 hover:bg-black/60' : 'bg-black/10 hover:bg-black/20 text-foreground'
                                    }`}>
                                    Block Access
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
};

export default SecurityAlertBanner;
