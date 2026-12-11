// AI-Powered User Behavior Analytics
// Handles Risk Scoring (0-100) and Anomaly Detection

export interface LoginAttempt {
    email: string;
    ipAddress: string;
    location: string;
    deviceType: string;
    browser: string;
    os: string;
    timestamp: number;
}

export interface SecurityAlert {
    id: string;
    email: string;
    riskScore: number;
    severity: 'low' | 'medium' | 'high' | 'critical';
    timestamp: number;
    details: string;
    location: string;
    device: string;
}

class AISecurityService {
    private userProfiles = new Map<string, any>();
    private riskThresholds = {
        low: 20,
        medium: 50,
        high: 75,
        critical: 90
    };

    analyzeLogin(attempt: LoginAttempt) {
        const { email, ipAddress, location, deviceType, browser, os, timestamp } = attempt;

        if (!this.userProfiles.has(email)) {
            this.userProfiles.set(email, {
                knownIps: new Set([ipAddress]),
                knownLocations: new Set([location]),
                knownDevices: new Set([`${deviceType}-${browser}-${os}`]),
                history: []
            });
            return { score: 10, level: 'low', risks: [] }; // Initial baseline
        }

        const profile = this.userProfiles.get(email);
        const risks: string[] = [];
        let score = 0;

        // 1. Geography Check (Impossible Travel simulated)
        const isNewLocation = !profile.knownLocations.has(location);
        if (isNewLocation) {
            score += 25;
            risks.push("Login from new location");

            // Simulate distance check
            if (this.isImpossibleTravel(profile.history, location, timestamp)) {
                score += 45;
                risks.push("Impossible travel detected");
            }
        }

        // 2. IP Anomaly
        if (!profile.knownIps.has(ipAddress)) {
            score += 15;
            risks.push("Unrecognized IP address");
        }

        // 3. Device Anomaly
        const deviceHash = `${deviceType}-${browser}-${os}`;
        if (!profile.knownDevices.has(deviceHash)) {
            score += 20;
            risks.push("Login from new device");
        }

        // 4. Time Anomaly
        if (this.isUnusualTime(timestamp)) {
            score += 10;
            risks.push("Login at unusual hour");
        }

        // Update Profile
        profile.knownIps.add(ipAddress);
        profile.knownLocations.add(location);
        profile.knownDevices.add(deviceHash);
        profile.history.push({ ...attempt, score });

        if (profile.history.length > 50) profile.history.shift();

        const finalizedScore = Math.min(score, 100);
        const result = {
            score: finalizedScore,
            level: this.getRiskLevel(finalizedScore),
            risks,
            timestamp: Date.now()
        };

        // If high risk, save as alert to DB
        if (finalizedScore > 50) {
            fetch("http://localhost:5000/api/alerts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    user_email: email,
                    risk_score: finalizedScore,
                    severity: result.level,
                    details: risks.join(", "),
                    location: location,
                    device: `${deviceType} / ${browser}`
                }),
            }).catch(err => console.error("Failed to save security alert:", err));
        }

        return result;
    }

    private isImpossibleTravel(history: any[], currentLocation: string, currentTimestamp: number) {
        if (history.length === 0) return false;
        const lastLogin = history[history.length - 1];

        // Simple mock logic: if locations are different continents and time < 1 hour
        const farPairs = [['USA', 'India'], ['USA', 'China'], ['UK', 'Australia']];
        const isFar = farPairs.some(pair =>
            (pair.includes(lastLogin.location) && pair.includes(currentLocation))
        );

        const timeDiffMinutes = (currentTimestamp - lastLogin.timestamp) / 60000;
        return isFar && timeDiffMinutes < 60;
    }

    private isUnusualTime(timestamp: number) {
        const hour = new Date(timestamp).getHours();
        return hour >= 0 && hour <= 5; // Midnight to 5 AM is "unusual" for this simulation
    }

    private getRiskLevel(score: number): SecurityAlert['severity'] {
        if (score >= 90) return 'critical';
        if (score >= 75) return 'high';
        if (score >= 40) return 'medium';
        return 'low';
    }

    generateMockAlert(email: string): SecurityAlert {
        const score = 85 + Math.floor(Math.random() * 15);
        const alert: SecurityAlert = {
            id: Math.random().toString(36).substr(2, 9),
            email,
            riskScore: score,
            severity: score > 90 ? 'critical' : 'high',
            timestamp: Date.now(),
            details: "Unusual login pattern detected from a restricted region and unrecognized device.",
            location: "Russia",
            device: "Linux / Firefox"
        };

        // Save mock alert to DB
        fetch("http://localhost:5000/api/alerts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                user_email: alert.email,
                risk_score: alert.riskScore,
                severity: alert.severity,
                details: alert.details,
                location: alert.location,
                device: alert.device
            }),
        }).catch(err => console.error("Failed to save mock security alert:", err));

        return alert;
    }
}

export const aiSecurity = new AISecurityService();
