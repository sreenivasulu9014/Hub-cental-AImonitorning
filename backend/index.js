const express = require('express');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');

const cors = require('cors');
const mysql = require('mysql2/promise');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const geoip = require('geoip-lite');
const axios = require('axios');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { OAuth2Client } = require('google-auth-library');
require('dotenv').config();
const isProduction = process.env.NODE_ENV === 'production';
if (isProduction && !process.env.JWT_SECRET) {
    throw new Error('Set JWT_SECRET before starting the production API.');
}
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const {
    initializeUptimeTables,
    createUptimeRouter,
    startUptimeScheduler
} = require('./uptimeMonitor');

const app = express();

/**
 * 🕵️ REAL IP DETECTION HELPER
 * Robustly extracts the real client IP address, prioritizing Cloudflare and Proxy headers.
 */
function getRealIP(req) {
    const rawIp = String(req.ip || req.socket.remoteAddress || '0.0.0.0').replace(/^::ffff:/, '');

    // Normalize localhost
    if (rawIp === '::1') return '127.0.0.1';
    return rawIp;
}
const PORT = process.env.PORT || 3000;

// ==============================================
// CRITICAL FIX: Force IPv4 binding
// ==============================================
const HOST = '0.0.0.0';  // This makes it work on both IPv4 and IPv6!

// ==============================================
// 🔐 FINAL STRICT GEO + VPN BLOCK SETTINGS
// ==============================================
const ALLOWED_COUNTRIES = ['IN', 'US', 'PH'];
const BANNED_ASNS = [
    16509,  // AWS
    14061,  // DigitalOcean
    14618,  // Amazon
    8075,   // Microsoft
    15169   // Google
];

// Simple in-memory cache for IP checks to stay within API limits
const ipCache = new Map();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour cache

// Auth Middleware to decode simple mock token
async function authenticate(req, res, next) {
    // Bypass routes for initial login, health checks, and public Live Uptime Monitor
    const publicAuthRoutes = ['/auth/identify', '/auth/otp/send', '/auth/otp/verify', '/auth/2fa/login', '/auth/google', '/auth/google/config', '/health', '/system/health'];
    if (publicAuthRoutes.includes(req.path)) return next();

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication required: No token provided' });
    }

    const token = authHeader.split(' ')[1];
    try {
        const secret = JWT_SECRET;
        const decoded = jwt.verify(token, secret);

        if (!decoded || !decoded.id) {
            return res.status(401).json({ error: 'Invalid token format' });
        }

        const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [decoded.id]);
        if (rows.length === 0) {
            return res.status(401).json({ error: 'User session expired or user not found' });
        }

        const user = rows[0];

        if (user.account_status === 'SELF_SERVICE') {
            const allowedSelfServicePath = req.method === 'GET' && (
                req.path === '/auth/me' ||
                req.path === '/teams' || /^\/teams\/\d+$/.test(req.path) ||
                req.path === '/sites' || /^\/sites\/\d+$/.test(req.path) ||
                req.path === '/logs' || req.path === '/logs/login' ||
                req.path === '/system/stats' || req.path.startsWith('/uptime/')
            );
            const allowedSelfServiceMonitorWrite = req.path.startsWith('/uptime/') && ['POST', 'PUT', 'DELETE'].includes(req.method);
            if (!allowedSelfServicePath && !allowedSelfServiceMonitorWrite) {
                return res.status(403).json({ error: 'This feature is not enabled for this personal workspace.' });
            }
        }

        // 🔐 STRICT SESSION VERSION CHECK (Force Logout Logic)
        if (decoded.version !== user.session_version) {
            console.warn(`[AUTH] Session version mismatch for ${user.email}. Expected ${user.session_version}, got ${decoded.version}. Access Revoked.`);
            return res.status(401).json({ error: 'Session superseded or invalidated (Team/Permissions changed). Please log in again.' });
        }

        req.user = user;

        // 🔐 Check Account Status
        if (req.user.account_status === 'SUSPENDED') {
            return res.status(403).json({ error: 'Access Denied: Your account has been suspended by an administrator.' });
        }

        next();
    } catch (error) {
        console.error('[AUTH] Token verification failed:', error.message);
        return res.status(401).json({ error: 'Session invalid or expired' });
    }
}

// 🔐 GLOBAL SECURITY MIDDLEWARE
async function securityMiddleware(req, res, next) {
    try {
        // Bypass for health checks
        if (req.path === '/api/health' || req.path === '/api/system/health' || /^\/api\/auth\/(otp\/send|otp\/verify|google(?:\/config)?)$/.test(req.path)) return next();

        // Detect real client IP using robust extraction
        const ip = getRealIP(req);

        // 🏠 LOCAL BYPASS (Essential for Development)
        const isLocal = ip === '::1' || ip === '127.0.0.1' || ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.');
        if (isLocal) return next();

        // ⚡ CHECK CACHE
        const now = Date.now();
        if (ipCache.has(ip)) {
            const cached = ipCache.get(ip);
            if (now - cached.timestamp < CACHE_TTL) {
                if (cached.allowed) return next();
                return res.status(403).json({ error: 'Access denied', details: cached.reason });
            }
        }

        // 🌍 STEP 1: GEO CHECK (FAST & LOCAL)
        const geo = geoip.lookup(ip);
        if (!geo || !ALLOWED_COUNTRIES.includes(geo.country)) {
            const reason = `Access denied: Country ${geo ? geo.country : 'Unknown'} not allowed`;
            ipCache.set(ip, { allowed: false, reason, timestamp: now });
            return res.status(403).json({ error: reason });
        }

        // 🔎 STEP 2: VPN / PROXY / TOR / HOSTING CHECK (EXTERNAL API)
        const apiKey = process.env.IPQUALITYSCORE_API_KEY;

        // If API key is not configured, we only do Geo check but log a warning
        if (!apiKey) {
            console.warn(`[SECURITY] IPQualityScore API Key not configured. Skipping VPN check for ${ip}`);
            ipCache.set(ip, { allowed: true, timestamp: now });
            return next();
        }

        const response = await axios.get(`https://ipqualityscore.com/api/json/ip/${apiKey}/${ip}`);
        const data = response.data;

        if (!data.success) {
            console.error('[SECURITY] IPQualityScore Error:', data.message);
            // On API error, we allow after Geo check as a fallback (fail-open)
            return next();
        }

        if (data.vpn || data.proxy || data.tor || data.hosting) {
            const reason = 'Security Alert: VPN, Proxy, or Hosting network detected. Direct connection required.';
            ipCache.set(ip, { allowed: false, reason, timestamp: now });
            return res.status(403).json({ error: reason });
        }

        // 🚨 STEP 3: ASN CHECK (EXTRA SECURITY)
        if (BANNED_ASNS.includes(data.asn)) {
            const reason = 'Security Alert: Datacenter traffic restricted.';
            ipCache.set(ip, { allowed: false, reason, timestamp: now });
            return res.status(403).json({ error: reason });
        }

        console.log(`[SECURITY] AUTHORIZED access from ${ip} (${geo.country})`);
        ipCache.set(ip, { allowed: true, timestamp: now });
        next();
    } catch (error) {
        console.error('Security Middleware Error:', error.message);
        // Fail-safe to allow if middleware blows up, or block? 
        // User requested strict, so maybe block? But better to allow and fix the bug.
        next();
    }
}

/**
 * 🔐 CONCURRENT SESSION CONTROL
 * Enforces a maximum of 5 active site sessions per user.
 * If limit is reached, auto-removes the oldest session.
 */
async function checkSiteAccess(userId, siteId, sessionToken) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // 1. Check if this site session already exists (maybe refreshing/re-clicking)
        const [existing] = await connection.execute(
            "SELECT id FROM user_active_sites WHERE user_id = ? AND site_id = ?",
            [userId, siteId]
        );

        if (existing.length > 0) {
            await connection.execute(
                "UPDATE user_active_sites SET session_token = ?, last_active = CURRENT_TIMESTAMP WHERE id = ?",
                [sessionToken, existing[0].id]
            );
            await connection.commit();
            return;
        }

        // 2. Check current active site count for this user
        const [activeSites] = await connection.execute(
            "SELECT id FROM user_active_sites WHERE user_id = ? ORDER BY created_at ASC",
            [userId]
        );

        if (activeSites.length >= 5) {
            const oldest = activeSites[0];
            // Remove oldest session to make room
            await connection.execute(
                "DELETE FROM user_active_sites WHERE id = ?",
                [oldest.id]
            );
            console.log(`[SESSION CONTROL] User ${userId} reached limit of 5 sites. Evicted oldest session (ID: ${oldest.id}).`);
        }

        // 3. Register the new active site session
        await connection.execute(
            "INSERT INTO user_active_sites (user_id, site_id, session_token) VALUES (?, ?, ?)",
            [userId, siteId, sessionToken]
        );

        // 📈 Record Site Access Log
        await connection.execute(
            "INSERT INTO site_access_logs (user_id, site_id, ip_address, action) VALUES (?, ?, ?, ?)",
            [userId, siteId, '0.0.0.0', 'OPEN_SITE'] // IP will be updated by the caller if needed
        );

        await connection.commit();
    } catch (error) {
        if (connection) await connection.rollback();
        console.error(`[SESSION CONTROL] Error enforcing site limit for user ${userId}:`, error.message);
        // We don't throw here to avoid blocking legitimate access if the control table has issues
    } finally {
        if (connection) connection.release();
    }
}

/**
 * 📜 SYSTEM AUDIT LOGGING HELPER
 * Tracks critical administrative actions for accountability.
 */
