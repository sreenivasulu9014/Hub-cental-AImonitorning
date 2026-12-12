const ResendEndpoint = 'https://api.resend.com/emails';

function incidentEmailConfig() {
    if (!process.env.RESEND_API_KEY || !process.env.INCIDENT_EMAIL_FROM) return null;
    try {
        const url = new URL(process.env.APP_PUBLIC_URL || process.env.CORS_ORIGIN);
        if (url.protocol !== 'https:' || url.username || url.password) return null;
        return { origin: url.origin, from: process.env.INCIDENT_EMAIL_FROM, apiKey: process.env.RESEND_API_KEY };
    } catch {
        return null;
    }
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const formatDate = (value) => new Date(value).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
function formatDuration(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return [hours && `${hours}h`, minutes && `${minutes}m`, `${seconds % 60}s`].filter(Boolean).join(' ');
}

function buildIncidentEmail(incident, event, recipient, origin) {
    const recovered = event === 'UP';
    const color = recovered ? '#166534' : '#9f1239';
    const title = `${incident.monitor_name} is ${recovered ? 'up again' : 'down'}.`;
    const greeting = recipient.full_name ? `Hello ${recipient.full_name},` : 'Hello,';
    const summary = recovered
        ? 'A website check succeeded and NEXWATCH closed the incident.'
        : 'A website check failed and NEXWATCH opened an incident. We’ll email you when a check succeeds again.';
    const details = [
        ['Monitor', incident.monitor_name],
        ['Checked URL', incident.monitor_url],
        ['Detected issue', incident.error_message || 'A website check failed'],
        ['Started', formatDate(incident.started_at)]
    ];
    if (recovered) {
        details.push(['Resolved', formatDate(incident.resolved_at)], ['Duration', formatDuration(incident.duration_seconds)]);
    }
    const link = new URL(`/app/incidents?incident=${encodeURIComponent(incident.id)}`, origin).href;
    const table = details.map(([key, value]) => `<tr><th scope="row" style="padding:12px;text-align:left;vertical-align:top;border-bottom:1px solid #e2e8f0;color:#475569;font-weight:600;width:32%">${escapeHtml(key)}</th><td style="padding:12px;border-bottom:1px solid #e2e8f0;overflow-wrap:anywhere">${escapeHtml(value)}</td></tr>`).join('');
    return {
        subject: `[NEXWATCH] ${title}`.replace(/[\r\n]+/g, ' '),
        text: [greeting, summary, ...details.map(([key, value]) => `${key}: ${value}`), `View incident: ${link}`].join('\n\n'),
        html: `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f1f5f9;color:#0f172a;font-family:Arial,sans-serif"><div style="max-width:600px;margin:auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px"><div style="padding:26px 28px;background:#102d27;color:#fff;border-radius:16px 16px 0 0;font-weight:bold;letter-spacing:2px">NEXWATCH</div><div style="padding:28px"><p style="font-size:12px;color:${color};font-weight:bold;margin:0">${recovered ? 'RECOVERY' : 'OUTAGE'}</p><h1 style="font-size:27px;margin:8px 0 20px">${escapeHtml(title)}</h1><p>${escapeHtml(greeting)}</p><p style="line-height:1.55">${escapeHtml(summary)}</p><table style="font-size:14px;width:100%;border-collapse:collapse;background:#f8fafc;margin:22px 0">${table}</table><p><a href="${escapeHtml(link)}" style="display:inline-block;background:#166534;color:#fff;padding:13px 18px;text-decoration:none;border-radius:8px;font-weight:bold">View incident details</a></p><p style="margin-top:24px;font-size:12px;color:#475569">Sent to the NEXWATCH account that created this monitor.</p></div></div></body></html>`
    };
}

async function initializeIncidentEmailTable(connection) {
    await connection.execute(`CREATE TABLE IF NOT EXISTS uptime_incident_email (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        incident_id BIGINT NOT NULL,
        event ENUM('DOWN','UP') NOT NULL,
        recipient_id INT NOT NULL,
        email VARCHAR(254) NOT NULL,
        payload TEXT NOT NULL,
        attempts INT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        available_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        sent_at DATETIME NULL,
        UNIQUE KEY incident_event (incident_id, event),
        INDEX delivery_queue (sent_at, available_at, id),
        FOREIGN KEY (incident_id) REFERENCES uptime_incidents(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

async function queueIncidentEmail(connection, incident, monitor, event) {
    const config = incidentEmailConfig();
    if (!config || !monitor.created_by_user_id) return;
    const [[recipient]] = await connection.execute(
        "SELECT id, email, full_name FROM users WHERE id = ? AND team_id = ? AND is_active = 1 AND account_status <> 'SUSPENDED'",
        [monitor.created_by_user_id, monitor.team_id]
    );
    if (!recipient) return;
    const payload = buildIncidentEmail(incident, event, recipient, config.origin);
    await connection.execute(
        `INSERT INTO uptime_incident_email (incident_id, event, recipient_id, email, payload)
         VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = id`,
        [incident.id, event, recipient.id, recipient.email, JSON.stringify(payload)]
    );
}

let draining = false;
async function deliverIncidentEmails(pool) {
    const config = incidentEmailConfig();
    if (!config || draining) return;
    draining = true;
    try {
        const [rows] = await pool.execute(`
            SELECT q.id, q.email, q.payload, q.attempts
            FROM uptime_incident_email q
            JOIN uptime_incidents i ON i.id = q.incident_id
            JOIN uptime_monitors m ON m.id = i.monitor_id
            JOIN users u ON u.id = q.recipient_id AND u.id = m.created_by_user_id AND u.team_id = m.team_id AND u.email = q.email
            WHERE u.is_active = 1 AND u.account_status <> 'SUSPENDED'
              AND q.sent_at IS NULL AND q.attempts < 8 AND q.available_at <= NOW()
              AND q.created_at > DATE_SUB(NOW(), INTERVAL 20 HOUR)
              AND (q.event = 'DOWN' OR NOT EXISTS (
                  SELECT 1 FROM uptime_incident_email earlier
                  WHERE earlier.incident_id = q.incident_id AND earlier.event = 'DOWN'
                    AND earlier.sent_at IS NULL AND earlier.attempts < 8
                    AND earlier.created_at > DATE_SUB(NOW(), INTERVAL 20 HOUR)
              ))
            ORDER BY q.id LIMIT 8`);
        for (const entry of rows) {
            const [claim] = await pool.execute(`
                UPDATE uptime_incident_email SET attempts = attempts + 1, available_at = DATE_ADD(NOW(), INTERVAL 1 MINUTE)
                WHERE id = ? AND sent_at IS NULL AND attempts = ? AND available_at <= NOW()`, [entry.id, entry.attempts]);
            if (!claim.affectedRows) continue;
            try {
                const response = await fetch(ResendEndpoint, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${config.apiKey}`,
                        'Content-Type': 'application/json',
                        'Idempotency-Key': `nexwatch/incident-email/${entry.id}`
                    },
                    body: JSON.stringify({ from: config.from, to: [entry.email], ...JSON.parse(entry.payload) }),
                    signal: AbortSignal.timeout(10_000)
                });
                if (!response.ok) throw new Error(`delivery provider returned HTTP ${response.status}`);
                await pool.execute('UPDATE uptime_incident_email SET sent_at = NOW() WHERE id = ?', [entry.id]);
            } catch (error) {
                const waitSeconds = Math.min(3600, 60 * 2 ** entry.attempts);
                await pool.execute('UPDATE uptime_incident_email SET available_at = TIMESTAMPADD(SECOND, ?, NOW()) WHERE id = ? AND sent_at IS NULL', [waitSeconds, entry.id]);
                console.warn('[INCIDENT EMAIL] Delivery attempt failed:', error.message);
            }
            await new Promise((resolve) => setTimeout(resolve, 650));
        }
    } finally {
        draining = false;
    }
}

module.exports = { incidentEmailConfig, buildIncidentEmail, initializeIncidentEmailTable, queueIncidentEmail, deliverIncidentEmails };
