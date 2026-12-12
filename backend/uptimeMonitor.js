const express = require('express');
const { rateLimit } = require('express-rate-limit');
const axios = require('axios');
const tls = require('tls');
const https = require('https');
const dns = require('dns');
const net = require('net');
const { URL } = require('url');
const { incidentEmailConfig, initializeIncidentEmailTable, queueIncidentEmail, deliverIncidentEmails } = require('./incidentEmail');

const httpsAgent = new https.Agent({
    rejectUnauthorized: false // Allow reading status even when SSL has warnings, SSL check tracks validity separately
});
const strictHttpsAgent = new https.Agent({ rejectUnauthorized: true });
const monitorWriteLimiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many monitor updates or checks. Try again shortly.' }
});

function parseMonitorOptions(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('Invalid monitor options.');
    }
    const text = (entry, max) => {
        if (typeof entry !== 'string' || entry.trim().length > max) throw new Error('A monitor option exceeds its allowed length.');
        return entry.trim();
    };
    const group = text(value.group ?? '', 60);
    const tags = value.tags ?? [];
    const metadata = value.metadata ?? [];
    const statusGroups = value.status_groups ?? [];
    if (!Array.isArray(tags) || tags.length > 12 || !Array.isArray(metadata) || metadata.length > 12) {
        throw new Error('Choose up to 12 tags and 12 metadata fields.');
    }
    if (!Array.isArray(statusGroups) || statusGroups.length > 2 || statusGroups.some((group) => !['2xx', '3xx'].includes(group))) {
        throw new Error('Choose supported HTTP status ranges.');
    }
    if (metadata.some((entry) => !entry || typeof entry !== 'object' || Array.isArray(entry))) {
        throw new Error('Enter a key and value for each metadata field.');
    }
    const fields = metadata.map((entry) => ({ key: text(entry.key, 60), value: text(entry.value, 200) }));
    if (fields.some((entry) => !entry.key) || new Set(fields.map((entry) => entry.key.toLowerCase())).size !== fields.length) {
        throw new Error('Metadata keys must be present and unique.');
    }
    const slowThreshold = value.slow_threshold_ms ?? null;
    if (slowThreshold !== null && (!Number.isInteger(slowThreshold) || slowThreshold < 100 || slowThreshold > 30000)) {
        throw new Error('Enter a slow-response threshold between 100 and 30,000 ms.');
    }
    return {
        group, tags: [...new Set(tags.map((tag) => text(tag, 32)).filter(Boolean))],
        metadata: fields, status_groups: [...new Set(statusGroups)],
        check_tls: value.check_tls === true, follow_redirects: value.follow_redirects === true,
        slow_threshold_ms: slowThreshold,
    };
}

function readMonitorOptions(value) {
    try {
        return parseMonitorOptions(value ? JSON.parse(value) : {});
    } catch {
        return parseMonitorOptions({});
    }
}

function normalizeUrl(rawUrl) {
    let trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    if (!trimmed) return '';
    if (!/^https?:\/\//i.test(trimmed)) {
        trimmed = `https://${trimmed}`;
    }
    return trimmed.length <= 500 ? trimmed : '';
}

function isPublicAddress(address) {
    const family = net.isIP(address);
    if (family === 4) {
        const octets = address.split('.').map(Number);
        const [a, b] = octets;
        return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
            (a === 100 && b >= 64 && b <= 127) ||
            (a === 169 && b === 254) ||
            (a === 172 && b >= 16 && b <= 31) ||
            (a === 192 && (b === 0 || b === 168 || (b === 88 && octets[2] === 99))) ||
            (a === 198 && (b === 18 || b === 19 || b === 51)) ||
            (a === 203 && b === 0));
    }
    if (family === 6) {
        const normalized = address.toLowerCase();
        const [first, second = '0'] = normalized.split(':');
        const prefix = Number.parseInt(first, 16);
        const subnet = Number.parseInt(second || '0', 16);
        return prefix >= 0x2000 && prefix <= 0x3fff &&
            !(prefix === 0x2001 && (subnet < 0x200 || subnet === 0xdb8)) &&
            prefix !== 0x2002 && !(prefix === 0x3fff && subnet < 0x1000);
    }
    return false;
}

function safeLookup(hostname, options, callback) {
    dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
        if (error) return callback(error);
        if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
            const blocked = new Error('Monitor target resolves to a non-public IP address');
            blocked.code = 'EHOSTUNREACH';
            return callback(blocked);
        }
        if (options?.all) return callback(null, addresses);
        const selected = addresses.find((entry) => !options?.family || entry.family === options.family);
        if (!selected) {
            const unavailable = new Error('No address matches the requested IP family');
            unavailable.code = 'EAI_ADDRFAMILY';
            return callback(unavailable);
        }
        callback(null, selected.address, selected.family);
    });
}