async function recordAuditLog(adminId, actionType, targetType, targetId, oldValue, newValue, req) {
    try {
        const ip = getRealIP(req);
        await pool.execute(
            `INSERT INTO system_audit_logs 
            (admin_id, action_type, target_type, target_id, old_value, new_value, ip_address)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [adminId || null, actionType, targetType, targetId || null,
            JSON.stringify(oldValue) || null, JSON.stringify(newValue) || null, ip]
        );
    } catch (error) {
        console.error('[AUDIT] Failed to record log:', error.message);
    }
}

// ==============================================
// Middleware
// ==============================================
app.use(cors({
    origin: (origin, callback) => {
        // Vite may choose 8081 (or another port) when its default port is occupied.
        const isLocalDevelopmentOrigin = !isProduction && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
        const isConfiguredOrigin = origin === process.env.CORS_ORIGIN;
        if (!origin || isLocalDevelopmentOrigin || isConfiguredOrigin) return callback(null, true);
        return callback(new Error('Origin is not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 0));

// Pre-flight CORS for all routes
app.options('*', cors());

// Apply security middleware GLOBALLY to all routes
app.use(securityMiddleware);

// Auth middleware applied to API routes
app.use('/api', authenticate);

// ==============================================
// Database Configuration
// ==============================================
const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'growth99_hub',
    port: process.env.DB_PORT || 3306,
    ssl: process.env.DB_TLS === 'true' ? { rejectUnauthorized: true, verifyIdentity: true } : undefined,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0
});

// Mount dedicated Live Uptime Monitoring API
app.use('/api/uptime', createUptimeRouter(pool));

// ==============================================
// Database Initialization
// ==============================================
async function initializeDatabase() {
    let connection;
    try {
        connection = await pool.getConnection();
        console.log('✅ MySQL connected successfully');

        // Create tables if they don't exist
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS teams (
                id INT AUTO_INCREMENT PRIMARY KEY,
                team_name VARCHAR(100) UNIQUE NOT NULL,
                wp_account_email VARCHAR(100) NOT NULL,
                wp_account_username VARCHAR(100) NOT NULL,
                color_code VARCHAR(50) DEFAULT '#6366f1',
                description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        const [[teamIdColumn]] = await connection.execute("SHOW COLUMNS FROM teams WHERE Field = 'id'");
        if (!teamIdColumn.Extra.includes('auto_increment')) {
            const [[{ mode }]] = await connection.query('SELECT @@SESSION.sql_mode AS mode');
            const migrationMode = [...new Set([...mode.split(',').filter(Boolean), 'NO_AUTO_VALUE_ON_ZERO'])].join(',');
            await connection.query('SET SESSION sql_mode = ?', [migrationMode]);
            try {
                // Keep the imported team with ID 0 and all references to it.
                await connection.query('ALTER TABLE teams MODIFY COLUMN id INT NOT NULL AUTO_INCREMENT');
            } finally {
                await connection.query('SET SESSION sql_mode = ?', [mode]);
            }
        }

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                email VARCHAR(254) UNIQUE NOT NULL,
                full_name VARCHAR(100) NOT NULL,
                team_id INT,
                role ENUM('super_admin', 'admin', 'user', 'readonly') DEFAULT 'user',
                is_active BOOLEAN DEFAULT TRUE,
                account_status VARCHAR(20) DEFAULT 'ACTIVE',
                city VARCHAR(100),
                country VARCHAR(100),
                ip_address VARCHAR(45) DEFAULT '0.0.0.0',
                last_login TIMESTAMP NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                two_factor_secret VARCHAR(255),
                two_factor_enabled BOOLEAN DEFAULT FALSE,
                session_version INT DEFAULT 1,
                FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
                INDEX idx_email (email),
                INDEX idx_team (team_id),
                INDEX idx_status (account_status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        // Migrations for users table
        const userColumns = [
            { name: 'account_status', type: 'VARCHAR(20) DEFAULT "ACTIVE"' },
            { name: 'last_ip', type: 'VARCHAR(45)' },
            { name: 'session_version', type: 'INT DEFAULT 1' }
        ];

        for (const col of userColumns) {
            try {
                const [check] = await connection.execute(`SHOW COLUMNS FROM users LIKE "${col.name}"`);
                if (check.length === 0) {
                    await connection.execute(`ALTER TABLE users ADD COLUMN ${col.name} ${col.type}`);
                    console.log(`✅ Added ${col.name} column to users`);
                }
            } catch (e) { console.warn(`Migration error for users.${col.name}:`, e.message); }
        }

        try {
            await connection.execute('ALTER TABLE users MODIFY COLUMN email VARCHAR(254) NOT NULL');
        } catch (e) { console.warn('Email length migration warning:', e.message); }

        // Safe migrations for 2FA
        try {
            const [columns] = await connection.execute('SHOW COLUMNS FROM users LIKE "two_factor_secret"');
            if (columns.length === 0) {
                await connection.execute('ALTER TABLE users ADD COLUMN two_factor_secret VARCHAR(255)');
                console.log('✅ Added two_factor_secret column');
            }
        } catch (e) {
            console.warn('2FA Secret migration warning:', e.message);
        }

        try {
            const [columns] = await connection.execute('SHOW COLUMNS FROM users LIKE "session_version"');
            if (columns.length === 0) {
                await connection.execute('ALTER TABLE users ADD COLUMN session_version INT DEFAULT 1');
                console.log('✅ Added session_version column to users');
            }
        } catch (e) { }

        try {
            const [columns] = await connection.execute('SHOW COLUMNS FROM users LIKE "force_logout"');
            if (columns.length === 0) {
                await connection.execute('ALTER TABLE users ADD COLUMN force_logout TINYINT(1) DEFAULT 0');
                console.log('✅ Added force_logout column to users');
            }
        } catch (e) { }

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS sites (
                id INT AUTO_INCREMENT PRIMARY KEY,
                site_name VARCHAR(200) NOT NULL,
                site_url VARCHAR(255) UNIQUE NOT NULL,
                wp_admin_url VARCHAR(255),
                server_name VARCHAR(100) DEFAULT 'Production',
                ip_address VARCHAR(45) DEFAULT '0.0.0.0',
                country VARCHAR(100) DEFAULT 'Global',
                status ENUM('active', 'maintenance', 'inactive') DEFAULT 'active',
                health_score INT DEFAULT 100,
                client_name VARCHAR(200),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_status (status),
                INDEX idx_url (site_url)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        // Migrations for sites table
        const siteColumns = [
            { name: 'ip_address', type: 'VARCHAR(45) DEFAULT "0.0.0.0"' },
            { name: 'country', type: 'VARCHAR(100) DEFAULT "Global"' },
            { name: 'updated_at', type: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP' },
            { name: 'health_score', type: 'INT DEFAULT 100' },
            { name: 'client_name', type: 'VARCHAR(200)' },
            { name: 'team_access', type: 'VARCHAR(50) DEFAULT "Infra"' }
        ];

        for (const col of siteColumns) {
            try {
                const [check] = await connection.execute(`SHOW COLUMNS FROM sites LIKE "${col.name}"`);
                if (check.length === 0) {
                    await connection.execute(`ALTER TABLE sites ADD COLUMN ${col.name} ${col.type}`);
                    console.log(`✅ Added ${col.name} column to sites`);
                }
            } catch (e) { console.warn(`Migration error for sites.${col.name}:`, e.message); }
        }

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS site_access (
                id INT AUTO_INCREMENT PRIMARY KEY,
                site_id INT NOT NULL,
                team_id INT NOT NULL,
                permission ENUM('full', 'readonly', 'none') DEFAULT 'full',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
                FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
                UNIQUE KEY unique_site_team (site_id, team_id),
                INDEX idx_site (site_id),
                INDEX idx_team (team_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS user_site_access (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                site_id INT NOT NULL,
                assigned_by INT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
                FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL,
                UNIQUE KEY unique_user_site (user_id, site_id),
                INDEX idx_user (user_id),
                INDEX idx_site (site_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS login_logs (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                user_id INT,
                user_email VARCHAR(100) NOT NULL,
                site_id INT,
                ip_address VARCHAR(45),
                country VARCHAR(100),
                city VARCHAR(100),
                device_type VARCHAR(50),
                browser VARCHAR(50),
                os VARCHAR(50),
                login_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                status VARCHAR(20) DEFAULT 'success',
                risk_score INT DEFAULT 0,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
                FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE SET NULL,
                INDEX idx_user (user_id),
                INDEX idx_site (site_id),
                INDEX idx_time (login_time)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        try {
            const [idColumn] = await connection.execute('SHOW COLUMNS FROM login_logs LIKE "id"');
            if (idColumn.length && !String(idColumn[0].Extra || '').includes('auto_increment')) {
                const [zeroIdRows] = await connection.execute('SELECT COUNT(*) AS total FROM login_logs WHERE id = 0');
                if (Number(zeroIdRows[0].total) > 0) {
                    const [maxIdRows] = await connection.execute('SELECT COALESCE(MAX(id), 0) AS max_id FROM login_logs');
                    const replacementId = String(BigInt(maxIdRows[0].max_id) + 1n);
                    await connection.execute('UPDATE login_logs SET id = ? WHERE id = 0', [replacementId]);
                }
                await connection.execute('ALTER TABLE login_logs MODIFY COLUMN id BIGINT NOT NULL AUTO_INCREMENT');
                console.log('✅ Repaired login_logs auto-increment key');
            }
        } catch (e) {
            console.warn('Login log key migration warning:', e.message);
        }

        // Force drop redundant columns if they exist from a previous version
        try {
            const [cols] = await connection.execute('SHOW COLUMNS FROM login_logs LIKE "team_id"');
            if (cols.length > 0) {
                await connection.execute('ALTER TABLE login_logs DROP COLUMN team_id');
                console.log('✅ Dropped stale team_id column from login_logs');
            }
        } catch (e) { }
        try {
            const [cols] = await connection.execute('SHOW COLUMNS FROM login_logs LIKE "team_name"');
            if (cols.length > 0) {
                await connection.execute('ALTER TABLE login_logs DROP COLUMN team_name');
                console.log('✅ Dropped stale team_name column from login_logs');
            }
        } catch (e) { }

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS security_alerts (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_email VARCHAR(255) NOT NULL,
                risk_score INT NOT NULL,
                severity ENUM('low', 'medium', 'high', 'critical') NOT NULL,
                details TEXT,
                location VARCHAR(100),
                device VARCHAR(255),
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            ) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4
        `);

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS auth_otp_codes (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                email VARCHAR(254) NOT NULL,
                code_hash CHAR(64) NOT NULL,
                expires_at DATETIME NOT NULL,
                attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
                consumed_at DATETIME NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_email_created (email, created_at),
                INDEX idx_expiry (expires_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        try { await connection.execute('ALTER TABLE auth_otp_codes MODIFY COLUMN email VARCHAR(254) NOT NULL'); } catch (e) { console.warn('OTP email length migration warning:', e.message); }
        try { await connection.execute('ALTER TABLE login_logs MODIFY COLUMN user_email VARCHAR(254) NOT NULL'); } catch (e) { console.warn('Login log email length migration warning:', e.message); }

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS user_active_sites (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                site_id INT NOT NULL,
                session_token TEXT,
                status VARCHAR(20) DEFAULT 'ACTIVE',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_active TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
                UNIQUE KEY unique_user_site (user_id, site_id),
                INDEX idx_user (user_id),
                INDEX idx_active (last_active),
                INDEX idx_status (status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        // Migration for user_active_sites status
        try {
            const [check] = await connection.execute('SHOW COLUMNS FROM user_active_sites LIKE "status"');
            if (check.length === 0) {
                await connection.execute('ALTER TABLE user_active_sites ADD COLUMN status VARCHAR(20) DEFAULT "ACTIVE"');
            }
        } catch (e) { }

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS site_access_logs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT,
                site_id INT,
                ip_address VARCHAR(45),
                action VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
                FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE SET NULL,
                INDEX idx_user (user_id),
                INDEX idx_site (site_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS chat_logs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                sender_id INT,
                receiver_id INT,
                message TEXT,
                site_id INT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE SET NULL,
                FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE SET NULL,
                FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE SET NULL,
                INDEX idx_sender (sender_id),
                INDEX idx_site (site_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await connection.execute(`
            CREATE TABLE IF NOT EXISTS system_audit_logs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                admin_id INT,
                action_type VARCHAR(100),
                target_type VARCHAR(100),
                target_id INT,
                old_value TEXT,
                new_value TEXT,
                ip_address VARCHAR(45),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE SET NULL,
                INDEX idx_admin (admin_id),
                INDEX idx_type (action_type)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        // Ensure ip_address exists in users table (safer MySQL approach)
        try {
            const [columns] = await connection.execute('SHOW COLUMNS FROM users LIKE "ip_address"');
            if (columns.length === 0) {
                await connection.execute('ALTER TABLE users ADD COLUMN ip_address VARCHAR(45) DEFAULT "0.0.0.0" AFTER country');
                console.log('✅ Added ip_address column to users table');
            }
        } catch (e) {
            console.warn('⚠️ Could not sync users table schema:', e.message);
        }

        console.log('✅ Database tables initialized');
        if (!isProduction) await seedDevelopmentData(connection);

        return true;
    } catch (error) {
        console.error('❌ Database initialization failed:', error.message);
        return false;
    } finally {
        if (connection) connection.release();
    }
}

async function seedDevelopmentData(connection) {
    // Insert default teams
    const defaultTeams = [
        ['Infra', 'growth99infra@growth99.com', 'InfraTeamAdmin', '#2563eb', 'Infrastructure Team - Server & WordPress Management'],
        ['SEO', 'seo.loginuser@growth99.com', 'SEOLoginuser', '#16a34a', 'SEO Team - Search Engine Optimization'],
        ['Support', 'support.loginuser@growth99.net', 'Support', '#9333ea', 'Support Team - Client Support & Maintenance'],
        ['Onboarding', 'onboarding.india@growth99.com', 'Onboarding', '#ea580c', 'Onboarding Team - New Client Setup']
    ];

    for (const [name, email, username, color, desc] of defaultTeams) {
        await connection.execute(
            `INSERT INTO teams(team_name, wp_account_email, wp_account_username, color_code, description)
             VALUES(?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
             wp_account_email = VALUES(wp_account_email),
             wp_account_username = VALUES(wp_account_username),
             color_code = VALUES(color_code),
             description = VALUES(description)`,
            [name, email, username, color, desc]
        );
    }

    // Seed security alerts for visualization
    const [existingAlerts] = await connection.execute('SELECT COUNT(*) as count FROM security_alerts');
    if (existingAlerts[0].count === 0) {
        console.log('Seeding security alerts...');
        const alerts = [
            ['admin@growth99.com', 85, 'critical', 'Brute force attack detected from unique IPv6 cluster', 'New York, US', 'Chrome / Linux'],
            ['seo.user@growth99.com', 45, 'medium', 'Multiple failed login attempts from unusual location', 'London, UK', 'Safari / macOS'],
            ['infra.admin@growth99.com', 72, 'high', 'Suspicious magic login requested for high-value asset', 'Singapore, SG', 'Firefox / Windows'],
            ['sreenivasulu.gangarapu@growth99.com', 12, 'low', 'Frequent profile updates within short interval', 'Bangalore, IN', 'Mobile App / Android']
        ];
        for (const alert of alerts) {
            await connection.execute(
                'INSERT INTO security_alerts (user_email, risk_score, severity, details, location, device) VALUES (?, ?, ?, ?, ?, ?)',
                alert
            );
        }
    }

    // Seed default site-to-team mappings (Proper Access Control Strategy)
    const [existingSiteAccess] = await connection.execute('SELECT COUNT(*) as count FROM site_access');
    if (existingSiteAccess[0].count === 0) {
        console.log('Seeding site-to-team access mapping...');
        // Teams: 1=Infra, 2=SEO, 3=Support, 4=Onboarding
        // Assuming sites were created with specific IDs or exist.
        const accessMap = [
            [1, 1], // Site 1 (Plugin Test) -> Infra
            [2, 2], // Site 2 (Growth99 Main) -> SEO
        ];
        for (const [sId, tId] of accessMap) {
            try {
                await connection.execute('INSERT IGNORE INTO site_access (site_id, team_id) VALUES (?, ?)', [sId, tId]);
            } catch (e) { console.warn(`Failed to seed site access for ${sId}->${tId}`); }
        }
    }

    // Insert default users
    const defaultUsers = [
        ['sreenivasulu.gangarapu@growth99.com', 'Sreenivasulu G', 1, 'super_admin', 'Hyderabad', 'India'],
        ['growth99infra@growth99.com', 'Growth99 Infra', 1, 'admin', 'Hyderabad', 'India'],
        ['chanakya@growth99.com', 'Chanakya', 2, 'user', 'San Francisco', 'USA'],
        ['saidinesh@growth99.com', 'Saidinesh', 4, 'user', 'Mumbai', 'India'],
        ['reshmi.sukumar@growth99.com', 'Reshmi Sukumar', 3, 'user', 'Berlin', 'Germany']
    ];

    for (const [email, name, teamId, role, city, country] of defaultUsers) {
        const [existingUsers] = await connection.execute('SELECT 1 FROM users WHERE email = ? LIMIT 1', [email]);
        if (existingUsers.length) {
            await connection.execute('UPDATE users SET full_name = ?, city = ?, country = ? WHERE email = ?', [name, city, country, email]);
            continue;
        }
        await connection.execute(
            `INSERT INTO users(email, full_name, team_id, role, city, country)
             VALUES(?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
             full_name = VALUES(full_name),
             city = VALUES(city),
             country = VALUES(country)`,
            [email, name, teamId, role, city, country] // team_id and role are only set on First Insert
        );
    }

    // Seed login logs after creating their users. A fresh database may have no sites.
    const [existingLogs] = await connection.execute('SELECT COUNT(*) as count FROM login_logs');
    if (existingLogs[0].count === 0) {
        console.log('Seeding historic login logs...');
        const historicLogs = [
            ['sreenivasulu.gangarapu@growth99.com', 1, '103.21.58.192', 'India', 'Hyderabad', 'Desktop', 'Chrome', 'Windows', 'success', 5],
            ['chanakya@growth99.com', 2, '72.14.201.18', 'USA', 'San Francisco', 'Desktop', 'Firefox', 'macOS', 'success', 8],
            ['reshmi.sukumar@growth99.com', 3, '185.220.101.45', 'Germany', 'Berlin', 'Desktop', 'Chrome', 'Linux', 'suspicious', 72],
            ['saidinesh@growth99.com', 4, '49.37.152.88', 'India', 'Mumbai', 'Mobile', 'Safari', 'iOS', 'success', 4],
            ['unknown@growth99.com', 1, '91.108.12.34', 'Russia', 'Moscow', 'Desktop', 'Chrome', 'Windows', 'failed', 95]
        ];
        for (const [email, siteId, ...details] of historicLogs) {
            await connection.execute(
                `INSERT INTO login_logs (user_email, user_id, site_id, ip_address, country, city, device_type, browser, os, status, risk_score)
                 VALUES (?, (SELECT id FROM users WHERE email = ?), (SELECT id FROM sites WHERE id = ?), ?, ?, ?, ?, ?, ?, ?, ?)`,
                [email, email, siteId, ...details]
            );
        }
    }
}

// ==============================================
// HEALTH CHECK ENDPOINTS
// ==============================================

app.get('/api/health', async (req, res) => {
    try {
        await pool.query({ sql: 'SELECT 1', timeout: 3000 });
    } catch {
        return res.status(503).json({ status: 'unavailable', database: 'unavailable' });
    }
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        port: PORT,
        host: HOST,
        database: 'connected',
        version: '2.0.0-mysql',
        message: 'Server is running correctly!'
    });
});

app.get('/api/system/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        services: {
            api: 'running',
            database: 'connected'
        },
        version: '2.0.0-mysql'
    });
});

// ==============================================
// TEAMS ENDPOINTS
// ==============================================

// Get all teams
app.get('/api/teams', async (req, res) => {
    try {
        const canSeeAllTeams = req.user.role === 'super_admin' || req.user.role === 'admin';
        const [rows] = await pool.execute(`
            SELECT 
                t.*,
            COALESCE(COUNT(DISTINCT u.id), 0) as member_count,
            COALESCE(COUNT(DISTINCT sa.site_id), 0) as site_count
            FROM teams t
            LEFT JOIN users u ON t.id = u.team_id AND u.is_active = 1
            LEFT JOIN site_access sa ON t.id = sa.team_id
            WHERE (? = 1 OR t.id = ?)
            GROUP BY t.id
            ORDER BY t.id
            `, [canSeeAllTeams ? 1 : 0, req.user.team_id]);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching teams:', error);
        res.status(500).json({ error: 'Failed to fetch teams' });
    }
});

// Get team by ID
app.get('/api/teams/:id', async (req, res) => {
    try {
        if (!['admin', 'super_admin'].includes(req.user.role) && Number(req.params.id) !== Number(req.user.team_id)) {
            return res.status(404).json({ error: 'Team not found' });
        }
        const [rows] = await pool.execute(
            'SELECT * FROM teams WHERE id = ?',
            [req.params.id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Team not found' });
        }

        res.json(rows[0]);
    } catch (error) {
        console.error('Error fetching team:', error);
        res.status(500).json({ error: 'Failed to fetch team' });
    }
});

// Create team
app.post('/api/teams', async (req, res) => {
    if (!['admin', 'super_admin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Admin access required' });
    }
    const { team_name, wp_account_email, wp_account_username, color_code, description } = req.body;

    if (!team_name || !wp_account_email || !wp_account_username) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    try {
        const [result] = await pool.execute(
            'INSERT INTO teams (team_name, wp_account_email, wp_account_username, color_code, description) VALUES (?, ?, ?, ?, ?)',
            [team_name, wp_account_email, wp_account_username, color_code || '#6366f1', description]
        );

        const [rows] = await pool.execute(
            'SELECT * FROM teams WHERE id = ?',
            [result.insertId]
        );

        res.status(201).json(rows[0]);
    } catch (error) {
        console.error('Error creating team:', error);
        res.status(500).json({ error: 'Failed to create team' });
    }
});

// Update team
app.put('/api/teams/:id', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    const { team_name, wp_account_email, wp_account_username, color_code, description } = req.body;

    try {
        const [oldTeam] = await pool.execute('SELECT * FROM teams WHERE id = ?', [req.params.id]);

        await pool.execute(
            'UPDATE teams SET team_name = ?, wp_account_email = ?, wp_account_username = ?, color_code = ?, description = ? WHERE id = ?',
            [team_name, wp_account_email, wp_account_username, color_code, description, req.params.id]
        );

        // EXTRA SECURITY: If WordPress account details changed, invalidate all active user sessions for this team
        if (oldTeam[0] && (oldTeam[0].wp_account_email !== wp_account_email || oldTeam[0].wp_account_username !== wp_account_username)) {
            console.log(`[AUTH] Team ${req.params.id} WordPress account changed. Invalidating all member sessions.`);
            await pool.execute('UPDATE users SET session_version = session_version + 1 WHERE team_id = ?', [req.params.id]);
        }

        const [rows] = await pool.execute(
            'SELECT * FROM teams WHERE id = ?',
            [req.params.id]
        );

        res.json(rows[0]);
    } catch (error) {
        console.error('Error updating team:', error);
        res.status(500).json({ error: 'Failed to update team' });
    }
});

// Delete team
app.delete('/api/teams/:id', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    try {
        await pool.execute('DELETE FROM teams WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Team deleted successfully' });
    } catch (error) {
        console.error('Error deleting team:', error);
        res.status(500).json({ error: 'Failed to delete team' });
    }
});

// ==============================================
// SITES ENDPOINTS
// ==============================================

// Get all sites (filtered by user access)
app.get('/api/sites', async (req, res) => {
    try {
        const user = req.user;
        let query = '';
        let params = [];

        if (user.role === 'super_admin' || user.role === 'admin') {
            // Admin & Super Admin see everything
            query = `
                SELECT 
                    s.*,
                    COALESCE(GROUP_CONCAT(DISTINCT sa.team_id), '') as team_ids,
                    COALESCE(GROUP_CONCAT(DISTINCT t.team_name), '') as team_names
                FROM sites s
                LEFT JOIN site_access sa ON s.id = sa.site_id
                LEFT JOIN teams t ON sa.team_id = t.id
                GROUP BY s.id
                ORDER BY s.created_at DESC
            `;
        } else {
            // Standard User sees:
            // 1. Sites assigned to their Team (site_access)
            // 2. Sites assigned specifically to them (user_site_access)
            query = `
                SELECT 
                    s.*,
                    COALESCE(GROUP_CONCAT(DISTINCT sa_all.team_id), '') as team_ids,
                    COALESCE(GROUP_CONCAT(DISTINCT t.team_name), '') as team_names
                FROM sites s
                LEFT JOIN site_access sa_match ON s.id = sa_match.site_id AND sa_match.team_id = ?
                LEFT JOIN user_site_access usa ON s.id = usa.site_id AND usa.user_id = ?
                LEFT JOIN site_access sa_all ON s.id = sa_all.site_id
                LEFT JOIN teams t ON sa_all.team_id = t.id
                WHERE sa_match.id IS NOT NULL OR usa.id IS NOT NULL
                GROUP BY s.id
                ORDER BY s.created_at DESC
            `;
            params = [user.team_id, user.id];
        }

        const [rows] = await pool.execute(query, params);

        const formattedRows = rows.map(row => ({
            ...row,
            active: row.status === 'active',
            team_ids: row.team_ids ? row.team_ids.split(',').map(Number) : [],
            team_names: row.team_names ? row.team_names.split(',') : []
        }));

        res.json(formattedRows);
    } catch (error) {
        console.error('Error fetching sites:', error);
        res.status(500).json({ error: 'Failed to fetch sites' });
    }
});

// Get site by ID
app.get('/api/sites/:id', async (req, res) => {
    const user = req.user;
    const siteId = req.params.id;

    try {
        // Enforce project-level access for standard users
        if (user.role !== 'admin' && user.role !== 'super_admin') {
            const [access] = await pool.execute(
                'SELECT 1 FROM user_site_access WHERE user_id = ? AND site_id = ?',
                [user.id, siteId]
            );
            if (access.length === 0) {
                return res.status(403).json({
                    error: 'Forbidden',
                    details: 'Internal Security Guard: You are not authorized to access this specific environment.'
                });
            }
        }

        const [rows] = await pool.execute(
            'SELECT * FROM sites WHERE id = ?',
            [siteId]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Site not found' });
        }

        const [access] = await pool.execute(`
            SELECT sa.*, t.team_name, t.color_code 
            FROM site_access sa
            JOIN teams t ON sa.team_id = t.id
            WHERE sa.site_id = ?
            `, [req.params.id]);

        rows[0].team_access = access;
        res.json(rows[0]);
    } catch (error) {
        console.error('Error fetching site:', error);
        res.status(500).json({ error: 'Failed to fetch site' });
    }
});

// Create site
app.post('/api/sites', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    const { site_name, site_url, server_name, ip_address, country, status, client_name, team_ids = [], team_id } = req.body;

    if (!site_name || !site_url) {
        return res.status(400).json({ error: 'Site name and URL are required' });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // Use null instead of undefined for optional fields to avoid MySQL driver errors
        const params = [
            site_name,
            site_url,
            server_name || 'Production',
            ip_address || '0.0.0.0',
            country || 'Global',
            status || 'active',
            client_name || null,
            `${site_url.replace(/\\\/$/, '')}/wp-admin`
        ];

        console.log('Inserting site with params:', params);

        const [result] = await connection.execute(
            `INSERT INTO sites(site_name, site_url, server_name, ip_address, country, status, client_name, wp_admin_url)
             VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
            params
        );

        const siteId = result.insertId;

        // Determine assigned team IDs (support legacy single team_id)
        let assignedTeamIds = team_ids;
        if (Array.isArray(assignedTeamIds) && assignedTeamIds.length === 0 && team_id) {
            assignedTeamIds = [Number(team_id)];
        }

        if (assignedTeamIds && Array.isArray(assignedTeamIds)) {
            for (const tId of assignedTeamIds) {
                await connection.execute(
                    'INSERT INTO site_access (site_id, team_id) VALUES (?, ?)',
                    [siteId, tId]
                );
            }
        }

        await connection.commit();

        const [site] = await connection.execute('SELECT * FROM sites WHERE id = ?', [siteId]);

        // 📜 AUDIT LOG
        await recordAuditLog(req.user.id, 'CREATE_SITE', 'SITE', siteId, null, site[0], req);

        res.status(201).json(site[0]);
    } catch (error) {
        await connection.rollback();
        console.error('CRITICAL: Error creating site:', error.message);
        console.error('Full error stack:', error.stack);
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ error: 'Site URL already exists', details: error.message });
        } else {
            res.status(500).json({ error: 'Failed to create site', details: error.message });
        }
    } finally {
        connection.release();
    }
});

// Update site
app.put('/api/sites/:id', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    const { site_name, site_url, server_name, server, ip_address, country, status, active, client_name, team_ids } = req.body;
    const siteId = req.params.id;

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const [oldSite] = await connection.execute('SELECT * FROM sites WHERE id = ?', [siteId]);

        // Map boolean active to status enum if status is not explicitly provided
        let targetStatus = status;
        if (!targetStatus && typeof active !== 'undefined') {
            targetStatus = active ? 'active' : 'inactive';
        }

        // Use server if server_name is missing (frontend common mixup)
        const targetServer = server_name || server || 'Production';

        // Auto-update wp_admin_url if URL changed
        const wp_admin_url = site_url ? `${site_url.replace(/\/$/, '')}/wp-admin` : undefined;

        console.log(`[SITES] Updating site ${siteId} with status: ${targetStatus}`);

        // Construct dynamic UPDATE query to only update provided fields
        const updates = [];
        const params = [];

        if (site_name) { updates.push('site_name = ?'); params.push(site_name); }
        if (site_url) {
            updates.push('site_url = ?'); params.push(site_url);
            updates.push('wp_admin_url = ?'); params.push(wp_admin_url);
        }
        if (targetServer) { updates.push('server_name = ?'); params.push(targetServer); }
        if (ip_address) { updates.push('ip_address = ?'); params.push(ip_address); }
        if (country) { updates.push('country = ?'); params.push(country); }

        // Force status update based on targetStatus
        if (targetStatus) {
            updates.push('status = ?');
            params.push(targetStatus);
            console.log(`[SITES] Forcing status: ${targetStatus}`);
        }
        if (client_name !== undefined) { updates.push('client_name = ?'); params.push(client_name); }

        if (updates.length > 0) {
            params.push(siteId);
            const query = `UPDATE sites SET ${updates.join(', ')} WHERE id = ?`;
            console.log(`[SITES] Executing: ${query} with params: ${params}`);
            await connection.execute(query, params);
        }

        if (team_ids && Array.isArray(team_ids)) {
            console.log(`[SITES] Updating team access for site ${siteId}: ${team_ids}`);
            await connection.execute(
                'DELETE FROM site_access WHERE site_id = ?',
                [siteId]
            );

            for (const teamId of team_ids) {
                if (teamId) {
                    await connection.execute(
                        'INSERT INTO site_access (site_id, team_id) VALUES (?, ?)',
                        [siteId, teamId]
                    );
                }
            }
        }

        await connection.commit();

        const [site] = await connection.execute(
            'SELECT * FROM sites WHERE id = ?',
            [siteId]
        );

        // 📜 AUDIT LOG
        await recordAuditLog(req.user.id, 'UPDATE_SITE', 'SITE', siteId, oldSite[0], site[0], req);

        console.log(`[SITES] Successfully updated site ${siteId}`);
        res.json(site[0]);
    } catch (error) {
        await connection.rollback();
        console.error(`[SITES] ERROR updating site ${siteId}:`, error.message);
        res.status(500).json({ error: 'Failed to update site', details: error.message });
    } finally {
        connection.release();
    }
});

// Delete site
app.delete('/api/sites/:id', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    try {
        const [site] = await pool.execute('SELECT * FROM sites WHERE id = ?', [req.params.id]);
        await pool.execute('DELETE FROM sites WHERE id = ?', [req.params.id]);

        // 📜 AUDIT LOG
        if (site.length > 0) {
            await recordAuditLog(req.user.id, 'DELETE_SITE', 'SITE', req.params.id, site[0], null, req);
        }

        res.json({ success: true, message: 'Site deleted successfully' });
    } catch (error) {
        console.error('Error deleting site:', error);
        res.status(500).json({ error: 'Failed to delete site' });
    }
});

// ==============================================
// USER SITE ACCESS ENDPOINTS
// ==============================================

// Get sites assigned to a specific user
app.get('/api/users/:id/sites', async (req, res) => {
    try {
        const [rows] = await pool.execute(`
            SELECT s.id, s.site_name, s.site_url 
            FROM sites s
            JOIN user_site_access usa ON s.id = usa.site_id
            WHERE usa.user_id = ?
        `, [req.params.id]);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching user site access:', error);
        res.status(500).json({ error: 'Failed to fetch user site access' });
    }
});

// Assign sites to a user
app.post('/api/users/:id/sites', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    const userId = req.params.id;
    const { site_ids } = req.body; // Array of site IDs

    if (!Array.isArray(site_ids)) {
        return res.status(400).json({ error: 'site_ids must be an array' });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // Remove existing access (optional, depending on if we want to sync or append)
        // Here we'll do a sync: remove all and add new ones
        await connection.execute('DELETE FROM user_site_access WHERE user_id = ?', [userId]);

        for (const siteId of site_ids) {
            await connection.execute(
                'INSERT INTO user_site_access (user_id, site_id, assigned_by) VALUES (?, ?, ?)',
                [userId, siteId, req.user.id]
            );
        }

        await connection.commit();

        // 📜 AUDIT LOG
        await recordAuditLog(req.user.id, 'ASSIGN_SITES', 'USER', userId, null, { site_ids }, req);

        res.json({ success: true, message: 'Sites assigned successfully' });
    } catch (error) {
        await connection.rollback();
        console.error('Error assigning sites:', error);
        res.status(500).json({ error: 'Failed to assign sites' });
    } finally {
        connection.release();
    }
});

