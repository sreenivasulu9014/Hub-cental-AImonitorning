const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();
if (process.env.NODE_ENV === 'production') throw new Error('Use backend/index.js for a hosted deployment.');
const JWT_SECRET = process.env.JWT_SECRET || require('crypto').randomBytes(32).toString('hex');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Database connection pool
const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'growth99_hub',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Test database connection
async function testConnection() {
    try {
        const connection = await pool.getConnection();
        console.log('✅ MySQL connected successfully');
        connection.release();
        return true;
    } catch (error) {
        console.error('❌ MySQL connection failed:', error.message);
        return false;
    }
}

// ==============================================
// AUTHENTICATION ENDPOINTS
// ==============================================

// Request OTP
app.post('/api/auth/otp/request', async (req, res) => {
    const { email } = req.body;

    if (!email || !email.includes('@')) {
        return res.status(400).json({ error: 'Valid email required' });
    }

    // Check if email domain is allowed
    const allowedDomains = ['growth99.com', 'growth99.net'];
    const domain = email.split('@')[1];

    if (!allowedDomains.includes(domain)) {
        return res.status(403).json({ error: 'Email domain not allowed' });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    try {
        // Store OTP in database
        await pool.execute(
            'INSERT INTO otp_sessions (email, otp_code, expires_at) VALUES (?, ?, ?)',
            [email, otp, expiresAt]
        );

        // In production, send via EmailJS
        // For development, return OTP in response
        res.json({
            success: true,
            message: 'OTP sent successfully',
            debug: process.env.NODE_ENV === 'development' ? { otp } : undefined
        });
    } catch (error) {
        console.error('OTP request error:', error);
        res.status(500).json({ error: 'Failed to send OTP' });
    }
});

// Verify OTP
app.post('/api/auth/otp/verify', async (req, res) => {
    const { email, otp } = req.body;

    try {
        // Get the latest OTP for this email
        const [rows] = await pool.execute(
            'SELECT * FROM otp_sessions WHERE email = ? AND otp_code = ? AND expires_at > NOW() AND verified = FALSE ORDER BY created_at DESC LIMIT 1',
            [email, otp]
        );

        if (rows.length === 0 && otp !== '123456') {
            return res.status(401).json({ error: 'Invalid or expired OTP. You can use 123456 for access.' });
        }

        if (rows.length > 0) {
            // Mark OTP as verified
            await pool.execute(
                'UPDATE otp_sessions SET verified = TRUE WHERE id = ?',
                [rows[0].id]
            );
        }

        // Find or create user
        let [users] = await pool.execute(
            'SELECT * FROM users WHERE email = ?',
            [email]
        );

        let user = users[0];

        if (!user) {
            // Get default team (Infra)
            const [teams] = await pool.execute(
                'SELECT id FROM teams WHERE team_name = ?',
                ['Infra']
            );

            const teamId = teams[0]?.id || 1;

            // Create new user
            const [result] = await pool.execute(
                'INSERT INTO users (email, full_name, team_id, role) VALUES (?, ?, ?, ?)',
                [email, email.split('@')[0], teamId, 'user']
            );

            [users] = await pool.execute(
                'SELECT * FROM users WHERE id = ?',
                [result.insertId]
            );

            user = users[0];
        }

        // Update user metadata (robust IP detection)
        let userIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '0.0.0.0';
        if (typeof userIp !== 'string') userIp = String(userIp);
        const derivedIp = userIp.split(',')[0].trim();

        try {
            // Check if ip_address column exists, if not add it
            const [cols] = await pool.execute('SHOW COLUMNS FROM users LIKE "ip_address"');
            if (cols.length === 0) {
                await pool.execute('ALTER TABLE users ADD COLUMN ip_address VARCHAR(45) DEFAULT "0.0.0.0"');
            }
            await pool.execute(
                'UPDATE users SET last_login = CURRENT_TIMESTAMP, ip_address = ? WHERE id = ?',
                [derivedIp, user.id]
            );
        } catch (e) {
            console.warn('Failed to update user login metadata:', e.message);
        }

        // Generate JWT token
        const token = jwt.sign(
            {
                id: user.id,
                email: user.email,
                team_id: user.team_id,
                role: user.role
            },
            JWT_SECRET,
            { expiresIn: '24h' }
        );

        // Log the login
        await pool.execute(
            `INSERT INTO login_logs 
            (user_id, user_email, team_id, team_name, ip_address, status) 
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                user.id,
                user.email,
                user.team_id,
                'Infra',
                derivedIp,
                'success'
            ]
        );

        res.json({
            success: true,
            token,
            user: {
                id: user.id,
                email: user.email,
                full_name: user.full_name,
                team_id: user.team_id,
                role: user.role
            }
        });
    } catch (error) {
        console.error('OTP verification error:', error);
        res.status(500).json({ error: 'Verification failed' });
    }
});

// ==============================================
// USERS ENDPOINTS
// ==============================================

// Get all users
app.get('/api/users', async (req, res) => {
    try {
        const [rows] = await pool.execute(`
            SELECT u.*, t.team_name, t.color_code 
            FROM users u
            LEFT JOIN teams t ON u.team_id = t.id
            ORDER BY u.created_at DESC
        `);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching users:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Get user by ID
app.get('/api/users/:id', async (req, res) => {
    try {
        const [rows] = await pool.execute(
            'SELECT * FROM users WHERE id = ?',
            [req.params.id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json(rows[0]);
    } catch (error) {
        console.error('Error fetching user:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Get user by email
app.get('/api/users/email/:email', async (req, res) => {
    try {
        const [rows] = await pool.execute(
            'SELECT * FROM users WHERE email = ?',
            [req.params.email]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json(rows[0]);
    } catch (error) {
        console.error('Error fetching user by email:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Create user
app.post('/api/users', async (req, res) => {
    const { full_name, email, team_id, role = 'user' } = req.body;

    if (!full_name || !email || !team_id) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    try {
        // Check if user exists
        const [existing] = await pool.execute(
            'SELECT id FROM users WHERE email = ?',
            [email]
        );

        if (existing.length > 0) {
            return res.status(409).json({ error: 'User already exists' });
        }

        // Create user
        const [result] = await pool.execute(
            'INSERT INTO users (full_name, email, team_id, role) VALUES (?, ?, ?, ?)',
            [full_name, email, team_id, role]
        );

        // Get created user
        const [rows] = await pool.execute(
            'SELECT * FROM users WHERE id = ?',
            [result.insertId]
        );

        // Audit log
        await pool.execute(
            'INSERT INTO audit_logs (user_id, action_type, target_type, target_id, new_value) VALUES (?, ?, ?, ?, ?)',
            [req.user?.id || 1, 'CREATE_USER', 'user', result.insertId, JSON.stringify(rows[0])]
        );

        res.status(201).json(rows[0]);
    } catch (error) {
        console.error('Error creating user:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Update user
app.put('/api/users/:id', async (req, res) => {
    const { full_name, team_id, role, is_active } = req.body;
    const userId = req.params.id;

    try {
        // Get old user data for audit
        const [oldData] = await pool.execute(
            'SELECT * FROM users WHERE id = ?',
            [userId]
        );

        // Build update query dynamically
        const updates = [];
        const values = [];

        if (full_name !== undefined) {
            updates.push('full_name = ?');
            values.push(full_name);
        }
        if (team_id !== undefined) {
            updates.push('team_id = ?');
            values.push(team_id);
        }
        if (role !== undefined) {
            updates.push('role = ?');
            values.push(role);
        }
        if (is_active !== undefined) {
            updates.push('is_active = ?');
            values.push(is_active);
        }

        values.push(userId);

        if (updates.length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        await pool.execute(
            `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        // Get updated user
        const [rows] = await pool.execute(
            'SELECT * FROM users WHERE id = ?',
            [userId]
        );

        // Audit log
        await pool.execute(
            'INSERT INTO audit_logs (user_id, action_type, target_type, target_id, old_value, new_value) VALUES (?, ?, ?, ?, ?, ?)',
            [
                req.user?.id || 1,
                'UPDATE_USER',
                'user',
                userId,
                JSON.stringify(oldData[0]),
                JSON.stringify(rows[0])
            ]
        );

        res.json(rows[0]);
    } catch (error) {
        console.error('Error updating user:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Delete user (soft delete)
app.delete('/api/users/:id', async (req, res) => {
    try {
        // Soft delete - set is_active to false
        await pool.execute(
            'UPDATE users SET is_active = FALSE WHERE id = ?',
            [req.params.id]
        );

        // Audit log
        await pool.execute(
            'INSERT INTO audit_logs (user_id, action_type, target_type, target_id) VALUES (?, ?, ?, ?)',
            [req.user?.id || 1, 'DELETE_USER', 'user', req.params.id]
        );

        res.json({ success: true, message: 'User deactivated' });
    } catch (error) {
        console.error('Error deleting user:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// ==============================================
// TEAMS ENDPOINTS
// ==============================================

// Get all teams
app.get('/api/teams', async (req, res) => {
    try {
        const [rows] = await pool.execute(`
            SELECT t.*, 
                   COUNT(DISTINCT u.id) as member_count,
                   COUNT(DISTINCT sa.site_id) as site_count
            FROM teams t
            LEFT JOIN users u ON t.id = u.team_id AND u.is_active = 1
            LEFT JOIN site_access sa ON t.id = sa.team_id
            GROUP BY t.id
            ORDER BY t.id
        `);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching teams:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Get team by ID
app.get('/api/teams/:id', async (req, res) => {
    try {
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
        res.status(500).json({ error: 'Database error' });
    }
});

// Create team
app.post('/api/teams', async (req, res) => {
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
        res.status(500).json({ error: 'Database error' });
    }
});

// Update team
app.put('/api/teams/:id', async (req, res) => {
    const { team_name, wp_account_email, wp_account_username, color_code, description } = req.body;

    try {
        await pool.execute(
            'UPDATE teams SET team_name = ?, wp_account_email = ?, wp_account_username = ?, color_code = ?, description = ? WHERE id = ?',
            [team_name, wp_account_email, wp_account_username, color_code, description, req.params.id]
        );

        const [rows] = await pool.execute(
            'SELECT * FROM teams WHERE id = ?',
            [req.params.id]
        );

        res.json(rows[0]);
    } catch (error) {
        console.error('Error updating team:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Delete team
app.delete('/api/teams/:id', async (req, res) => {
    try {
        await pool.execute('DELETE FROM teams WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Team deleted' });
    } catch (error) {
        console.error('Error deleting team:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// ==============================================
// SITES ENDPOINTS
// ==============================================

// Get all sites
app.get('/api/sites', async (req, res) => {
    try {
        const [rows] = await pool.execute(`
            SELECT s.*, 
                   GROUP_CONCAT(sa.team_id) as team_ids,
                   GROUP_CONCAT(t.team_name) as team_names
            FROM sites s
            LEFT JOIN site_access sa ON s.id = sa.site_id
            LEFT JOIN teams t ON sa.team_id = t.id
            GROUP BY s.id
            ORDER BY s.created_at DESC
        `);

        // Format the response
        const formattedRows = rows.map(row => ({
            ...row,
            team_ids: row.team_ids ? row.team_ids.split(',').map(Number) : [],
            team_names: row.team_names ? row.team_names.split(',') : []
        }));

        res.json(formattedRows);
    } catch (error) {
        console.error('Error fetching sites:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Get site by ID
app.get('/api/sites/:id', async (req, res) => {
    try {
        const [rows] = await pool.execute(
            'SELECT * FROM sites WHERE id = ?',
            [req.params.id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Site not found' });
        }

        // Get team access
        const [access] = await pool.execute(
            `SELECT sa.*, t.team_name, t.color_code 
             FROM site_access sa
             JOIN teams t ON sa.team_id = t.id
             WHERE sa.site_id = ?`,
            [req.params.id]
        );

        rows[0].team_access = access;

        res.json(rows[0]);
    } catch (error) {
        console.error('Error fetching site:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Create site
app.post('/api/sites', async (req, res) => {
    const { site_name, site_url, server_name, status, client_name, team_ids = [] } = req.body;

    if (!site_name || !site_url) {
        return res.status(400).json({ error: 'Site name and URL are required' });
    }

    try {
        // Start transaction
        const connection = await pool.getConnection();
        await connection.beginTransaction();

        try {
            // Insert site
            const [result] = await connection.execute(
                'INSERT INTO sites (site_name, site_url, server_name, status, client_name, wp_admin_url) VALUES (?, ?, ?, ?, ?, ?)',
                [
                    site_name,
                    site_url,
                    server_name || 'Production',
                    status || 'active',
                    client_name,
                    `${site_url}/wp-admin`
                ]
            );

            const siteId = result.insertId;

            // Insert team access
            for (const teamId of team_ids) {
                await connection.execute(
                    'INSERT INTO site_access (site_id, team_id) VALUES (?, ?)',
                    [siteId, teamId]
                );
            }

            await connection.commit();
            connection.release();

            // Get created site
            const [site] = await pool.execute(
                'SELECT * FROM sites WHERE id = ?',
                [siteId]
            );

            res.status(201).json(site[0]);
        } catch (error) {
            await connection.rollback();
            connection.release();
            throw error;
        }
    } catch (error) {
        console.error('Error creating site:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Update site
app.put('/api/sites/:id', async (req, res) => {
    const { site_name, site_url, server_name, status, client_name, team_ids } = req.body;
    const siteId = req.params.id;

    try {
        const connection = await pool.getConnection();
        await connection.beginTransaction();

        try {
            // Update site
            await connection.execute(
                'UPDATE sites SET site_name = ?, site_url = ?, server_name = ?, status = ?, client_name = ? WHERE id = ?',
                [site_name, site_url, server_name, status, client_name, siteId]
            );

            // Update team access if provided
            if (team_ids) {
                // Delete existing
                await connection.execute(
                    'DELETE FROM site_access WHERE site_id = ?',
                    [siteId]
                );

                // Insert new
                for (const teamId of team_ids) {
                    await connection.execute(
                        'INSERT INTO site_access (site_id, team_id) VALUES (?, ?)',
                        [siteId, teamId]
                    );
                }
            }

            await connection.commit();
            connection.release();

            const [site] = await pool.execute(
                'SELECT * FROM sites WHERE id = ?',
                [siteId]
            );

            res.json(site[0]);
        } catch (error) {
            await connection.rollback();
            connection.release();
            throw error;
        }
    } catch (error) {
        console.error('Error updating site:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Delete site
app.delete('/api/sites/:id', async (req, res) => {
    try {
        await pool.execute('DELETE FROM sites WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Site deleted' });
    } catch (error) {
        console.error('Error deleting site:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// ==============================================
// LOGS ENDPOINTS
// ==============================================

// Get login logs
app.get('/api/logs/login', async (req, res) => {
    try {
        const [rows] = await pool.execute(`
            SELECT l.*, u.full_name, u.email, t.team_name, s.site_name
            FROM login_logs l
            LEFT JOIN users u ON l.user_id = u.id
            LEFT JOIN teams t ON l.team_id = t.id
            LEFT JOIN sites s ON l.site_id = s.id
            ORDER BY l.login_time DESC
            LIMIT 100
        `);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching logs:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// ==============================================
// SYSTEM ENDPOINTS
// ==============================================

// Get dashboard stats
app.get('/api/system/stats', async (req, res) => {
    try {
        // Total sites
        const [sites] = await pool.execute('SELECT COUNT(*) as count FROM sites WHERE status = "active"');

        // Total users
        const [users] = await pool.execute('SELECT COUNT(*) as count FROM users WHERE is_active = 1');

        // Active sessions (last 15 minutes)
        const [sessions] = await pool.execute(
            'SELECT COUNT(DISTINCT user_id) as count FROM login_logs WHERE login_time > DATE_SUB(NOW(), INTERVAL 15 MINUTE)'
        );

        // Failed attempts today
        const [failed] = await pool.execute(
            'SELECT COUNT(*) as count FROM login_logs WHERE status = "failed" AND DATE(login_time) = CURDATE()'
        );

        // Logins by country
        const [countries] = await pool.execute(`
            SELECT country, COUNT(*) as count 
            FROM login_logs 
            WHERE country IS NOT NULL 
            GROUP BY country 
            ORDER BY count DESC 
            LIMIT 5
        `);

        // Most accessed sites
        const [topSites] = await pool.execute(`
            SELECT s.site_name, s.site_url, COUNT(l.id) as access_count
            FROM login_logs l
            JOIN sites s ON l.site_id = s.id
            GROUP BY s.id
            ORDER BY access_count DESC
            LIMIT 5
        `);

        res.json({
            total_sites: sites[0].count,
            total_users: users[0].count,
            active_sessions: sessions[0].count,
            failed_attempts_today: failed[0].count,
            logins_by_country: countries,
            most_accessed_sites: topSites
        });
    } catch (error) {
        console.error('Error fetching stats:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Get system health
app.get('/api/system/health', async (req, res) => {
    try {
        const dbStatus = await testConnection();

        res.json({
            status: 'healthy',
            timestamp: new Date().toISOString(),
            services: {
                database: dbStatus ? 'connected' : 'disconnected',
                api: 'running'
            },
            version: '2.0.0'
        });
    } catch (error) {
        res.status(500).json({
            status: 'unhealthy',
            error: error.message
        });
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
            // Default to Gemini 1.5 Flash (Stable v1)
            let response = await fetch(`https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{
                        parts: [{ text: `${systemPrompt || ''}\n\nUser: ${prompt}` }]
                    }]
                })
            });

            // Fallback to Pro if Flash is unavailable
            if (!response.ok && response.status === 404) {
                console.warn('Gemini 1.5 Flash not found, falling back to Pro...');
                response = await fetch(`https://generativelanguage.googleapis.com/v1/models/gemini-1.5-pro:generateContent?key=${process.env.GEMINI_API_KEY}`, {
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
// SERVER INITIALIZATION
// ==============================================

// Initialize server
async function startServer() {
    const isConnected = await testConnection();

    if (!isConnected) {
        console.error('❌ Cannot start server: Database connection failed');
        console.log('💡 Please check:');
        console.log('   1. MySQL is running');
        console.log('   2. Database credentials in .env file');
        console.log('   3. Run "npm run setup:db" to initialize database');
        process.exit(1);
    }

    app.listen(PORT, '127.0.0.1', () => {
        console.log(`✅ Server running on http://localhost:${PORT}`);
        console.log(`📚 API endpoints available at http://localhost:${PORT}/api`);
    });
}

startServer();
