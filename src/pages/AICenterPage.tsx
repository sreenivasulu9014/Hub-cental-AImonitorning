import { useState, useEffect, useRef } from "react";
import {
    Sparkles,
    ShieldCheck,
    Zap,
    Activity,
    Send,
    Bot,
    AlertCircle,
    ChevronRight,
    Globe,
    Lock,
    RefreshCw,
    Search
} from "lucide-react";
import { geminiAI } from "@/lib/geminiService";
import { aiSecurity } from "@/lib/aiSecurityService";

const AICenterPage = () => {
    const [chatInput, setChatInput] = useState("");
    const [selectedModel, setSelectedModel] = useState<'gemini' | 'deepseek' | 'gpt'>('gemini');
    const [messages, setMessages] = useState([
        { role: 'ai', content: 'Hello! I am your Growth99 AI Assistant. I am now powered by Gemini, DeepSeek, and OpenAI GPT intelligence. How can I help you today?', model: 'system' }
    ]);
    const [isTyping, setIsTyping] = useState(false);
    const [riskScore, setRiskScore] = useState(12);
    const [securityPosture, setSecurityPosture] = useState("Analyzing security logs...");
    const chatEndRef = useRef<null | HTMLDivElement>(null);

    useEffect(() => {
        chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages]);

    useEffect(() => {
        const analyze = async () => {
            const insight = await geminiAI.analyzeSecurity([]); // Mock logs analysis
            setSecurityPosture(insight);
        };
        analyze();
    }, []);

    const handleSendMessage = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!chatInput.trim()) return;

        const userMsg = chatInput;
        setMessages(prev => [...prev, { role: 'user', content: userMsg, model: 'user' }]);
        setChatInput("");
        setIsTyping(true);

        const response = await geminiAI.getWpAdvice(userMsg, selectedModel);
        setMessages(prev => [...prev, { role: 'ai', content: response, model: selectedModel }]);
        setIsTyping(false);
    };

    const triggerSecurityAlert = () => {
        const alert = aiSecurity.generateMockAlert("chanakya@growth99.com");
        window.dispatchEvent(new CustomEvent('aiSecurityAlert', { detail: alert }));
    };

    const [apiStatus, setApiStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
    const [apiMessage, setApiMessage] = useState("");

    const testAIConnection = async () => {
        setApiStatus('testing');
        const result = await geminiAI.testConnection();
        if (result.success) {
            setApiStatus('success');
            setApiMessage("Knowledge Core is synchronized and responsive.");
        } else {
            setApiStatus('error');
            setApiMessage(result.message);
        }
    };

    return (
        <div className="space-y-6 animate-fade-in pb-12">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
                        <div className="p-2 rounded-2xl bg-primary/20">
                            <Sparkles className="w-6 h-6 text-primary" />
                        </div>
                        AI Intelligence Hub
                    </h1>
                    <p className="text-muted-foreground mt-1.5 ml-14">
                        Enterprise-grade security analytics & operational automation
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex items-center bg-secondary/50 p-1 rounded-xl border border-border">
                        <button
                            onClick={() => setSelectedModel('gemini')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${selectedModel === 'gemini' ? 'bg-primary text-white shadow-lg' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                            Gemini 2.5
                        </button>
                        <button
                            onClick={() => setSelectedModel('deepseek')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${selectedModel === 'deepseek' ? 'bg-[#4353FF] text-white shadow-lg' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                            DeepSeek
                        </button>
                        <button
                            onClick={() => setSelectedModel('gpt')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${selectedModel === 'gpt' ? 'bg-[#10a37f] text-white shadow-lg' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                            GPT-3.5
                        </button>
                    </div>
                    <button
                        onClick={testAIConnection}
                        disabled={apiStatus === 'testing'}
                        className={`px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 transition-all border ${apiStatus === 'testing' ? 'bg-secondary opacity-50' :
                            apiStatus === 'error' ? 'bg-destructive/10 text-destructive border-destructive/20' :
                                apiStatus === 'success' ? 'bg-success/10 text-success border-success/20' :
                                    'bg-secondary hover:bg-secondary/80 text-foreground border-border'
                            }`}
                    >
                        <RefreshCw className={`w-4 h-4 ${apiStatus === 'testing' ? 'animate-spin' : ''}`} />
                        {apiStatus === 'testing' ? 'Diagnosing...' : 'Test Sync'}
                    </button>
                    <div className="h-10 w-[1px] bg-border mx-1 hidden md:block" />
                    <div className="flex items-center gap-2 bg-success/10 text-success px-4 py-2.5 rounded-xl text-sm font-bold border border-success/20">
                        <ShieldCheck className="w-4 h-4" />
                        AI Shield Active
                    </div>
                </div>
            </div>

            {apiStatus === 'error' && (
                <div className="p-4 rounded-2xl bg-destructive/10 border border-destructive/20 animate-in fade-in slide-in-from-top-4">
                    <div className="flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-destructive mt-0.5" />
                        <div>
                            <p className="text-sm font-semibold text-destructive">API Connectivity Issue Detected</p>
                            <p className="text-xs text-destructive/80 mt-1 leading-relaxed">
                                {apiMessage}
                                <br />
                                <strong>Tip:</strong> Ensure your Gemini API keys have the "Generative Language API" enabled in Google Cloud Console.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left Column: Security & Insights */}
                <div className="lg:col-span-1 space-y-6">
                    <div className="glass-card p-6 relative overflow-hidden group border-primary/20 bg-gradient-to-br from-sidebar to-background">
                        <div className="absolute top-0 right-0 p-8 opacity-5 group-hover:scale-110 transition-transform duration-500">
                            <Lock className="w-32 h-32 text-primary" />
                        </div>

                        <div className="flex items-center justify-between mb-6">
                            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                                <Activity className="w-4 h-4 text-primary" />
                                Global Risk Posture
                            </h3>
                            <div className="px-2 py-1 rounded bg-success/10 text-success text-[10px] font-semibold uppercase tracking-wider">
                                Live
                            </div>
                        </div>

                        <div className="flex flex-col items-center justify-center py-4">
                            <div className="relative">
                                <svg className="w-44 h-44">
                                    <circle
                                        className="text-secondary"
                                        strokeWidth="8"
                                        stroke="currentColor"
                                        fill="transparent"
                                        r="75"
                                        cx="88"
                                        cy="88"
                                    />
                                    <circle
                                        className="text-primary transition-all duration-1000 ease-out shadow-lg"
                                        strokeWidth="8"
                                        strokeDasharray={471}
                                        strokeDashoffset={471 - (471 * riskScore) / 100}
                                        strokeLinecap="round"
                                        stroke="currentColor"
                                        fill="transparent"
                                        r="75"
                                        cx="88"
                                        cy="88"
                                    />
                                </svg>
                                <div className="absolute inset-0 flex flex-col items-center justify-center">
                                    <span className="text-4xl font-bold text-foreground drop-shadow-sm">{riskScore}%</span>
                                    <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mt-1">Safe Zone</span>
                                </div>
                            </div>
                        </div>

                        <div className="mt-6 space-y-3">
                            <div className="p-3 rounded-xl bg-secondary/50 border border-border/50">
                                <p className="text-[10px] font-bold text-muted-foreground uppercase mb-1.5 flex items-center gap-1.5">
                                    <Bot className="w-3 h-3 text-primary" />
                                    AI Security Forecast
                                </p>
                                <p className="text-xs font-medium leading-relaxed text-foreground italic line-clamp-3">
                                    "{securityPosture}"
                                </p>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="p-2.5 rounded-xl bg-background border border-border text-center">
                                    <p className="text-[10px] font-semibold text-muted-foreground uppercase">Threats</p>
                                    <p className="text-lg font-bold text-foreground">0</p>
                                </div>
                                <div className="p-2.5 rounded-xl bg-background border border-border text-center">
                                    <p className="text-[10px] font-semibold text-muted-foreground uppercase">Uptime</p>
                                    <p className="text-lg font-bold text-success">99.9%</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="glass-card p-6 border-primary/10">
                        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider mb-4 flex items-center gap-2">
                            <Zap className="w-4 h-4 text-warning" />
                            Instant AI Actions
                        </h3>
                        <div className="grid grid-cols-1 gap-2.5">
                            {[
                                { label: "Bulk SEO Update", icon: Globe, color: "text-primary" },
                                { label: "Content Strategist", icon: Sparkles, color: "text-purple-500" },
                                { label: "Security Audit", icon: ShieldCheck, color: "text-success" },
                                { label: "Performance Fix", icon: Zap, color: "text-warning" }
                            ].map((action, i) => (
                                <button
                                    key={i}
                                    className="w-full text-left p-3.5 rounded-xl bg-sidebar hover:bg-primary/5 hover:translate-x-1 border border-border transition-all flex items-center justify-between group"
                                >
                                    <div className="flex items-center gap-3">
                                        <action.icon className={`w-4 h-4 ${action.color}`} />
                                        <span className="text-sm font-semibold text-foreground">{action.label}</span>
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary" />
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="glass-card p-6 border-border bg-sidebar/50">
                        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider mb-4 flex items-center gap-2">
                            <Activity className="w-4 h-4 text-primary" />
                            Operations Queue
                        </h3>
                        <div className="space-y-3">
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                                    <RefreshCw className="w-4 h-4 text-primary animate-spin" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs font-bold truncate">Updating SEO Meta Tags</p>
                                    <div className="mt-1 w-full bg-secondary h-1 rounded-full overflow-hidden">
                                        <div className="bg-primary h-full w-[65%]" />
                                    </div>
                                </div>
                                <span className="text-[10px] font-bold text-muted-foreground">65%</span>
                            </div>
                            <div className="flex items-center gap-3 opacity-60">
                                <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center">
                                    <ShieldCheck className="w-4 h-4 text-muted-foreground" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs font-bold truncate">Security Sync complete</p>
                                    <p className="text-[10px] text-success font-bold uppercase">Success</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Center/Right Column: AI Assistant */}
                <div className="lg:col-span-2 glass-card flex flex-col min-h-[700px] border-primary/20 shadow-xl shadow-primary/5 rounded-3xl overflow-hidden bg-sidebar/30">
                    <div className="p-5 border-b border-border flex items-center justify-between bg-gradient-to-r from-primary/10 to-transparent backdrop-blur-md">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary to-primary/60 flex items-center justify-center shadow-xl shadow-primary/20 rotate-[-3deg]">
                                <Bot className="w-7 h-7 text-white" />
                            </div>
                            <div>
                                <h3 className="font-bold text-lg text-foreground tracking-tight">Enterprise Ops Intelligence</h3>
                                <div className="flex items-center gap-2">
                                    <p className="text-[10px] text-primary font-semibold uppercase tracking-wider flex items-center gap-1.5">
                                        <span className="flex h-2 w-2 rounded-full bg-success animate-pulse"></span>
                                        {selectedModel === 'gemini' ? 'Gemini 2.5 Flash - Google' :
                                            selectedModel === 'deepseek' ? 'DeepSeek V3 - Open Source' :
                                                'GPT-3.5 Turbo - OpenAI Enterprise'}
                                    </p>
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="hidden sm:flex items-center gap-1.5 bg-background/50 px-3 py-1.5 rounded-xl border border-border">
                                <Lock className="w-3 h-3 text-success" />
                                <span className="text-[10px] font-bold uppercase text-foreground">End-to-End Encrypted</span>
                            </div>
                            <button className="p-2.5 rounded-xl hover:bg-secondary text-muted-foreground transition-all hover:rotate-180 duration-500">
                                <RefreshCw className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-8 space-y-8 scrollbar-hide">
                        {messages.map((msg, idx) => (
                            <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-in slide-in-from-bottom-2 duration-300`}>
                                <div className={`max-w-[85%] sm:max-w-[75%] rounded-3xl p-5 shadow-lg ${msg.role === 'user'
                                    ? 'bg-primary text-white ml-12 rounded-tr-none shadow-primary/10'
                                    : 'bg-white dark:bg-sidebar text-foreground mr-12 rounded-tl-none border border-border shadow-gray-200/50 dark:shadow-none'
                                    }`}>
                                    <div className="flex items-center gap-2 mb-2">
                                        {msg.role === 'ai' ? (
                                            <div className="w-5 h-5 rounded-full bg-primary/20 flex items-center justify-center">
                                                {msg.model === 'deepseek' ? <Sparkles className="w-3 h-3 text-[#4353FF]" /> :
                                                    msg.model === 'gpt' ? <Zap className="w-3 h-3 text-[#10a37f]" /> :
                                                        <Bot className="w-3 h-3 text-primary" />}
                                            </div>
                                        ) : (
                                            <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center">
                                                <Activity className="w-3 h-3" />
                                            </div>
                                        )}
                                        <span className="text-[10px] font-semibold uppercase tracking-wider opacity-60">
                                            {msg.role === 'ai' ? (
                                                msg.model === 'deepseek' ? 'DeepSeek AI' :
                                                    msg.model === 'gpt' ? 'OpenAI GPT' :
                                                        'Growth99 AI'
                                            ) : 'Manager'}
                                        </span>
                                    </div>
                                    <p className="text-sm leading-relaxed whitespace-pre-wrap font-medium">{msg.content}</p>
                                </div>
                            </div>
                        ))}
                        {isTyping && (
                            <div className="flex justify-start">
                                <div className="bg-white dark:bg-sidebar border border-border p-5 rounded-3xl rounded-tl-none animate-pulse flex gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-primary/40 animate-bounce" style={{ animationDelay: '0ms' }} />
                                    <div className="w-2 h-2 rounded-full bg-primary/40 animate-bounce" style={{ animationDelay: '200ms' }} />
                                    <div className="w-2 h-2 rounded-full bg-primary/40 animate-bounce" style={{ animationDelay: '400ms' }} />
                                </div>
                            </div>
                        )}
                        <div ref={chatEndRef} />
                    </div>

                    <div className="p-6 border-t border-border bg-background/50 backdrop-blur-xl">
                        <form onSubmit={handleSendMessage} className="relative group">
                            <div className="absolute -inset-1 bg-gradient-to-r from-primary/20 to-purple-500/20 rounded-3xl blur opacity-25 group-focus-within:opacity-100 transition duration-1000 group-focus-within:duration-200"></div>
                            <div className="relative">
                                <input
                                    type="text"
                                    value={chatInput}
                                    onChange={(e) => setChatInput(e.target.value)}
                                    placeholder="Analyze security logs or update 1000 sites..."
                                    className="w-full bg-background border border-border rounded-2xl py-4.5 pl-6 pr-16 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all shadow-inner"
                                />
                                <button
                                    type="submit"
                                    disabled={!chatInput.trim() || isTyping}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 p-3 rounded-xl bg-primary text-white shadow-xl shadow-primary/30 hover:scale-105 active:scale-95 transition-all disabled:opacity-50 disabled:scale-100 flex items-center gap-2 group"
                                >
                                    <Send className="w-4 h-4" />
                                </button>
                            </div>
                        </form>
                        <div className="mt-4 flex flex-wrap items-center gap-3 px-2">
                            <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider flex items-center gap-1.5">
                                <Search className="w-3.5 h-3.5 text-primary" />
                                Suggestions:
                            </p>
                            {[
                                "Risk analysis",
                                "SEO report",
                                "Bulk update",
                                "Security logs"
                            ].map(tag => (
                                <button
                                    key={tag}
                                    onClick={() => setChatInput(tag)}
                                    className="text-[10px] font-bold bg-secondary hover:bg-primary/10 hover:text-primary px-3 py-1.5 rounded-full border border-border transition-all"
                                >
                                    {tag}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AICenterPage;