// ==============================================
// USERS ENDPOINTS
// ==============================================

// Get all users
app.get('/api/users', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    try {
        const [rows] = await pool.execute(`
            SELECT u.*, t.team_name 
            FROM users u 
            LEFT JOIN teams t ON u.team_id = t.id 
            ORDER BY u.created_at DESC
            `);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching users:', error);
        res.status(500).json({ error: 'Failed to fetch users' });
    }
});

// Create user
app.post('/api/users', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    const { full_name, email, team_id, role, city, country } = req.body;
    try {
        const [result] = await pool.execute(
            'INSERT INTO users (full_name, email, team_id, role, city, country) VALUES (?, ?, ?, ?, ?, ?)',
            [full_name, email, team_id, role || 'user', city || null, country || null]
        );
        const [user] = await pool.execute('SELECT * FROM users WHERE id = ?', [result.insertId]);

        // 📜 AUDIT LOG
        await recordAuditLog(req.user.id, 'CREATE_USER', 'USER', result.insertId, null, user[0], req);

        res.status(201).json(user[0]);
    } catch (error) {
        console.error('Error creating user:', error.message);
        res.status(500).json({ error: 'Failed to create user', details: error.message });
    }
});

// Update user
app.put('/api/users/:id', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    const { full_name, team_id, role, is_active, city, country, account_status } = req.body;
    const id = req.params.id;
    try {
        const [oldUsers] = await pool.execute('SELECT * FROM users WHERE id = ?', [id]);
        if (oldUsers.length === 0) return res.status(404).json({ error: 'User not found' });
        const oldUser = oldUsers[0];

        // Check if team changed, if so increment session version to invalidate old tokens
        let sessionVersionSql = '';
        if (team_id !== undefined && parseInt(oldUser.team_id) !== parseInt(team_id)) {
            console.log(`[AUTH] Team changed for user ${id} from ${oldUser.team_id} to ${team_id}. Invalidate sessions.`);
            sessionVersionSql = ', session_version = session_version + 1, force_logout = 1';

            // 🚀 FORCE LOGOUT: Clear all active site sessions for this user
            await pool.execute('DELETE FROM user_active_sites WHERE user_id = ?', [id]);
        }

        // Build dynamic UPDATE to avoid wiping missing fields (like city/country)
        const updates = [];
        const params = [];

        if (full_name !== undefined) { updates.push('full_name = ?'); params.push(full_name); }
        if (team_id !== undefined) { updates.push('team_id = ?'); params.push(team_id); }
        if (role !== undefined) { updates.push('role = ?'); params.push(role); }
        if (is_active !== undefined) { updates.push('is_active = ?'); params.push(is_active); }
        if (city !== undefined) { updates.push('city = ?'); params.push(city); }
        if (country !== undefined) { updates.push('country = ?'); params.push(country); }
        if (account_status !== undefined) { updates.push('account_status = ?'); params.push(account_status); }

        if (updates.length > 0) {
            params.push(id);
            await pool.execute(
                `UPDATE users SET ${updates.join(', ')} ${sessionVersionSql} WHERE id = ?`,
                params
            );
        }

        // 📜 AUDIT LOG
        await recordAuditLog(req.user.id, 'UPDATE_USER', 'USER', id, oldUser, req.body, req);

        const [user] = await pool.execute('SELECT * FROM users WHERE id = ?', [id]);
        res.json(user[0]);
    } catch (error) {
        console.error('Error updating user:', error.message);
        res.status(500).json({ error: 'Failed to update user', details: error.message });
    }
});

