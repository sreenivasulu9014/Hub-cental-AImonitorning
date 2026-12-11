import { Activity, Shield, AlertTriangle, TrendingUp, Users, Clock } from "lucide-react";

const AIDashboard = () => {
    const trendData = [30, 45, 25, 60, 40, 75, 50]; // Mock risk trend

    return (
        <div className="space-y-6 animate-fade-in pb-12">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-foreground">AI Intelligence Dashboard</h1>
                    <p className="text-muted-foreground mt-1">Predictive analytics and security trend visualization</p>
                </div>
                <div className="flex items-center gap-3">
                    <div className="px-4 py-2 rounded-xl bg-primary/10 text-primary border border-primary/20 text-sm font-bold flex items-center gap-2">
                        <TrendingUp className="w-4 h-4" />
                        Analyzing 30-Day Trends
                    </div>
                </div>
            </div>

            {/* Top Stats */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                    { label: "Predictive Health", value: "94/100", sub: "+2% vs last week", icon: Activity, color: "text-success" },
                    { label: "Security Events", value: "1,240", sub: "Blocked 12 attacks", icon: Shield, color: "text-primary" },
                    { label: "Anomalies detected", value: "3", sub: "All investigated", icon: AlertTriangle, color: "text-warning" },
                    { label: "Operational ROI", value: "124h", sub: "Time saved by AI", icon: Clock, color: "text-purple-500" }
                ].map((stat, i) => (
                    <div key={i} className="glass-card p-6 border-border hover:border-primary/20 transition-all">
                        <div className="flex items-center justify-between mb-4">
                            <stat.icon className={`w-5 h-5 ${stat.color}`} />
                            <span className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Live</span>
                        </div>
                        <h3 className="text-2xl font-black text-foreground">{stat.value}</h3>
                        <p className="text-xs font-bold text-muted-foreground mt-1 uppercase tracking-tight">{stat.label}</p>
                        <p className="text-[10px] text-success font-bold mt-2">{stat.sub}</p>
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Risk Trend Chart */}
                <div className="glass-card p-8 border-primary/10">
                    <div className="flex items-center justify-between mb-8">
                        <div>
                            <h3 className="text-lg font-black text-foreground">Risk Trend Analysis</h3>
                            <p className="text-xs text-muted-foreground">Historical security risk fluctuations</p>
                        </div>
                        <Users className="w-6 h-6 text-primary opacity-20" />
                    </div>

                    <div className="h-48 flex items-end justify-between gap-4 px-2">
                        {trendData.map((val, i) => (
                            <div key={i} className="flex-1 flex flex-col items-center gap-3 group">
                                <div
                                    className="w-full bg-primary/20 group-hover:bg-primary/40 rounded-t-lg transition-all duration-500 relative cursor-alias"
                                    style={{ height: `${val}%` }}
                                >
                                    <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-popover text-popover-foreground text-[10px] font-bold px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity">
                                        {val}
                                    </div>
                                </div>
                                <span className="text-[10px] font-bold text-muted-foreground">Day {i + 1}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Predictive Insights */}
                <div className="glass-card p-8 border-border">
                    <h3 className="text-lg font-black text-foreground mb-6">AI Predictive Insights</h3>
                    <div className="space-y-6">
                        {[
                            { title: "Plugin Vulnerability Risk", desc: "Outdated child theme may lead to a bypass attempt in 7-10 days.", severity: "Medium" },
                            { title: "Traffic Anomaly Forecast", desc: "Predicted surge in login attempts from Asia region on Weekend.", severity: "Low" },
                            { title: "Performance Degradation", desc: "Database overhead increasing. Auto-optimization scheduled.", severity: "Critical" }
                        ].map((insight, i) => (
                            <div key={i} className="flex gap-4 p-4 rounded-2xl bg-secondary/30 border border-border/50 hover:bg-secondary/50 transition-all">
                                <div className={`w-1.5 rounded-full shrink-0 ${insight.severity === 'Critical' ? 'bg-destructive' :
                                    insight.severity === 'Medium' ? 'bg-warning' : 'bg-primary'
                                    }`} />
                                <div>
                                    <div className="flex items-center gap-2">
                                        <p className="font-bold text-sm">{insight.title}</p>
                                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${insight.severity === 'Critical' ? 'bg-destructive/10 text-destructive' :
                                            insight.severity === 'Medium' ? 'bg-warning/10 text-warning' : 'bg-primary/10 text-primary'
                                            }`}>{insight.severity}</span>
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{insight.desc}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Gemini Rate Limits - NEW SECTION */}
                <div className="lg:col-span-2 glass-card p-8 border-primary/20 bg-primary/[0.02]">
                    <div className="flex items-center justify-between mb-8">
                        <div>
                            <h3 className="text-lg font-black text-foreground">AI Operational Quotas</h3>
                            <p className="text-xs text-muted-foreground">Peak usage vs Model limits (Last 28 Days)</p>
                        </div>
                        <div className="px-3 py-1 rounded-full bg-success/10 text-success text-[10px] font-black uppercase tracking-widest border border-success/20">
                            Synchronized
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-border/50">
                                    <th className="py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Model</th>
                                    <th className="py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Category</th>
                                    <th className="py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">RPM (Requests/Min)</th>
                                    <th className="py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">TPM (Tokens/Min)</th>
                                    <th className="py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">RPD (Requests/Day)</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/30">
                                {[
                                    { model: "Gemini 2.5 Flash", cat: "Text-out models", rpm: "6 / 5", tpm: "2.34K / 250K", rpd: "22 / 20", alert: true },
                                    { model: "Gemini 2.5 Flash Lite", cat: "Text-out models", rpm: "9 / 10", tpm: "5.11K / 250K", rpd: "21 / 20", alert: false }
                                ].map((row, i) => (
                                    <tr key={i} className="group hover:bg-primary/[0.02] transition-colors">
                                        <td className="py-5 font-bold text-sm text-foreground">{row.model}</td>
                                        <td className="py-5 text-xs text-muted-foreground">{row.cat}</td>
                                        <td className={`py-5 text-sm font-black ${row.alert ? 'text-destructive' : 'text-foreground'}`}>
                                            {row.rpm}
                                            {row.alert && <span className="ml-2 text-[8px] bg-destructive/10 px-1.5 py-0.5 rounded text-destructive uppercase">Peak</span>}
                                        </td>
                                        <td className="py-5 text-sm font-medium">{row.tpm}</td>
                                        <td className={`py-5 text-sm font-black ${row.model.includes('Flash') && parseInt(row.rpd) > 20 ? 'text-destructive' : 'text-foreground'}`}>
                                            {row.rpd}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AIDashboard;
