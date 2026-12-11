const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

class AIService {
    async generateContent(prompt: string, model: 'gemini' | 'deepseek' | 'gpt' = 'gemini'): Promise<string> {
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE}/ai/chat`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({
                    prompt,
                    model
                })
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.message || "AI Service Error");
            }

            const data = await response.json();
            return data.content;
        } catch (error: any) {
            console.error("AI Service Error:", error.message);
            return `I'm sorry, I'm having trouble connecting to my intelligence core right now (${error.message}). Please ensure the backend server is running and API keys are valid.`;
        }
    }

    async analyzeSecurity(logs: any[]) {
        const prompt = `
      As an Enterprise Security AI, analyze these login logs for anomalies:
      ${JSON.stringify(logs)}
      
      Provide a concise 3-sentence summary of the security posture.
    `;
        return this.generateContent(prompt);
    }

    async getWpAdvice(command: string, model: 'gemini' | 'deepseek' | 'gpt' = 'gemini') {
        const prompt = `
      You are a WordPress Operations AI for Growth99. 
      The user wants to: "${command}".
      
      Provide a professional, step-by-step guide on how to achieve this safely.
    `;
        return this.generateContent(prompt, model);
    }

    async testConnection() {
        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`${API_BASE}/ai/test`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) throw new Error("Backend unreachable");
            const data = await response.json();

            const geminiOk = data.gemini === 'Online';
            const deepseekOk = data.deepseek === 'Online';
            const gptOk = data.gpt === 'Online';

            const status = [];
            if (geminiOk) status.push("Gemini");
            if (deepseekOk) status.push("DeepSeek");
            if (gptOk) status.push("GPT");

            if (status.length === 3) {
                return { success: true, message: "All AI systems (Gemini, DeepSeek & GPT) are fully synchronized." };
            } else if (status.length > 0) {
                return { success: true, message: `Partial sync: ${status.join(', ')} active. (G:${data.gemini} D:${data.deepseek} T:${data.gpt})` };
            } else {
                return { success: false, message: "All AI models are currently offline. Check server keys in .env" };
            }
        } catch (error: any) {
            return { success: false, message: `Server Connection Failed: ${error.message}` };
        }
    }
}

export const geminiAI = new AIService();