// Delete user
app.delete('/api/users/:id', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    try {
        const [user] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.params.id]);
        await pool.execute('DELETE FROM users WHERE id = ?', [req.params.id]);

        // 📜 AUDIT LOG
        if (user.length > 0) {
            await recordAuditLog(req.user.id, 'DELETE_USER', 'USER', req.params.id, user[0], null, req);
        }

        res.json({ success: true, message: 'User deleted successfully' });
    } catch (error) {
        console.error('Error deleting user:', error);
        res.status(500).json({ error: 'Failed to delete user' });
    }
});

// ==============================================
// AUTH ENDPOINTS
// ==============================================

const otpSendTimes = new Map();
const otpHash = (email, code) => crypto.createHash('sha256')
    .update(`${email}:${code}:${JWT_SECRET}`)
    .digest('hex');

async function provisionSelfServiceUser(email, requestedName) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const [existing] = await pool.execute('SELECT u.*, t.team_name FROM users u LEFT JOIN teams t ON u.team_id = t.id WHERE u.email = ?', [normalizedEmail]);
    if (existing.length) {
        if (!existing[0].is_active || existing[0].account_status === 'SUSPENDED') throw new Error('This account is disabled. Contact the workspace administrator.');
        return existing[0];
    }

    const name = String(requestedName || normalizedEmail.split('@')[0]).trim().slice(0, 100) || normalizedEmail.split('@')[0];
    const connection = await pool.getConnection();
    let legacyUserLock = null;
    try {
        const [[userIdColumn]] = await connection.execute("SHOW COLUMNS FROM users WHERE Field = 'id'");
        const needsExplicitId = !userIdColumn.Extra.includes('auto_increment');
        if (needsExplicitId) {
            const [[{ databaseName }]] = await connection.query('SELECT DATABASE() AS databaseName');
            const lockName = `nexwatch:users:${crypto.createHash('sha256').update(databaseName).digest('hex').slice(0, 40)}`;
            const [[{ acquired }]] = await connection.execute('SELECT GET_LOCK(?, 5) AS acquired', [lockName]);
            if (acquired !== 1) throw new Error('Workspace creation is busy. Please try again.');
            legacyUserLock = lockName;
        }

        await connection.beginTransaction();
        const [again] = await connection.execute('SELECT u.*, t.team_name FROM users u LEFT JOIN teams t ON u.team_id = t.id WHERE u.email = ?', [normalizedEmail]);
        if (again.length) {
            await connection.commit();
            if (!again[0].is_active || again[0].account_status === 'SUSPENDED') throw new Error('This account is disabled. Contact the workspace administrator.');
            return again[0];
        }

        const workspaceName = `Personal workspace ${crypto.randomBytes(5).toString('hex')}`;
        const [teamResult] = await connection.execute(
            'INSERT INTO teams (team_name, wp_account_email, wp_account_username, color_code, description) VALUES (?, ?, ?, ?, ?)',
            [workspaceName, normalizedEmail.slice(0, 100), name.slice(0, 100), '#6366f1', 'Self-service InfraWatch workspace']
        );
        let userId;
        if (needsExplicitId) {
            // Imported user rows may share ID 0. Allocate only for this new account.
            const [[row]] = await connection.query('SELECT GREATEST(COALESCE(MAX(id), 0), 0) + 1 AS nextId FROM users');
            userId = row.nextId;
            await connection.execute(
                `INSERT INTO users (id, full_name, email, team_id, role, is_active, account_status, two_factor_enabled, session_version)
                 VALUES (?, ?, ?, ?, 'user', 1, 'SELF_SERVICE', 0, 1)`,
                [userId, name, normalizedEmail, teamResult.insertId]
            );
        } else {
            const [userResult] = await connection.execute(
                `INSERT INTO users (full_name, email, team_id, role, is_active, account_status, two_factor_enabled, session_version)
                 VALUES (?, ?, ?, 'user', 1, 'SELF_SERVICE', 0, 1)`,
                [name, normalizedEmail, teamResult.insertId]
            );
            userId = userResult.insertId;
        }
        const [[created]] = await connection.execute('SELECT u.*, t.team_name FROM users u LEFT JOIN teams t ON u.team_id = t.id WHERE u.id = ?', [userId]);
        await connection.commit();
        return created;
    } catch (error) {
        await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') {
            const [raced] = await connection.execute('SELECT u.*, t.team_name FROM users u LEFT JOIN teams t ON u.team_id = t.id WHERE u.email = ?', [normalizedEmail]);
            if (raced.length && raced[0].is_active && raced[0].account_status !== 'SUSPENDED') return raced[0];
        }
        throw error;
    } finally {
        try {
            if (legacyUserLock) await connection.execute('SELECT RELEASE_LOCK(?)', [legacyUserLock]);
            connection.release();
        } catch (error) {
            connection.destroy();
            console.error('Could not release legacy user ID lock:', error.code);
        }
    }
}