async function validateMonitorUrl(rawUrl) {
    let parsed;
    try {
        parsed = new URL(normalizeUrl(rawUrl));
    } catch {
        throw new Error('Please enter a valid HTTP or HTTPS URL');
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw new Error('Only public HTTP/HTTPS URLs without embedded credentials can be monitored');
    }
    if (parsed.port && !['80', '443'].includes(parsed.port)) {
        throw new Error('Website monitors only support standard HTTP (80) and HTTPS (443) ports');
    }
    const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(hostname) && !isPublicAddress(hostname)) {
        throw new Error('Monitor target must use a public IP address');
    }
    await new Promise((resolve, reject) => {
        safeLookup(hostname, {}, (error) => {
            // Keep an unresolved site monitorable so DNS failures become real DOWN checks.
            // The request-time lookup still blocks private or reserved IPs.
            if (error && error.code !== 'ENOTFOUND' && error.code !== 'EAI_AGAIN') return reject(error);
            resolve();
        });
    });
    return parsed.toString();
}

/**
 * Inspect TLS/SSL certificate expiration and issuer for an HTTPS URL
 */
function inspectSSL(targetUrl) {
    return new Promise((resolve) => {
        try {
            const parsed = new URL(targetUrl);
            if (parsed.protocol !== 'https:') {
                return resolve({ ssl_valid: null, ssl_expires_at: null, ssl_days_remaining: null, ssl_issuer: null });
            }

            const port = parsed.port ? parseInt(parsed.port, 10) : 443;
            const socket = tls.connect(
                {
                    host: parsed.hostname,
                    port,
                    servername: parsed.hostname,
                    rejectUnauthorized: false,
                    timeout: 4500,
                    lookup: safeLookup
                },
                () => {
                    try {
                        const cert = socket.getPeerCertificate();
                        const authorized = socket.authorized;
                        socket.end();

                        if (!cert || !cert.valid_to) {
                            return resolve({ ssl_valid: 0, ssl_expires_at: null, ssl_days_remaining: null, ssl_issuer: null });
                        }

                        const expiresAt = new Date(cert.valid_to);
                        const now = new Date();
                        const daysRemaining = Math.ceil((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
                        const issuer = cert.issuer?.O || cert.issuer?.CN || 'Unknown CA';

                        resolve({
                            ssl_valid: authorized && daysRemaining > 0 ? 1 : 0,
                            ssl_expires_at: expiresAt.toISOString().slice(0, 19).replace('T', ' '),
                            ssl_days_remaining: daysRemaining,
                            ssl_issuer: String(issuer).slice(0, 250)
                        });
                    } catch {
                        socket.destroy();
                        resolve({ ssl_valid: null, ssl_expires_at: null, ssl_days_remaining: null, ssl_issuer: null });
                    }
                }
            );

            socket.setTimeout(4500, () => {
                socket.destroy();
                resolve({ ssl_valid: null, ssl_expires_at: null, ssl_days_remaining: null, ssl_issuer: null });
            });

            socket.on('error', () => {
                socket.destroy();
                resolve({ ssl_valid: 0, ssl_expires_at: null, ssl_days_remaining: null, ssl_issuer: null });
            });
        } catch {
            resolve({ ssl_valid: null, ssl_expires_at: null, ssl_days_remaining: null, ssl_issuer: null });
        }
    });
}

/**
 * Create MySQL tables for Live Uptime Monitoring and seed from existing sites table if empty
 */
async function initializeUptimeTables(pool) {
    const conn = await pool.getConnection();
    try {
        await conn.execute(`
            CREATE TABLE IF NOT EXISTS uptime_monitors (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(200) NOT NULL,
                url VARCHAR(500) NOT NULL,
                method VARCHAR(10) DEFAULT 'GET',
                check_interval INT DEFAULT 60,
                timeout_ms INT DEFAULT 10000,
                expected_status INT DEFAULT 200,
                is_paused TINYINT(1) DEFAULT 0,
                current_status ENUM('UP', 'DOWN', 'PAUSED', 'UNKNOWN') DEFAULT 'UNKNOWN',
                last_status_code INT NULL,
                last_response_time INT NULL,
                last_error VARCHAR(500) NULL,
                ssl_valid TINYINT(1) NULL,
                ssl_expires_at DATETIME NULL,
                ssl_days_remaining INT NULL,
                ssl_issuer VARCHAR(255) NULL,
                uptime_24h DECIMAL(5,2) DEFAULT 100.00,
                team_id INT NULL,
                created_by_user_id INT NULL,
                last_checked_at DATETIME NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_status (current_status),
                INDEX idx_paused (is_paused)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        for (const [column, definition] of [['team_id', 'INT NULL'], ['created_by_user_id', 'INT NULL'], ['monitor_options', 'TEXT NULL']]) {
            const [columns] = await conn.execute(`SHOW COLUMNS FROM uptime_monitors LIKE '${column}'`);
            if (!columns.length) await conn.execute(`ALTER TABLE uptime_monitors ADD COLUMN ${column} ${definition}`);
        }
        // Existing centrally managed monitors stay with the Infra team during the ownership migration.
        await conn.execute('UPDATE uptime_monitors SET team_id = 1 WHERE team_id IS NULL');

        await conn.execute(`
            CREATE TABLE IF NOT EXISTS uptime_checks (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                monitor_id INT NOT NULL,
                status ENUM('UP', 'DOWN') NOT NULL,
                status_code INT NULL,
                response_time_ms INT NULL,
                error_message VARCHAR(500) NULL,
                checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (monitor_id) REFERENCES uptime_monitors(id) ON DELETE CASCADE,
                INDEX idx_monitor_time (monitor_id, checked_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await conn.execute(`
            CREATE TABLE IF NOT EXISTS uptime_incidents (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                monitor_id INT NOT NULL,
                monitor_name VARCHAR(200) NOT NULL,
                monitor_url VARCHAR(500) NOT NULL,
                status ENUM('OPEN', 'RESOLVED') DEFAULT 'OPEN',
                error_message VARCHAR(500) NULL,
                status_code INT NULL,
                started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                resolved_at TIMESTAMP NULL,
                duration_seconds INT NULL,
                FOREIGN KEY (monitor_id) REFERENCES uptime_monitors(id) ON DELETE CASCADE,
                INDEX idx_incident_status (status, started_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await initializeIncidentEmailTable(conn);
        const [countRows] = await conn.execute('SELECT COUNT(*) AS cnt FROM uptime_monitors');
        if (countRows[0].cnt === 0) {
            try {
                const [existingSites] = await conn.execute('SELECT site_name, site_url, status FROM sites');
                if (existingSites.length > 0) {
                    for (const s of existingSites) {
                        const normalized = normalizeUrl(s.site_url);
                        if (!normalized) continue;
                        const isPaused = s.status === 'inactive' ? 1 : 0;
                        await conn.execute(
                            `INSERT INTO uptime_monitors (name, url, check_interval, is_paused, current_status)
                             VALUES (?, ?, 60, ?, ?)`,
                            [s.site_name || normalized, normalized, isPaused, isPaused ? 'PAUSED' : 'UNKNOWN']
                        );
                    }
                    console.log(`✅ Imported ${existingSites.length} sites into uptime_monitors`);
                }
            } catch (seedErr) {
                console.warn('⚠️ Could not import from sites table:', seedErr.message);
            }
        }

        console.log('✅ Uptime monitoring tables ready');
    } finally {
        conn.release();
    }
}

const activeChecks = new Set();

async function recordIncidentTransition(pool, monitor, url, status, error, statusCode = null) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [[owner]] = await connection.execute(
            'SELECT created_by_user_id, team_id FROM uptime_monitors WHERE id = ? FOR UPDATE', [monitor.id]
        );
        if (owner) {
            const [open] = await connection.execute(
                "SELECT id FROM uptime_incidents WHERE monitor_id = ? AND status = 'OPEN' FOR UPDATE", [monitor.id]
            );
            if (status === 'DOWN' && !open.length) {
                const [insert] = await connection.execute(
                    `INSERT INTO uptime_incidents (monitor_id, monitor_name, monitor_url, status, error_message, status_code)
                     VALUES (?, ?, ?, 'OPEN', ?, ?)`, [monitor.id, monitor.name, url, error || 'Site unreachable', statusCode]
                );
                const [[incident]] = await connection.execute('SELECT * FROM uptime_incidents WHERE id = ?', [insert.insertId]);
                await queueIncidentEmail(connection, incident, owner, 'DOWN');
            } else if (status === 'UP' && open.length) {
                await connection.execute(`
                    UPDATE uptime_incidents SET status = 'RESOLVED', resolved_at = NOW(),
                    duration_seconds = TIMESTAMPDIFF(SECOND, started_at, NOW())
                    WHERE monitor_id = ? AND status = 'OPEN'`, [monitor.id]);
                for (const { id } of open) {
                    const [[incident]] = await connection.execute('SELECT * FROM uptime_incidents WHERE id = ?', [id]);
                    await queueIncidentEmail(connection, incident, owner, 'UP');
                }
            }
        }
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

/**
 * Perform a live HTTP + SSL check for a single monitor and persist to MySQL
 */
async function checkSingleMonitor(pool, monitor) {
    if (!monitor || activeChecks.has(monitor.id)) return null;
    activeChecks.add(monitor.id);

    let targetUrl;
    try {
        targetUrl = await validateMonitorUrl(monitor.url);
    } catch (err) {
        const errorMessage = err.message || 'Invalid monitor target';
        try {
            await pool.execute(
                `INSERT INTO uptime_checks (monitor_id, status, status_code, response_time_ms, error_message)
                 VALUES (?, 'DOWN', NULL, NULL, ?)`,
                [monitor.id, errorMessage]
            );
            const [uptimeRows] = await pool.execute(
                `SELECT COUNT(*) AS total,
                        SUM(CASE WHEN status = 'UP' THEN 1 ELSE 0 END) AS up_count
                 FROM uptime_checks
                 WHERE monitor_id = ? AND checked_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
                [monitor.id]
            );
            const total = Number(uptimeRows[0]?.total || 0);
            const uptime24h = total ? Number(((Number(uptimeRows[0]?.up_count || 0) / total) * 100).toFixed(2)) : 100;
            await pool.execute(
                `UPDATE uptime_monitors SET current_status = 'DOWN', last_status_code = NULL,
                 last_response_time = NULL, last_error = ?, ssl_valid = NULL,
                 ssl_expires_at = NULL, ssl_days_remaining = NULL, ssl_issuer = NULL,
                 uptime_24h = ?, last_checked_at = NOW() WHERE id = ?`,
                [errorMessage, uptime24h, monitor.id]
            );
            await recordIncidentTransition(pool, monitor, normalizeUrl(monitor.url), 'DOWN', errorMessage);
        } catch (dbErr) {
            console.error(`[UPTIME] Could not save failed validation for monitor ${monitor.id}:`, dbErr.message);
        }
        activeChecks.delete(monitor.id);
        return { monitor_id: monitor.id, status: 'DOWN', error_message: errorMessage };
    }
    const timeoutMs = monitor.timeout_ms || 10000;
    const expectedStatus = monitor.expected_status || 200;
    const options = readMonitorOptions(monitor.monitor_options);

    let newStatus = 'DOWN';
    let statusCode = null;
    let responseTimeMs = null;
    let errorMessage = null;

    const startNs = process.hrtime.bigint();
    try {
        const origin = new URL(targetUrl).origin;
        const signal = AbortSignal.timeout(timeoutMs);
        let requestUrl = targetUrl;
        let response;
        for (let redirects = 0; ; redirects++) {
            response = await axios({
                method: monitor.method || 'GET',
                url: requestUrl,
                timeout: timeoutMs,
                signal,
                proxy: false,
                maxRedirects: 0,
                responseType: 'stream',
                httpsAgent: options.check_tls ? strictHttpsAgent : httpsAgent,
                lookup: safeLookup,
                validateStatus: () => true,
                headers: { 'User-Agent': 'NEXWATCH-UptimeMonitor/2.0' },
            });
            response.data.destroy();
            const location = response.headers.location;
            if (!options.follow_redirects || !location || ![301, 302, 303, 307, 308].includes(response.status)) break;
            const next = new URL(location, requestUrl);
            if (next.origin !== origin || next.username || next.password) break;
            if (redirects === 4) throw new Error('Too many same-origin redirects');
            requestUrl = next.toString();
        }
        const endNs = process.hrtime.bigint();
        responseTimeMs = Math.max(1, Math.round(Number(endNs - startNs) / 1e6));
        statusCode = response.status;

        const statusGroup = `${Math.floor(statusCode / 100)}xx`;
        const isExpected = options.status_groups.length ? options.status_groups.includes(statusGroup) : statusCode === expectedStatus;
        if (!isExpected) {
            errorMessage = `Unexpected HTTP status ${statusCode} ${response.statusText || ''}`.trim();
        } else if (options.slow_threshold_ms !== null && responseTimeMs > options.slow_threshold_ms) {
            errorMessage = `Response took ${responseTimeMs} ms (limit: ${options.slow_threshold_ms} ms)`;
        } else {
            newStatus = 'UP';
        }
    } catch (err) {
        const endNs = process.hrtime.bigint();
        responseTimeMs = Math.max(1, Math.round(Number(endNs - startNs) / 1e6));
        newStatus = 'DOWN';
        errorMessage = err.code ? `${err.code}: ${err.message}` : err.message;
        if (errorMessage && errorMessage.length > 480) {
            errorMessage = errorMessage.slice(0, 480);
        }
    }

    const sslInfo = await inspectSSL(targetUrl);

    try {
        await pool.execute(
            `INSERT INTO uptime_checks (monitor_id, status, status_code, response_time_ms, error_message)
             VALUES (?, ?, ?, ?, ?)`,
            [monitor.id, newStatus, statusCode, responseTimeMs, errorMessage]
        );

        const [uptimeRows] = await pool.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'UP' THEN 1 ELSE 0 END) AS up_count
             FROM uptime_checks
             WHERE monitor_id = ? AND checked_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
            [monitor.id]
        );
        const total = Number(uptimeRows[0]?.total || 0);
        const upCount = Number(uptimeRows[0]?.up_count || 0);
        const uptime24h = total > 0 ? Number(((upCount / total) * 100).toFixed(2)) : 100.0;

        await recordIncidentTransition(pool, monitor, targetUrl, newStatus, errorMessage, statusCode);

        await pool.execute(
            `UPDATE uptime_monitors
             SET current_status = ?,
                 last_status_code = ?,
                 last_response_time = ?,
                 last_error = ?,
                 ssl_valid = ?,
                 ssl_expires_at = ?,
                 ssl_days_remaining = ?,
                 ssl_issuer = ?,
                 uptime_24h = ?,
                 last_checked_at = NOW()
             WHERE id = ?`,
            [
                newStatus,
                statusCode,
                responseTimeMs,
                errorMessage,
                sslInfo.ssl_valid,
                sslInfo.ssl_expires_at,
                sslInfo.ssl_days_remaining,
                sslInfo.ssl_issuer,
                uptime24h,
                monitor.id
            ]
        );

        return {
            monitor_id: monitor.id,
            status: newStatus,
            status_code: statusCode,
            response_time_ms: responseTimeMs,
            error_message: errorMessage,
            uptime_24h: uptime24h,
            ...sslInfo
        };
    } catch (dbErr) {
        console.error(`[UPTIME] DB persist failed for ${targetUrl}:`, dbErr.message);
        return null;
    } finally {
        activeChecks.delete(monitor.id);
    }
}

let isBatchRunning = false;

async function runCheckBatch(pool, onlyDue = true, teamId = null) {
    if (isBatchRunning) return { skipped: true };
    isBatchRunning = true;
    try {
        let sql = onlyDue
            ? `SELECT * FROM uptime_monitors
               WHERE is_paused = 0
                 AND (last_checked_at IS NULL OR TIMESTAMPDIFF(SECOND, last_checked_at, NOW()) >= check_interval)`
            : `SELECT * FROM uptime_monitors WHERE is_paused = 0`;
        const params = [];
        if (teamId !== null) {
            sql += onlyDue ? ' AND team_id = ?' : ' AND team_id = ?';
            params.push(teamId);
        }

        const [monitors] = await pool.execute(sql, params);
        if (monitors.length === 0) return { checked: 0 };

        // Run checks in chunks of 5 for fast parallel probing without flooding sockets
        const chunkSize = 5;
        for (let i = 0; i < monitors.length; i += chunkSize) {
            const chunk = monitors.slice(i, i + chunkSize);
            await Promise.all(chunk.map((m) => checkSingleMonitor(pool, m)));
        }

        return { checked: monitors.length };
    } finally {
        isBatchRunning = false;
    }
}

let schedulerInterval = null;

function startUptimeScheduler(pool) {
    if (schedulerInterval) clearInterval(schedulerInterval);

    // Run first live check 2 seconds after boot
    setTimeout(() => {
        runCheckBatch(pool, false).catch((err) => console.error('[UPTIME] Initial check error:', err.message));
    }, 2000);

    // Poll due monitors every 15 seconds
    schedulerInterval = setInterval(() => {
        runCheckBatch(pool, true).catch((err) => console.error('[UPTIME] Scheduler error:', err.message));
        deliverIncidentEmails(pool).catch((err) => console.error('[INCIDENT EMAIL] Queue error:', err.code || err.name));
    }, 15000);

    // Trim checks older than 14 days once an hour
    setInterval(async () => {
        try {
            await pool.execute(`DELETE FROM uptime_checks WHERE checked_at < DATE_SUB(NOW(), INTERVAL 14 DAY)`);
            await pool.execute(`DELETE FROM uptime_incident_email WHERE created_at < DATE_SUB(NOW(), INTERVAL 7 DAY)`);
        } catch {
            // ignore cleanup errors
        }
    }, 3600000);

    console.log('⏱️  Live Uptime Scheduler active (15s tick)');
}

function createUptimeRouter(pool) {
    const router = express.Router();
    const isAdmin = (req) => ['super_admin', 'admin'].includes(req.user?.role);
    const visibleMonitor = async (req, id) => {
        const query = isAdmin(req)
            ? 'SELECT * FROM uptime_monitors WHERE id = ?'
            : 'SELECT * FROM uptime_monitors WHERE id = ? AND team_id = ?';
        const [rows] = await pool.execute(query, isAdmin(req) ? [id] : [id, req.user?.team_id]);
        return rows[0] || null;
    };
    const canWrite = (req, res) => {
        if (['super_admin', 'admin', 'user'].includes(req.user?.role)) return true;
        res.status(403).json({ error: 'Read-only accounts cannot change monitor configuration or start probes.' });
        return false;
    };

    // GET all monitors + summary + recent 30 check heartbeats
    router.get('/monitors', async (req, res) => {
        try {
            const [monitors] = await pool.execute(
                `SELECT * FROM uptime_monitors ${isAdmin(req) ? '' : 'WHERE team_id = ?'} ORDER BY FIELD(current_status, 'DOWN', 'UNKNOWN', 'UP', 'PAUSED'), name ASC`,
                isAdmin(req) ? [] : [req.user?.team_id]
            );

            // Fetch last 30 checks per monitor efficiently
            let recentChecks = [];
            let recentTotals = [];
            let incidentCount = 0;
            if (monitors.length) {
                const monitorIds = monitors.map(({ id }) => id);
                const placeholders = monitorIds.map(() => '?').join(', ');
                const [[checks], [totals], [[incidents]]] = await Promise.all([
                    pool.execute(`
                SELECT c.monitor_id, c.status, c.status_code, c.response_time_ms, c.error_message, c.checked_at
                FROM uptime_checks c
                INNER JOIN (
                    SELECT id FROM (
                        SELECT id, monitor_id,
                               ROW_NUMBER() OVER (PARTITION BY monitor_id ORDER BY checked_at DESC, id DESC) AS rn
                        FROM uptime_checks
                        WHERE monitor_id IN (${placeholders})
                    ) ranked WHERE rn <= 30
                ) top_c ON c.id = top_c.id
                ORDER BY c.checked_at ASC, c.id ASC
            `, monitorIds),
                    pool.execute(`
                        SELECT monitor_id, COUNT(*) AS total, SUM(status = 'UP') AS successful
                        FROM uptime_checks
                        WHERE monitor_id IN (${placeholders}) AND checked_at >= NOW() - INTERVAL 1 DAY
                        GROUP BY monitor_id
                    `, monitorIds),
                    pool.execute(`
                        SELECT COUNT(*) AS total FROM uptime_incidents
                        WHERE monitor_id IN (${placeholders}) AND started_at >= NOW() - INTERVAL 1 DAY
                    `, monitorIds),
                ]);
                recentChecks = checks;
                recentTotals = totals;
                incidentCount = Number(incidents.total);
            }

            const checksByMonitor = new Map();
            for (const chk of recentChecks) {
                if (!checksByMonitor.has(chk.monitor_id)) checksByMonitor.set(chk.monitor_id, []);
                checksByMonitor.get(chk.monitor_id).push(chk);
            }

            const totalsByMonitor = new Map(recentTotals.map((row) => [row.monitor_id, row]));
            const checkCount = recentTotals.reduce((total, row) => total + Number(row.total), 0);
            const successfulChecks = recentTotals.reduce((total, row) => total + Number(row.successful), 0);
            const enriched = monitors.map((m) => ({
                ...m,
                measured_uptime_24h: totalsByMonitor.has(m.id)
                    ? 100 * Number(totalsByMonitor.get(m.id).successful) / Number(totalsByMonitor.get(m.id).total)
                    : null,
                recent_checks: checksByMonitor.get(m.id) || []
            }));

            const upCount = enriched.filter((m) => m.current_status === 'UP').length;
            const downCount = enriched.filter((m) => m.current_status === 'DOWN').length;
            const pausedCount = enriched.filter((m) => m.is_paused === 1 || m.current_status === 'PAUSED').length;
            const validLatencies = enriched
                .filter((m) => m.last_response_time != null && m.current_status === 'UP')
                .map((m) => Number(m.last_response_time));
            const avgResponseTime = validLatencies.length > 0
                ? Math.round(validLatencies.reduce((a, b) => a + b, 0) / validLatencies.length)
                : 0;
            const avgUptime = enriched.length > 0
                ? Number((enriched.reduce((acc, m) => acc + Number(m.uptime_24h || 100), 0) / enriched.length).toFixed(2))
                : 100;
            const sslExpiringSoon = enriched.filter(
                (m) => m.ssl_days_remaining !== null && m.ssl_days_remaining <= 30
            ).length;

            res.json({
                summary: {
                    total: enriched.length,
                    up: upCount,
                    down: downCount,
                    paused: pausedCount,
                    avg_response_time: avgResponseTime,
                    overall_uptime: avgUptime,
                    measured_uptime_24h: checkCount ? 100 * successfulChecks / checkCount : null,
                    checks_24h: checkCount,
                    incidents_24h: incidentCount,
                    ssl_expiring_soon: sslExpiringSoon
                },
                monitors: enriched
            });
        } catch (err) {
            console.error('[UPTIME] GET /monitors error:', err.message);
            res.status(500).json({ error: 'Failed to load monitors' });
        }
    });

    // POST add new monitor and immediately run first live check
    router.post('/monitors', monitorWriteLimiter, async (req, res) => {
        if (!canWrite(req, res)) return;
        const { name, url, method, check_interval, timeout_ms, expected_status, monitor_options } = req.body;
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 120 || typeof url !== 'string') {
            return res.status(400).json({ error: 'Monitor name and valid URL are required' });
        }

        let normalized;
        let options;
        try {
            options = parseMonitorOptions(monitor_options === undefined ? {} : monitor_options);
            normalized = await validateMonitorUrl(url);
        } catch (err) {
            return res.status(400).json({ error: err.message });
        }

        const interval = Number(check_interval || 60);
        const timeout = Number(timeout_ms || 10000);
        const expected = Number(expected_status || 200);
        const allowedIntervals = [30, 60, 120, 300, 600, 900, 1800];
        if (!allowedIntervals.includes(interval)) return res.status(400).json({ error: 'Choose a supported check interval.' });
        if (!Number.isInteger(timeout) || timeout < 2000 || timeout > 30000) return res.status(400).json({ error: 'Timeout must be between 2 and 30 seconds.' });
        if (!Number.isInteger(expected) || expected < 100 || expected > 599) return res.status(400).json({ error: 'Expected HTTP status must be between 100 and 599.' });
        const requestMethod = String(method || 'GET').toUpperCase();
        if (!['GET', 'HEAD'].includes(requestMethod)) return res.status(400).json({ error: 'Only GET and HEAD checks are supported.' });

        try {
            const [result] = await pool.execute(
                `INSERT INTO uptime_monitors (name, url, method, check_interval, timeout_ms, expected_status, current_status, team_id, created_by_user_id, monitor_options)
                 VALUES (?, ?, ?, ?, ?, ?, 'UNKNOWN', ?, ?, ?)`,
                [
                    name.trim(),
                    normalized,
                    requestMethod,
                    interval,
                    timeout,
                    expected,
                    req.user?.team_id || null,
                    req.user?.id || null,
                    JSON.stringify(options)
                ]
            );

            const [rows] = await pool.execute('SELECT * FROM uptime_monitors WHERE id = ?', [result.insertId]);
            const monitor = rows[0];
            await checkSingleMonitor(pool, monitor);
            const [updated] = await pool.execute('SELECT * FROM uptime_monitors WHERE id = ?', [result.insertId]);
            res.status(201).json(updated[0]);
        } catch (err) {
            console.error('[UPTIME] POST /monitors error:', err.message);
            res.status(500).json({ error: 'Failed to add monitor' });
        }
    });

    // PUT update monitor or toggle pause
    router.put('/monitors/:id', monitorWriteLimiter, async (req, res) => {
        if (!canWrite(req, res)) return;
        const { id } = req.params;
        const { name, url, method, check_interval, timeout_ms, expected_status, is_paused, monitor_options } = req.body;
        if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 120)) {
            return res.status(400).json({ error: 'Enter a monitor name of up to 120 characters.' });
        }

        try {
            const existing = await visibleMonitor(req, id);
            if (!existing) return res.status(404).json({ error: 'Monitor not found' });

            const updates = [];
            const params = [];
            if (monitor_options !== undefined) {
                try {
                    params.push(JSON.stringify(parseMonitorOptions(monitor_options)));
                    updates.push('monitor_options = ?');
                } catch (err) {
                    return res.status(400).json({ error: err.message });
                }
            }

            if (name !== undefined) { updates.push('name = ?'); params.push(name.trim()); }
            if (url !== undefined) {
                try {
                    updates.push('url = ?');
                    params.push(await validateMonitorUrl(url));
                } catch (err) {
                    return res.status(400).json({ error: err.message });
                }
            }
            if (check_interval !== undefined) {
                const interval = Number(check_interval);
                if (![30, 60, 120, 300, 600, 900, 1800].includes(interval)) return res.status(400).json({ error: 'Choose a supported check interval.' });
                updates.push('check_interval = ?'); params.push(interval);
            }
            if (timeout_ms !== undefined) {
                const timeout = Number(timeout_ms);
                if (!Number.isInteger(timeout) || timeout < 2000 || timeout > 30000) return res.status(400).json({ error: 'Timeout must be between 2 and 30 seconds.' });
                updates.push('timeout_ms = ?'); params.push(timeout);
            }
            if (expected_status !== undefined) {
                const expected = Number(expected_status);
                if (!Number.isInteger(expected) || expected < 100 || expected > 599) return res.status(400).json({ error: 'Expected HTTP status must be between 100 and 599.' });
                updates.push('expected_status = ?'); params.push(expected);
            }
            if (method !== undefined) {
                const requestMethod = String(method).toUpperCase();
                if (!['GET', 'HEAD'].includes(requestMethod)) return res.status(400).json({ error: 'Only GET and HEAD checks are supported.' });
                updates.push('method = ?'); params.push(requestMethod);
            }
            if (is_paused !== undefined) {
                const pausedVal = is_paused ? 1 : 0;
                updates.push('is_paused = ?');
                params.push(pausedVal);
                updates.push('current_status = ?');
                params.push(pausedVal ? 'PAUSED' : 'UNKNOWN');
            }

            if (updates.length > 0) {
                params.push(id);
                const ownerClause = isAdmin(req) ? '' : ' AND team_id = ?';
                if (!isAdmin(req)) params.push(req.user?.team_id || null);
                await pool.execute(`UPDATE uptime_monitors SET ${updates.join(', ')} WHERE id = ?${ownerClause}`, params);
            }

            const updatedMonitor = await visibleMonitor(req, id);
            if (is_paused === false || is_paused === 0) {
                await checkSingleMonitor(pool, updatedMonitor);
            }
            res.json(await visibleMonitor(req, id));
        } catch (err) {
            console.error('[UPTIME] PUT /monitors/:id error:', err.message);
            res.status(500).json({ error: 'Failed to update monitor' });
        }
    });

    // DELETE monitor
    router.delete('/monitors/:id', async (req, res) => {
        if (!canWrite(req, res)) return;
        try {
            if (!await visibleMonitor(req, req.params.id)) return res.status(404).json({ error: 'Monitor not found' });
            const query = isAdmin(req) ? 'DELETE FROM uptime_monitors WHERE id = ?' : 'DELETE FROM uptime_monitors WHERE id = ? AND team_id = ?';
            await pool.execute(query, isAdmin(req) ? [req.params.id] : [req.params.id, req.user?.team_id]);
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ error: 'Failed to delete monitor' });
        }
    });

    // POST check single monitor immediately
    router.post('/monitors/:id/check', monitorWriteLimiter, async (req, res) => {
        if (!canWrite(req, res)) return;
        try {
            const monitor = await visibleMonitor(req, req.params.id);
            if (!monitor) return res.status(404).json({ error: 'Monitor not found' });

            const result = await checkSingleMonitor(pool, monitor);
            res.json({ monitor: await visibleMonitor(req, req.params.id), check: result });
        } catch (err) {
            res.status(500).json({ error: 'Live check failed' });
        }
    });

    // POST check all active monitors now
    router.post('/check-all', monitorWriteLimiter, async (req, res) => {
        if (!canWrite(req, res)) return;
        try {
            const result = await runCheckBatch(pool, false, isAdmin(req) ? null : req.user?.team_id);
            res.json({ success: true, ...result });
        } catch (err) {
            res.status(500).json({ error: 'Batch check failed' });
        }
    });

    // GET monitor detail history & incidents
    router.get('/monitors/:id/history', async (req, res) => {
        try {
            const monitor = await visibleMonitor(req, req.params.id);
            if (!monitor) return res.status(404).json({ error: 'Monitor not found' });

            const [checks] = await pool.execute(
                `SELECT * FROM uptime_checks WHERE monitor_id = ? ORDER BY checked_at DESC, id DESC LIMIT 100`,
                [req.params.id]
            );

            const [incidents] = await pool.execute(
                `SELECT * FROM uptime_incidents WHERE monitor_id = ? ORDER BY started_at DESC LIMIT 25`,
                [req.params.id]
            );

            res.json({
                monitor,
                checks: checks.reverse(),
                incidents
            });
        } catch (err) {
            res.status(500).json({ error: 'Failed to load history' });
        }
    });

    // GET all incidents
    router.get('/incidents', async (req, res) => {
        const incidentId = req.query.incident;
        if (incidentId !== undefined && (typeof incidentId !== 'string' || !/^[1-9][0-9]{0,18}$/.test(incidentId))) {
            return res.status(400).json({ error: 'Invalid incident ID' });
        }
        try {
            const filters = [];
            const parameters = [];
            if (!isAdmin(req)) {
                filters.push('m.team_id = ?');
                parameters.push(req.user.team_id);
            }
            if (incidentId) {
                filters.push('i.id = ?');
                parameters.push(incidentId);
            }
            const [rows] = await pool.execute(`
                SELECT i.* FROM uptime_incidents i
                INNER JOIN uptime_monitors m ON m.id = i.monitor_id
                ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}
                ORDER BY FIELD(i.status, 'OPEN', 'RESOLVED'), i.started_at DESC
                LIMIT 100
            `, parameters);
            res.json(rows);
        } catch (err) {
            res.status(500).json({ error: 'Failed to load incidents' });
        }
    });

    // GET uptime service health
    router.get('/status', async (req, res) => {
        try {
            const query = isAdmin(req) ? 'SELECT COUNT(*) AS count FROM uptime_monitors' : 'SELECT COUNT(*) AS count FROM uptime_monitors WHERE team_id = ?';
            const [cnt] = await pool.execute(query, isAdmin(req) ? [] : [req.user?.team_id]);
            res.json({
                status: 'operational',
                database: 'mysql-connected',
                total_monitors: cnt[0].count,
                scheduler_active: Boolean(schedulerInterval),
                incident_email_configured: Boolean(incidentEmailConfig()),
                timestamp: new Date().toISOString()
            });
        } catch (err) {
            res.status(500).json({ status: 'degraded', error: err.message });
        }
    });

    return router;
}

module.exports = {
    initializeUptimeTables,
    createUptimeRouter,
    startUptimeScheduler
};
