const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const mysql = require('mysql2/promise');
const { OAuth2Client } = require('google-auth-library');

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const JWT_SECRET = process.env.JWT_SECRET;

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
// 1. JWT TOKEN GENERATION (Helper)
// ============================================
const generateTokens = (user) => {
    const accessToken = jwt.sign(
        { id: user.id, email: user.email },
        JWT_SECRET,
        { expiresIn: '15m' }
    );
    const refreshToken = jwt.sign(
        { id: user.id },
        JWT_SECRET,
        { expiresIn: '7d' }
    );
    return { accessToken, refreshToken };
};

// ============================================
// 2. GOOGLE OAUTH LOGIN/REGISTER
// ============================================
router.post('/google', async (req, res) => {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'OAuth Token required' });

    try {
        const ticket = await client.verifyIdToken({
            idToken: token,
            audience: process.env.GOOGLE_CLIENT_ID,
        });
        const payload = ticket.getPayload();
        const { sub, email, name } = payload;

        const db = await getPool();

        // Check if user exists
        const [users] = await db.execute('SELECT * FROM users WHERE email = ?', [email]);
        let user = users[0];

        if (!user) {
            // Register new user dynamically (Free Open Source model)
            const userId = uuidv4();
            await db.execute(
                'INSERT INTO users (id, name, email, google_id, last_login) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)',
                [userId, name, email, sub]
            );
            user = { id: userId, name, email, google_id: sub };
        } else {
            // Update last login
            await db.execute('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);
        }

        // Generate Session & Tokens
        const { accessToken, refreshToken } = generateTokens(user);
        const jti = uuidv4();
        
        // Store refresh session mapped to user
        await db.execute(
            'INSERT INTO user_sessions (id, user_id, token_jti, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))',
            [uuidv4(), user.id, jti]
        );

        res.json({
            success: true,
            accessToken,
            refreshToken,
            user: { id: user.id, name: user.name, email: user.email }
        });

    } catch (error) {
        console.error('Google OAuth Error:', error);
        res.status(401).json({ error: 'Authentication Failed' });
    }
});

// ============================================
// 3. LOGOUT & SESSION REVOCATION
// ============================================
router.post('/logout', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(400).json({ error: 'Provide auth token' });

    try {
        // Technically, client deletes their access token.
        // We could require a jti to delete the refresh session for full secure logout.
        // Simplified logout for Phase 1:
        res.json({ success: true, message: 'Logged out successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Logout failed' });
    }
});

// ============================================
// 4. GET MY COMPANIES (DASHBOARD)
// ============================================
router.get('/me/companies', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Unauthorized' });

    const token = authHeader.split(' ')[1];
    let userId;

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        userId = decoded.id;
    } catch (e) {
        return res.status(401).json({ error: 'Invalid or Expired Token' });
    }

    try {
        const db = await getPool();
        const [companies] = await db.execute(`
            SELECT c.id, c.name, c.domain, cu.role, cu.status
            FROM companies c
            INNER JOIN company_users cu ON c.id = cu.company_id
            WHERE cu.user_id = ? AND cu.status = 'active'
        `, [userId]);

        res.json({ companies });
    } catch (error) {
        console.error('Fetch companies error:', error);
        res.status(500).json({ error: 'Database fetch failed' });
    }
});

module.exports = router;