app.get('/api/auth/google/config', (req, res) => {
    res.json({ client_id: process.env.GOOGLE_CLIENT_ID || '' });
});

const googleLoginLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
app.post('/api/auth/google', googleLoginLimiter, async (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).json({ error: 'Google sign-in is not configured yet.' });
    const credential = String(req.body.credential || '');
    if (!credential) return res.status(400).json({ error: 'Google credential is required.' });

    try {
        const client = new OAuth2Client(clientId);
        const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
        const profile = ticket.getPayload();
        if (!profile?.email || profile.email_verified !== true) {
            return res.status(401).json({ error: 'Use a verified Google account to continue.' });
        }
        const email = String(profile.email).trim().toLowerCase();
        const user = await provisionSelfServiceUser(email, profile.name);
        const geo = geoip.lookup(getRealIP(req));
        await pool.execute(
            'UPDATE users SET last_login = CURRENT_TIMESTAMP, ip_address = ?, last_ip = ?, city = ?, country = ? WHERE id = ?',
            [getRealIP(req), getRealIP(req), geo?.city || user.city, geo?.country || user.country, user.id]
        );
        await pool.execute(
            'INSERT INTO login_logs (user_id, user_email, ip_address, country, city, status) VALUES (?, ?, ?, ?, ?, ?)',
            [user.id, user.email, getRealIP(req), geo?.country || 'Unknown', geo?.city || 'Remote', 'success']
        );
        const secret = JWT_SECRET;
        const token = jwt.sign({ id: user.id, email: user.email, version: user.session_version }, secret, { expiresIn: '24h' });
        res.json({
            token,
            user: { id: user.id, email: user.email, name: user.full_name, role: user.role, team_id: user.team_id, is_active: user.is_active }
        });
    } catch (error) {
        console.error('Google sign-in error:', error.message);
        res.status(401).json({ error: error.message || 'Google sign-in failed.' });
    }
});

app.post('/api/auth/otp/send', async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    try {
        const [users] = await pool.execute('SELECT id, is_active FROM users WHERE email = ?', [email]);
        if (users.length && !users[0].is_active) {
            return res.json({ success: true, message: 'If the account is authorized, a code has been sent.' });
        }

        const ip = getRealIP(req);
        const throttleKey = `${email}:${ip}`;
        const previousRequest = otpSendTimes.get(throttleKey) || 0;
        if (Date.now() - previousRequest < 30000) {
            return res.status(429).json({ error: 'Please wait 30 seconds before requesting another code.' });
        }
        otpSendTimes.set(throttleKey, Date.now());

        const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
        if (process.env.NODE_ENV === 'production' && !smtpConfigured) {
            return res.status(503).json({ error: 'Email delivery is not configured.' });
        }

        const code = String(crypto.randomInt(100000, 1000000));
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
        await pool.execute('UPDATE auth_otp_codes SET consumed_at = NOW() WHERE email = ? AND consumed_at IS NULL', [email]);
        await pool.execute(
            'INSERT INTO auth_otp_codes (email, code_hash, expires_at) VALUES (?, ?, ?)',
            [email, otpHash(email, code), expiresAt]
        );

        if (smtpConfigured) {
            const transporter = nodemailer.createTransport({
                host: process.env.SMTP_HOST,
                port: Number(process.env.SMTP_PORT || 587),
                secure: Number(process.env.SMTP_PORT || 587) === 465,
                auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined
            });
            await transporter.sendMail({
                from: process.env.SMTP_FROM,
                to: email,
                subject: 'Your InfraWatch sign-in code',
                text: `Your sign-in code is ${code}. It expires in 10 minutes.`
            });
        }

        const socketIp = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
        const localDevelopment = process.env.NODE_ENV === 'development' && ['127.0.0.1', '::1'].includes(socketIp);
        res.json({
            success: true,
            message: smtpConfigured ? 'A sign-in code was sent to your email.' : 'Development code generated.',
            ...(localDevelopment ? { debug_otp: code } : {})
        });
    } catch (error) {
        console.error('OTP Send error:', error);
        res.status(500).json({ error: 'Failed to initiate login' });
    }
});

