const express = require('express');
const router = express.Router();
const mysql = require('mysql2/promise');
const { protect } = require('../middleware/authMiddleware');

let pool;
async function getPool() {
    if (!pool) {
        pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: 'central_auth_env',
            port: process.env.DB_PORT || 3306,
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0
        });
    }
    return pool;
}

// ============================================
// 1. DASHBOARD OVERVIEW (Step 8)
// ============================================
router.get('/dashboard/:companyId', protect, async (req, res) => {
    const { companyId } = req.params;
    const userId = req.user.id;

    try {
        const db = await getPool();
        
        // 1. Verify Access
        const [accessCheck] = await db.execute('SELECT role FROM company_users WHERE user_id = ? AND company_id = ? AND status = "active"', [userId, companyId]);
        if (accessCheck.length === 0) return res.status(403).json({ error: 'Access Denied' });

        const userRole = accessCheck[0].role;

        // 2. Fetch Dashboard Widgets (Role-Based Content)
        let responsePayload = {
            role: userRole,
            widgets: {},
            activity_feed: []
        };

        // If admin/owner, show more stats
        if (['owner', 'admin'].includes(userRole)) {
            // Sites count
            const [sites] = await db.execute('SELECT COUNT(id) as total FROM sites WHERE company_id = ?', [companyId]);
            // Members count
            const [members] = await db.execute('SELECT COUNT(id) as total FROM company_users WHERE company_id = ?', [companyId]);
            // Failed logins (last 24h)
            const [failedLogins] = await db.execute('SELECT COUNT(id) as total FROM login_logs WHERE company_id = ? AND status = "failed" AND login_time > DATE_SUB(NOW(), INTERVAL 24 HOUR)', [companyId]);

            responsePayload.widgets = {
                total_sites: sites[0].total,
                total_members: members[0].total,
                security_alerts: failedLogins[0].total
            };
        } else {
            // General user widgets
            responsePayload.widgets = {
                message: 'Welcome to your company dashboard'
            };
        }

        // 3. Activity Feed (Mocked or queried from logs)
        const [recentLogs] = await db.execute(`
            SELECT u.name, l.status, l.login_time, l.ip_address 
            FROM login_logs l 
            JOIN users u ON l.user_id = u.id 
            WHERE l.company_id = ? 
            ORDER BY l.login_time DESC LIMIT 10
        `, [companyId]);

        responsePayload.activity_feed = recentLogs;

        res.json(responsePayload);

    } catch (error) {
        console.error('Dashboard Error:', error);
        res.status(500).json({ error: 'Failed to build dashboard data' });
    }
});

// ============================================
// 2. USER PROFILE & SETTINGS
// ============================================
router.get('/profile', protect, async (req, res) => {
    try {
        const db = await getPool();
        const [users] = await db.execute('SELECT id, name, email, google_id, github_id, two_factor_enabled FROM users WHERE id = ?', [req.user.id]);
        
        if (users.length === 0) return res.status(404).json({ error: 'User not found' });
        
        // Active Sessions
        const [sessions] = await db.execute('SELECT id, created_at, expires_at FROM user_sessions WHERE user_id = ?', [req.user.id]);
        
        res.json({
            profile: users[0],
            active_sessions: sessions.length
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch profile' });
    }
});

// Update Profile
router.put('/profile', protect, async (req, res) => {
    const { name } = req.body;
    
    try {
        const db = await getPool();
        await db.execute('UPDATE users SET name = ? WHERE id = ?', [name, req.user.id]);
        res.json({ message: 'Profile updated' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to update profile' });
    }
});

module.exports = router;