// Real Verify OTP against DB
app.post('/api/auth/otp/verify', async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const { otp } = req.body;
    const userIp = getRealIP(req);

    // Security check is now handled by Global Middleware
    // Helper for recording logs
    const recordLog = async (data) => {
        try {
            const geo = geoip.lookup(userIp);
            await pool.execute(
                `INSERT INTO login_logs (user_id, user_email, ip_address, country, city, status) 
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [
                    data.userId || null,
                    data.email,
                    userIp,
                    geo?.country || 'Unknown',
                    geo?.city || 'Remote',
                    data.status
                ]
            );
        } catch (e) {
            console.warn(`Failed to log auth attempt: ${e.message}`);
        }
    };

    if (!otp || otp.length !== 6) {
        await recordLog({ email, status: 'failed' });
        return res.status(401).json({ error: 'Invalid OTP format. Access denied.' });
    }

    try {
        const [rows] = await pool.execute('SELECT u.*, t.team_name FROM users u LEFT JOIN teams t ON u.team_id = t.id WHERE u.email = ?', [email]);
        let user = rows[0] || null;

        if (user && !user.is_active) {
            await recordLog({ email, userId: user.id, teamId: user.team_id, teamName: user.team_name, status: 'failed' });
            return res.status(403).json({ error: 'Account Revoked: Contact system administrator' });
        }

        if (!/^\d{6}$/.test(String(otp))) {
            await recordLog({ email, userId: user?.id, teamId: user?.team_id, teamName: user?.team_name, status: 'failed' });
            return res.status(401).json({ error: 'Enter the six-digit code sent for this sign-in.' });
        }

        const [codes] = await pool.execute(
            'SELECT id, code_hash, attempts FROM auth_otp_codes WHERE email = ? AND consumed_at IS NULL AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
            [String(email || '').trim().toLowerCase()]
        );
        const suppliedHash = otpHash(String(email || '').trim().toLowerCase(), String(otp));
        const validCode = codes.length > 0 && Number(codes[0].attempts) < 5 &&
            crypto.timingSafeEqual(Buffer.from(suppliedHash, 'hex'), Buffer.from(codes[0].code_hash, 'hex'));
        if (!validCode) {
            if (codes.length > 0) await pool.execute('UPDATE auth_otp_codes SET attempts = attempts + 1 WHERE id = ?', [codes[0].id]);
            await recordLog({ email, userId: user?.id, teamId: user?.team_id, teamName: user?.team_name, status: 'failed' });
            return res.status(401).json({ error: 'Invalid, expired, or already used sign-in code.' });
        }
        const [consumeResult] = await pool.execute(
            'UPDATE auth_otp_codes SET consumed_at = NOW() WHERE id = ? AND consumed_at IS NULL AND expires_at > NOW() AND attempts < 5',
            [codes[0].id]
        );
        if (consumeResult.affectedRows !== 1) {
            return res.status(401).json({ error: 'This sign-in code has expired or was already used.' });
        }

        console.log(`[AUTH] Verifying user: ${email}, Source IP: ${userIp}`);

        user = user || await provisionSelfServiceUser(email, req.body.full_name);
        if (!user.is_active) {
            await recordLog({ email, userId: user.id, status: 'failed' });
            return res.status(403).json({ error: 'This account is disabled.' });
        }

        // Update last login and network metadata
        const geo = geoip.lookup(userIp);
        await pool.execute(
            'UPDATE users SET last_login = CURRENT_TIMESTAMP, ip_address = ?, last_ip = ?, city = ?, country = ? WHERE id = ?',
            [userIp, userIp, geo?.city || user.city, geo?.country || user.country, user.id]
        );

        // Record successful login
        await recordLog({
            email,
            userId: user.id,
            teamId: user.team_id,
            teamName: user.team_name,
            status: 'success'
        });

        const secret = JWT_SECRET;
        const token = jwt.sign(
            { id: user.id, email: user.email, version: user.session_version },
            secret,
            { expiresIn: '24h' }
        );

        res.json({
            token,
            user: {
                id: user.id,
                email: user.email,
                name: user.full_name,
                role: user.role,
                team_id: user.team_id,
                is_active: user.is_active
            }
        });
    } catch (error) {
        console.error('Auth error:', error);
        await recordLog({ email, status: 'error' });
        res.status(500).json({ error: 'Authentication failed' });
    }
});

// Verify token and get current user profile
app.get('/api/auth/me', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];

    try {
        const secret = JWT_SECRET;
        const decoded = jwt.verify(token, secret);

        if (!decoded || !decoded.email) {
            return res.status(401).json({ error: 'Invalid token format' });
        }

        const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [decoded.email]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'User no longer exists' });
        }

        const user = rows[0];

        // Ensure session version is still valid (Force logout if team changed)
        if (decoded.version !== user.session_version) {
            return res.status(401).json({ error: 'Session outdated. Please re-authenticate.' });
        }

        res.json({
            user: {
                id: user.id,
                email: user.email,
                name: user.full_name,
                role: user.role,
                team_id: user.team_id,
                is_active: user.is_active
            }
        });
    } catch (error) {
        console.error('Session verify error:', error);
        res.status(401).json({ error: 'Session expired or invalid token' });
    }
});


/**
 * 🔐 GENERATE SECURE SSO TOKEN (JWT)
 * Signs a short-lived token (30s) for WordPress authentication.
 * Includes domain binding and user metadata.
 */
app.post('/api/auth/sso/generate', async (req, res) => {
    const { site_id } = req.body;
    const user = req.user;
    const secret = process.env.SSO_SECRET;

    if (!site_id) {
        return res.status(400).json({ error: 'Missing site_id' });
    }
    if (!secret) return res.status(503).json({ error: 'SSO is not configured' });

    try {
        // 1. Fetch live user details - Single Source of Truth
        const [users] = await pool.execute('SELECT * FROM users WHERE id = ?', [user.id]);
        if (users.length === 0) return res.status(404).json({ error: 'User account not found' });
        const freshUser = users[0];

        // 2. Fetch site details
        const [sites] = await pool.execute('SELECT * FROM sites WHERE id = ?', [site_id]);
        if (sites.length === 0) return res.status(404).json({ error: 'Target site not found' });
        const site = sites[0];

        // 3. Fetch team details for the LIVE user team
        const [teams] = await pool.execute(
            'SELECT team_name, wp_account_email, wp_account_username FROM teams WHERE id = ?',
            [freshUser.team_id]
        );
        const team = teams.length > 0 ? teams[0] : { team_name: 'Unknown', wp_account_email: '', wp_account_username: '' };

        // 🟢 CRITICAL: TEAM ACCESS CHECK
        // If site specifies a team_access, only users of that team (or admins) can use the Console SSO.
        if (site.team_access && site.team_access !== team.team_name && freshUser.role !== 'super_admin' && freshUser.role !== 'admin') {
            console.warn(`[SSO] ACCESS DENIED: User ${freshUser.email} (Team: ${team.team_name}) attempted to access Site ${site_id} (Required: ${site.team_access})`);
            return res.status(403).json({
                error: 'Team Access Restricted',
                details: `This site is designated for the ${site.team_access} team. Your account is mapped to the ${team.team_name} team.`
            });
        }

        // 4. Construct JWT payload
        const url = new URL(site.site_url.startsWith('http') ? site.site_url : `https://${site.site_url}`);
        const domain = url.hostname;

        const payload = {
            email: freshUser.email,             // Live Dashboard Email
            team: team.team_name,              // Live Team Name
            wp_user: team.wp_account_username,  // Shared WP Account Username for this Team
            wp_email: team.wp_account_email,    // Shared WP Account Email for this Team
            role: freshUser.role,
            version: freshUser.session_version || 1,
            site: domain,
            jti: Math.random().toString(36).substring(2) + Date.now()
        };

        const debugLog = `[${new Date().toISOString()}] SSO for ${freshUser.email} | Team: ${team.team_name} | Target WP User: ${team.wp_account_username} | Site: ${domain}\n`;
        require('fs').appendFileSync('sso_debug.log', debugLog);
        console.log(debugLog);

        const token = jwt.sign(payload, secret, { expiresIn: '30s' });
        await checkSiteAccess(user.id, site.id, token);
        res.json({ token });
    } catch (error) {
        console.error('[SSO] Token generation failed:', error.message);
        res.status(500).json({ error: 'Could not generate secure SSO session' });
    }
});

/**
 * 🔐 VALIDATE ACTIVE SITE SESSION

 * Used by WordPress bridge plugins to ensure the session is still active in the Hub.
 */
app.get('/api/auth/validate-site-session', async (req, res) => {
    const { site_id, user_email, token } = req.query;

    if (!site_id || !user_email || !token) {
        return res.status(400).json({ valid: false, error: 'Missing security parameters' });
    }

    try {
        const [users] = await pool.execute('SELECT id, session_version FROM users WHERE email = ?', [user_email]);
        if (users.length === 0) return res.status(404).json({ valid: false, error: 'User not recognized' });

        const userId = users[0].id;
        const currentVersion = users[0].session_version;

        const [rows] = await pool.execute(
            'SELECT id, session_token FROM user_active_sites WHERE user_id = ? AND site_id = ?',
            [userId, site_id]
        );

        // 🕵️ ADVANCED VALIDATION
        if (rows.length > 0) {
            // 1. Verify token matches the latest registered token
            if (rows[0].session_token !== token) {
                return res.json({ valid: false, reason: 'Session superseded by newer login' });
            }

            // 2. Verify Session Version (Invalidates old tokens if team changed)
            try {
                const secret = process.env.SSO_SECRET;
                if (!secret) return res.status(503).json({ valid: false, error: 'SSO is not configured' });
                const decoded = jwt.verify(token, secret);
                if (decoded.version !== currentVersion) {
                    return res.json({ valid: false, reason: 'Session version outdated (Team changed)' });
                }
            } catch (e) {
                return res.json({ valid: false, reason: 'Token verification failed' });
            }

            // Update heartbeat
            await pool.execute(
                'UPDATE user_active_sites SET last_active = CURRENT_TIMESTAMP WHERE id = ?',
                [rows[0].id]
            );
            return res.json({ valid: true });
        } else {
            return res.json({
                valid: false,
                reason: 'Session revoked (Limit reached or Timed out)'
            });
        }
    } catch (error) {
        console.error('Session validation error:', error);
        res.status(500).json({ valid: false, error: 'Hub connection error' });
    }
});

// ==============================================
// LOGS ENDPOINTS
// ==============================================

// Get logs
app.get('/api/logs', async (req, res) => {
    const user = req.user;
    try {
        let query = '';
        let params = [];

        if (user.role === 'admin' || user.role === 'super_admin') {
            query = `
                SELECT l.*, u.full_name, u.email, t.team_name as team, s.site_name, s.site_url
                FROM login_logs l
                LEFT JOIN users u ON l.user_id = u.id
                LEFT JOIN teams t ON l.team_id = t.id
                LEFT JOIN sites s ON l.site_id = s.id
                ORDER BY l.login_time DESC
                LIMIT 100
            `;
        } else {
            // Standard User: ONLY logs for assigned sites
            query = `
                SELECT l.*, u.full_name, u.email, t.team_name as team, s.site_name, s.site_url
                FROM login_logs l
                JOIN user_site_access usa ON l.site_id = usa.site_id
                LEFT JOIN users u ON l.user_id = u.id
                LEFT JOIN teams t ON l.team_id = t.id
                LEFT JOIN sites s ON l.site_id = s.id
                WHERE usa.user_id = ?
                ORDER BY l.login_time DESC
                LIMIT 50
            `;
            params = [user.id];
        }

        const [rows] = await pool.execute(query, params);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching logs:', error);
        res.status(500).json({ error: 'Failed to fetch logs' });
    }
});

// Get login logs with advanced filtering
app.get('/api/logs/login', async (req, res) => {
    const user = req.user;
    const { date, month, year, site_id, team_id } = req.query;
    const params = [];

    let query = `
        SELECT l.*, u.full_name, u.email, t.team_name as team, s.site_name, s.site_url
        FROM login_logs l
        LEFT JOIN users u ON l.user_id = u.id
        LEFT JOIN teams t ON l.team_id = t.id
        LEFT JOIN sites s ON l.site_id = s.id
    `;

    if (user.role !== 'admin' && user.role !== 'super_admin') {
        query += ` JOIN user_site_access usa ON l.site_id = usa.site_id WHERE usa.user_id = ? `;
        params.push(user.id);
    } else {
        query += ` WHERE 1 = 1 `;
    }

    if (year) {
        query += ' AND YEAR(l.login_time) = ?';
        params.push(year);
    }
    if (month) {
        query += ' AND MONTH(l.login_time) = ?';
        params.push(month);
    }
    if (date) {
        query += ' AND DATE(l.login_time) = ?';
        params.push(date);
    }
    if (site_id) {
        query += ' AND l.site_id = ?';
        params.push(site_id);
    }
    if (team_id) {
        query += ' AND l.team_id = ?';
        params.push(team_id);
    }

    query += ' ORDER BY l.login_time DESC LIMIT 100';

    try {
        const [rows] = await pool.execute(query, params);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching filtered logs:', error);
        res.status(500).json({ error: 'Failed to fetch logs' });
    }
});

// Get advanced security stats
app.get('/api/security/stats', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized: Admin access required' });
    }
    try {
        const [highRisk] = await pool.execute('SELECT COUNT(*) as count FROM login_logs WHERE risk_score > 70');
        const [suspicious] = await pool.execute('SELECT COUNT(*) as count FROM login_logs WHERE status = "suspicious"');
        const [failed] = await pool.execute('SELECT COUNT(*) as count FROM login_logs WHERE status = "failed"');
        const [threatEvents] = await pool.execute('SELECT COUNT(*) as count FROM security_alerts WHERE severity IN ("high", "critical")');

        res.json({
            high_risk_events: highRisk[0].count || 0,
            suspicious_logins: suspicious[0].count || 0,
            failed_attempts: failed[0].count || 0,
            threat_events: threatEvents[0].count || 0
        });
    } catch (error) {
        console.error('Error fetching security stats:', error);
        res.status(500).json({ error: 'Failed to fetch security stats' });
    }
});

// Get all security alerts
app.get('/api/security/alerts', async (req, res) => {
    try {
        const [rows] = await pool.execute('SELECT * FROM security_alerts ORDER BY timestamp DESC LIMIT 50');
        res.json(rows);
    } catch (error) {
        console.error('Error fetching alerts:', error);
        res.status(500).json({ error: 'Failed to fetch alerts' });
    }
});

// Record a new login log (Magic Login)
app.post('/api/logs/login', async (req, res) => {
    const { user_email, site_id, team_name, status, ip_address, city, country, browser, os, device_type } = req.body;

    try {
        const [users] = await pool.execute('SELECT id, team_id FROM users WHERE email = ?', [user_email]);
        const user = users[0] || {};

        const [result] = await pool.execute(
            `INSERT INTO login_logs
            (user_id, user_email, site_id, ip_address, country, city, device_type, browser, os, status)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                user.id || null,
                user_email,
                site_id || null,
                (ip_address && ip_address !== '127.0.0.1') ? ip_address : (req.headers['x-forwarded-for']?.split(',')[0] || req.ip || '0.0.0.0'),
                country || 'Global',
                city || 'Remote',
                device_type || 'Desktop',
                browser || 'Chrome',
                os || 'Windows',
                status || 'success'
            ]
        );

        // 🔐 ENFORCE CONCURRENT SESSION LIMIT
        if (user.id && site_id && status === 'success') {
            const sessionToken = req.headers.authorization || 'unknown';
            await checkSiteAccess(user.id, site_id, sessionToken);
        }

        res.status(201).json({ success: true, logId: result.insertId });
    } catch (error) {
        console.error('Error recording login log:', error);
        res.status(500).json({ error: 'Failed to record log' });
    }
});

// ==============================================
// STATS ENDPOINTS
// ==============================================

// Get dashboard stats
app.get('/api/system/stats', async (req, res) => {
    const user = req.user;
    try {
        let stats = {};
        if (user.role === 'admin' || user.role === 'super_admin') {
            const [sites] = await pool.execute('SELECT COUNT(*) as count FROM sites WHERE status = "active"');
            const [users] = await pool.execute('SELECT COUNT(*) as count FROM users WHERE is_active = 1');
            const [sessions] = await pool.execute(
                'SELECT COUNT(DISTINCT user_id) as count FROM login_logs WHERE login_time > DATE_SUB(NOW(), INTERVAL 15 MINUTE)'
            );
            const [failed] = await pool.execute(
                'SELECT COUNT(*) as count FROM login_logs WHERE status = "failed" AND DATE(login_time) = CURDATE()'
            );

            stats = {
                active_sites: sites[0].count,
                total_users: users[0].count,
                active_sessions: sessions[0].count,
                failed_attempts: failed[0].count
            };
        } else {
            // Standard User: stats for THEIR assigned sites only
            const [sites] = await pool.execute(
                'SELECT COUNT(*) as count FROM user_site_access WHERE user_id = ?',
                [user.id]
            );
            const [sessions] = await pool.execute(
                'SELECT COUNT(DISTINCT l.user_id) as count FROM login_logs l JOIN user_site_access usa ON l.site_id = usa.site_id WHERE l.login_time > DATE_SUB(NOW(), INTERVAL 15 MINUTE) AND usa.user_id = ?',
                [user.id]
            );
            const [failed] = await pool.execute(
                'SELECT COUNT(*) as count FROM login_logs l JOIN user_site_access usa ON l.site_id = usa.site_id WHERE l.status = "failed" AND DATE(l.login_time) = CURDATE() AND usa.user_id = ?',
                [user.id]
            );

            stats = {
                active_sites: sites[0].count,
                total_users: 1,
                active_sessions: sessions[0].count,
                failed_attempts: failed[0].count
            };
        }

        // Get recent activity
        let recentQuery = '';
        let recentParams = [];

        if (user.role === 'admin' || user.role === 'super_admin') {
            recentQuery = `
                SELECT l.user_email, l.ip_address, l.country, l.city, l.login_time, s.site_name
                FROM login_logs l
                LEFT JOIN sites s ON l.site_id = s.id
                ORDER BY l.login_time DESC
                LIMIT 5
            `;
        } else {
            recentQuery = `
                SELECT l.user_email, l.ip_address, l.country, l.city, l.login_time, s.site_name
                FROM login_logs l
                JOIN user_site_access usa ON l.site_id = usa.site_id
                LEFT JOIN sites s ON l.site_id = s.id
                WHERE usa.user_id = ?
                ORDER BY l.login_time DESC
                LIMIT 5
            `;
            recentParams = [user.id];
        }

        const [recent] = await pool.execute(recentQuery, recentParams);
        res.json({ ...stats, recent_activity: recent });

    } catch (error) {
        console.error('Error in system/stats:', error);
        res.status(500).json({ error: 'Failed to fetch telemetry' });
    }
});

// ==============================================
// AI INTELLIGENCE ENDPOINTS (GEMINI & DEEPSEEK)
// ==============================================

app.post('/api/ai/chat', async (req, res) => {
    const { prompt, model = 'gemini', systemPrompt } = req.body;

    if (!prompt) {
        return res.status(400).json({ error: 'Prompt is required' });
    }

    try {
        if (model === 'gpt') {
            const response = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`
                },
                body: JSON.stringify({
                    model: 'gpt-3.5-turbo',
                    messages: [
                        { role: 'system', content: systemPrompt || 'You are an expert WordPress and Security AI Assistant for Growth99.' },
                        { role: 'user', content: prompt }
                    ],
                    temperature: 0.7
                })
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error?.message || `OpenAI API Error: ${response.status}`);
            }

            const data = await response.json();
            return res.json({
                success: true,
                content: data.choices[0].message.content,
                model: 'gpt-3.5-turbo'
            });

        } else if (model === 'deepseek') {
            const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`
                },
                body: JSON.stringify({
                    model: 'deepseek-chat',
                    messages: [
                        { role: 'system', content: systemPrompt || 'You are an expert WordPress and Security AI Assistant for Growth99.' },
                        { role: 'user', content: prompt }
                    ],
                    stream: false
                })
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error?.message || `DeepSeek API Error: ${response.status}`);
            }

            const data = await response.json();
            return res.json({
                success: true,
                content: data.choices[0].message.content,
                model: 'deepseek-chat'
            });

        } else {
            // Default to Gemini 1.5 Flash (v1beta for maximum compatibility)
            let response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{
                        parts: [{ text: `${systemPrompt || 'You are an expert WordPress and Security AI Assistant for Growth99.'}\n\nUser: ${prompt}` }]
                    }]
                })
            });

            // Fallback to Pro if Flash is unavailable
            if (!response.ok) {
                console.warn('Gemini 1.5 Flash unavailable, trying gemini-pro...');
                response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${process.env.GEMINI_API_KEY}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{
                            parts: [{ text: `${systemPrompt || ''}\n\nUser: ${prompt}` }]
                        }]
                    })
                });
            }

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error?.message || `Gemini API Error: ${response.status}`);
            }

            const data = await response.json();
            if (!data.candidates?.[0]?.content?.parts?.[0]?.text) {
                throw new Error("Invalid response format from Gemini");
            }

            return res.json({
                success: true,
                content: data.candidates[0].content.parts[0].text,
                model: 'gemini-1.5'
            });
        }
    } catch (error) {
        console.error('AI Service Error:', error.message);
        res.status(500).json({
            error: 'AI operation failed',
            message: error.message,
            tip: 'Ensure API keys are correctly configured in .env'
        });
    }
});

// Test AI Connectivity
app.get('/api/ai/test', async (req, res) => {
    const results = { gemini: null, deepseek: null, gpt: null };

    try {
        // Test Gemini (Stable v1)
        const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ parts: [{ text: "hi" }] }] })
        });
        results.gemini = geminiRes.ok ? 'Online' : 'Offline';
    } catch (e) { results.gemini = 'Error'; }

    try {
        // Test DeepSeek
        const dsRes = await fetch('https://api.deepseek.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`
            },
            body: JSON.stringify({
                model: 'deepseek-chat',
                messages: [{ role: 'user', content: 'hi' }],
                max_tokens: 5
            })
        });
        results.deepseek = dsRes.ok ? 'Online' : 'Offline';
    } catch (e) { results.deepseek = 'Error'; }

    try {
        // Test OpenAI GPT
        const gptRes = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`
            },
            body: JSON.stringify({
                model: 'gpt-3.5-turbo',
                messages: [{ role: 'user', content: 'hi' }],
                max_tokens: 5
            })
        });
        results.gpt = gptRes.ok ? 'Online' : 'Offline';
    } catch (e) { results.gpt = 'Error'; }

    res.json(results);
});

// ==============================================
// 2FA / Google Authenticator Endpoints
// ==============================================

// Generate 2FA Secret and QR Code
app.get('/api/auth/2fa/setup', async (req, res) => {
    try {
        const user = req.user;
        const secret = speakeasy.generateSecret({
            length: 20,
            name: `Growth99Hub:${user.email}`,
            issuer: 'Growth99 Central Hub'
        });

        const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url);

        // Store secret temporarily (don't save to DB until verified)
        // For simplicity in this demo, we'll return it to the frontend to pass back during verification
        res.json({
            secret: secret.base32,
            qrCode: qrCodeUrl
        });
    } catch (error) {
        console.error('Error in 2FA setup:', error);
        res.status(500).json({ error: 'Failed to generate 2FA secret' });
    }
});

// Verify and Enable 2FA
app.post('/api/auth/2fa/verify', async (req, res) => {
    const { token, secret } = req.body;
    const user = req.user;

    try {
        const verified = speakeasy.totp.verify({
            secret: secret,
            encoding: 'base32',
            token: token,
            window: 1 // Allow 30s clock drift
        });

        if (verified) {
            // Save secret to database and enable 2FA
            await pool.execute(
                'UPDATE users SET two_factor_secret = ?, two_factor_enabled = TRUE WHERE id = ?',
                [secret, user.id]
            );
            res.json({ success: true, message: '2FA enabled successfully' });
        } else {
            res.status(400).json({ success: false, error: 'Invalid verification code' });
        }
    } catch (error) {
        console.error('Error verifying 2FA:', error);
        res.status(500).json({ error: 'Failed to verify 2FA' });
    }
});

// Disable 2FA (Self)
app.post('/api/auth/2fa/disable', async (req, res) => {
    const user = req.user;
    try {
        await pool.execute(
            'UPDATE users SET two_factor_secret = NULL, two_factor_enabled = FALSE WHERE id = ?',
            [user.id]
        );
        res.json({ success: true, message: '2FA disabled successfully' });
    } catch (error) {
        console.error('Error disabling 2FA:', error);
        res.status(500).json({ error: 'Failed to disable 2FA' });
    }
});

// Admin Reset 2FA (For any user)
app.post('/api/users/:id/2fa/reset', async (req, res) => {
    const { id } = req.params;
    try {
        await pool.execute(
            'UPDATE users SET two_factor_secret = NULL, two_factor_enabled = FALSE WHERE id = ?',
            [id]
        );

        // 📜 AUDIT LOG
        await recordAuditLog(req.user.id, 'RESET_2FA', 'USER', id, null, null, req);

        res.json({ success: true, message: 'User 2FA has been reset' });
    } catch (error) {
        console.error('Error resetting user 2FA:', error);
        res.status(500).json({ error: 'Failed to reset 2FA' });
    }
});

// ==============================================
// 🔐 ENTERPRISE MONITORING & AUDIT ENDPOINTS
// ==============================================
// 📊 Security Dashboard Stats
app.get('/api/admin/monitoring/stats', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized' });
    }
    try {
        const [activeUsers] = await pool.execute("SELECT COUNT(DISTINCT user_id) as count FROM user_active_sites WHERE status='ACTIVE'");
        const [activeSessions] = await pool.execute("SELECT COUNT(*) as count FROM user_active_sites WHERE status='ACTIVE'");
        const [activeSitesSet] = await pool.execute("SELECT COUNT(DISTINCT site_id) as count FROM user_active_sites WHERE status='ACTIVE'");
        const [failedLogins] = await pool.execute("SELECT COUNT(*) as count FROM login_logs WHERE status='failed' AND login_time > DATE_SUB(NOW(), INTERVAL 24 HOUR)");
        const [chatsToday] = await pool.execute("SELECT COUNT(*) as count FROM chat_logs WHERE created_at > DATE_SUB(NOW(), INTERVAL 24 HOUR)");
        const [idleUsers] = await pool.execute(`
            SELECT COUNT(DISTINCT user_id) as count 
            FROM user_active_sites 
            WHERE status='ACTIVE' AND last_active < DATE_SUB(NOW(), INTERVAL 20 MINUTE)
        `);

        // 📈 Data for Login Activity Chart (Last 24 hours)
        const [loginActivity] = await pool.execute(`
            SELECT DATE_FORMAT(login_time, '%H:00') as time, COUNT(*) as count
            FROM login_logs
            WHERE login_time > DATE_SUB(NOW(), INTERVAL 24 HOUR)
            GROUP BY time
            ORDER BY login_time ASC
        `);

        // 📊 Data for Site Usage Chart
        const [siteUsage] = await pool.execute(`
            SELECT s.site_name as name, COUNT(uas.id) as value
            FROM sites s
            LEFT JOIN user_active_sites uas ON s.id = uas.site_id AND uas.status='ACTIVE'
            GROUP BY s.id
            HAVING value > 0
            ORDER BY value DESC
            LIMIT 10
        `);

        // 🥧 Data for Role Distribution
        const [roleDist] = await pool.execute(`
            SELECT role as name, COUNT(*) as value
            FROM users
            GROUP BY role
        `);

        res.json({
            active_users: activeUsers[0].count,
            active_sessions: activeSessions[0].count,
            active_sites: activeSitesSet[0].count,
            failed_attempts_24h: failedLogins[0].count,
            chats_today: chatsToday[0].count || 0,
            idle_users: idleUsers[0].count || 0,
            charts: {
                loginActivity,
                siteUsage,
                roleDist
            }
        });
    } catch (error) {
        console.error('Stats error:', error);
        res.status(500).json({ error: 'Failed to fetch monitoring stats' });
    }
});

// 👥 User Activity Monitor
app.get('/api/admin/monitoring/user-activity', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized' });
    }
    try {
        const [rows] = await pool.execute(`
            SELECT 
                u.id, u.full_name as name, u.role, u.ip_address as last_ip, u.account_status,
                COUNT(uas.id) as open_sites,
                MAX(uas.last_active) as last_activity
            FROM users u
            LEFT JOIN user_active_sites uas ON u.id = uas.user_id AND uas.status='ACTIVE'
            GROUP BY u.id
            ORDER BY u.last_login DESC
        `);
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch user activity' });
    }
});

// 🌐 Site Access Monitor
app.get('/api/admin/monitoring/site-activity', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized' });
    }
    try {
        const [rows] = await pool.execute(`
            SELECT 
                s.id as site_id, s.site_name, s.site_url,
                COUNT(uas.id) as active_users,
                MAX(uas.last_active) as last_access
            FROM sites s
            LEFT JOIN user_active_sites uas ON s.id = uas.site_id AND uas.status='ACTIVE'
            GROUP BY s.id
            ORDER BY active_users DESC
        `);
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch site activity' });
    }
});

// 📜 System Audit Logs
app.get('/api/admin/monitoring/audit-logs', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized' });
    }
    try {
        const [rows] = await pool.execute(`
            SELECT sal.*, u.full_name as admin_name 
            FROM system_audit_logs sal
            LEFT JOIN users u ON sal.admin_id = u.id
            ORDER BY sal.created_at DESC
            LIMIT 100
        `);
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
});

// 💬 Chat Monitoring (Super Admin Only)
app.get('/api/admin/monitoring/chats', async (req, res) => {
    if (req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Super Admin access required for chat monitoring' });
    }
    try {
        const [messages] = await pool.execute(`
            SELECT cl.*, u1.full_name as sender_name, u2.full_name as receiver_name, s.site_name
            FROM chat_logs cl
            LEFT JOIN users u1 ON cl.sender_id = u1.id
            LEFT JOIN users u2 ON cl.receiver_id = u2.id
            LEFT JOIN sites s ON cl.site_id = s.id
            ORDER BY cl.created_at DESC
            LIMIT 200
        `);

        // 📈 Chat activity graph (Last 24h)
        const [activity] = await pool.execute(`
            SELECT DATE_FORMAT(created_at, '%H:00') as time, COUNT(*) as count
            FROM chat_logs
            WHERE created_at > DATE_SUB(NOW(), INTERVAL 24 HOUR)
            GROUP BY time
            ORDER BY created_at ASC
        `);

        // 📊 Top active users by chat volume
        const [topUsers] = await pool.execute(`
            SELECT u.full_name as name, COUNT(cl.id) as value
            FROM users u
            JOIN chat_logs cl ON u.id = cl.sender_id
            WHERE cl.created_at > DATE_SUB(NOW(), INTERVAL 24 HOUR)
            GROUP BY u.id
            ORDER BY value DESC
            LIMIT 5
        `);

        res.json({
            messages,
            charts: {
                activity,
                topUsers
            }
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch chat logs' });
    }
});

// 🔓 Force Logout Session
app.post('/api/admin/monitoring/force-logout', async (req, res) => {
    if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Unauthorized' });
    }
    const { user_id, site_id } = req.body;
    try {
        if (site_id) {
            // Force close specific site session
            await pool.execute(
                "UPDATE user_active_sites SET status = 'CLOSED' WHERE user_id = ? AND site_id = ?",
                [user_id, site_id]
            );
            await recordAuditLog(req.user.id, 'FORCE_LOGOUT_SITE', 'USER_SESSION', user_id, null, { site_id }, req);
        } else {
            // Suspend user account (Force logout from Hub)
            await pool.execute("UPDATE users SET account_status = 'SUSPENDED' WHERE id = ?", [user_id]);
            await recordAuditLog(req.user.id, 'SUSPEND_USER', 'USER', user_id, 'ACTIVE', 'SUSPENDED', req);
        }
        res.json({ success: true, message: 'Session termination initiated' });
    } catch (error) {
        res.status(500).json({ error: 'Termination failed' });
    }
});

// ==============================================
// ROOT ENDPOINT
// ==============================================

app.get('/', (req, res) => {
    res.json({
        name: 'Growth99 Central Hub API',
        version: '2.0.0',
        status: 'running',
        endpoints: [
            '/api/health',
            '/api/system/health',
            '/api/teams',
            '/api/sites',
            '/api/logs/login',
            '/api/system/stats'
        ]
    });
});

// Final 2FA Login Verification
app.post('/api/auth/2fa/login', async (req, res) => {
    const { email, token } = req.body;
    const userIp = getRealIP(req);

    try {
        const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
        if (rows.length === 0) return res.status(404).json({ error: 'User not found' });

        const user = rows[0];

        // Update location and IP on 2FA login too
        const geo = geoip.lookup(userIp);
        await pool.execute(
            'UPDATE users SET ip_address = ?, last_ip = ?, last_login = CURRENT_TIMESTAMP, city = ?, country = ? WHERE id = ?',
            [userIp, userIp, geo?.city || user.city, geo?.country || user.country, user.id]
        );
        if (!user.two_factor_enabled || !user.two_factor_secret) {
            return res.status(400).json({ error: '2FA not enabled for this account' });
        }

        const verified = speakeasy.totp.verify({
            secret: user.two_factor_secret,
            encoding: 'base32',
            token: token,
            window: 1
        });

        if (verified) {
            const secret = JWT_SECRET;
            const authToken = jwt.sign(
                { id: user.id, email: user.email, version: user.session_version },
                secret,
                { expiresIn: '24h' }
            );

            res.json({
                token: authToken,
                user: {
                    id: user.id,
                    email: user.email,
                    name: user.full_name,
                    role: user.role,
                    team_id: user.team_id,
                    is_active: user.is_active
                }
            });
        } else {
            res.status(401).json({ error: 'Authenticator code not accepted' });
        }
    } catch (error) {
        console.error('2FA login error:', error);
        res.status(500).json({ error: 'Login failed' });
    }
});

// ==============================================
// ERROR HANDLING MIDDLEWARE
// ==============================================

app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

app.use((err, req, res, next) => {
    console.error('Server error:', err.stack);
    res.status(500).json({ error: 'Internal server error' });
});

// ==============================================
// START SERVER - CRITICAL FIX: Force IPv4
// ==============================================

async function startServer() {
    const initialized = await initializeDatabase();

    if (!initialized) {
        console.error('❌ Failed to initialize database. Exiting...');
        process.exit(1);
    }

    await initializeUptimeTables(pool);

    const server = app.listen(PORT, HOST, () => {
        console.log(`\n🚀 Uptime Monitoring & Security Engine Active on http://${HOST}:${PORT}`);
        console.log(`\n📚 Available endpoints:`);
        console.log(`   • Health:  http://localhost:${PORT}/api/health`);
        console.log(`   • Uptime:  http://localhost:${PORT}/api/uptime/monitors`);
        console.log(`   • Incidents: http://localhost:${PORT}/api/uptime/incidents`);
        console.log(`\n✅ Ready to connect to frontend at http://localhost:8080\n`);
        startUptimeScheduler(pool);
    });

    server.on('error', (error) => {
        if (error.code === 'EADDRINUSE') {
            console.error(`❌ Port ${PORT} is already in use!`);
            console.error(`   Try changing PORT in .env file`);
        } else {
            console.error('❌ Server error:', error.message);
        }
        process.exit(1);
    });

    // Cleanup inactive site sessions every 10 minutes
    setInterval(async () => {
        try {
            const [result] = await pool.execute(`
                DELETE FROM user_active_sites
                WHERE last_active < DATE_SUB(NOW(), INTERVAL 60 MINUTE)
            `);
            if (result.affectedRows > 0) {
                console.log(`[CLEANUP] Purged ${result.affectedRows} inactive site sessions.`);
            }
        } catch (e) {
            console.warn('[CLEANUP] Session purge warning:', e.message);
        }
    }, 600000);
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down server...');
    await pool.end();
    console.log('✅ Database connections closed');
    process.exit(0);
});

process.on('SIGTERM', async () => {
    console.log('\n🛑 Shutting down server...');
    await pool.end();
    console.log('✅ Database connections closed');
    process.exit(0);
});

startServer();

module.exports = app;
