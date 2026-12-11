const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const path = require('path');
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

// Set up file storage for Logo uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, path.join(__dirname, '../../uploads/logos/')); // Ensure this dir exists
    },
    filename: function (req, file, cb) {
        cb(null, uuidv4() + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// ============================================
// 1. COMPANY REGISTRATION
// ============================================
router.post('/', protect, async (req, res) => {
    const { name, domain } = req.body;
    const userId = req.user.id;

    if (!name || !domain) {
        return res.status(400).json({ error: 'Company Name and Domain are required' });
    }

    try {
        const db = await getPool();
        
        // Check if domain exists
        const [existing] = await db.execute('SELECT id FROM companies WHERE domain = ?', [domain]);
        if (existing.length > 0) {
            return res.status(409).json({ error: 'Domain already registered' });
        }

        const companyId = uuidv4();
        await db.execute(
            'INSERT INTO companies (id, name, domain) VALUES (?, ?, ?)',
            [companyId, name, domain]
        );

        // Map the user as the OWNER
        const cuId = uuidv4();
        await db.execute(
            'INSERT INTO company_users (id, company_id, user_id, role, status) VALUES (?, ?, ?, ?, ?)',
            [cuId, companyId, userId, 'owner', 'active']
        );

        res.status(201).json({ message: 'Company created successfully', companyId });
    } catch (error) {
        console.error('Company creation error:', error);
        res.status(500).json({ error: 'Failed to create company' });
    }
});

// ============================================
// 2. SUBDOMAIN VALIDATION
// ============================================
router.get('/check-domain', protect, async (req, res) => {
    const { domain } = req.query;
    if (!domain) return res.status(400).json({ error: 'Domain is required' });

    try {
        const db = await getPool();
        const [existing] = await db.execute('SELECT id FROM companies WHERE domain = ?', [domain]);
        res.json({ available: existing.length === 0 });
    } catch (error) {
        res.status(500).json({ error: 'Database query failed' });
    }
});

// ============================================
// 3. COMPANY SETTINGS CRUD & LOGO UPLOAD
// ============================================

// Get details (Requires user to be in the company)
router.get('/:id', protect, async (req, res) => {
    const companyId = req.params.id;
    const userId = req.user.id;

    try {
        const db = await getPool();
        
        // Authorization & Fetch
        const [compRows] = await db.execute(`
            SELECT c.*, cu.role 
            FROM companies c 
            INNER JOIN company_users cu ON c.id = cu.company_id 
            WHERE c.id = ? AND cu.user_id = ?
        `, [companyId, userId]);

        if (compRows.length === 0) return res.status(403).json({ error: 'Access Denied' });

        res.json({ company: compRows[0] });
    } catch (error) {
        res.status(500).json({ error: 'Failed to retrieve company details' });
    }
});

// Update settings
router.put('/:id', protect, async (req, res) => {
    const companyId = req.params.id;
    const { name, domain } = req.body;
    const userId = req.user.id;

    try {
        const db = await getPool();
        const [check] = await db.execute('SELECT role FROM company_users WHERE user_id = ? AND company_id = ?', [userId, companyId]);
        if (check.length === 0 || !['owner', 'admin'].includes(check[0].role)) {
            return res.status(403).json({ error: 'Admin access required to modify settings' });
        }

        await db.execute('UPDATE companies SET name = COALESCE(?, name), domain = COALESCE(?, domain) WHERE id = ?', [name, domain, companyId]);
        res.json({ message: 'Company settings updated' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to update settings' });
    }
});

// Logo upload
router.post('/:id/logo', protect, upload.single('logo'), async (req, res) => {
    const companyId = req.params.id;
    const userId = req.user.id;

    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    try {
        const db = await getPool();
        const [check] = await db.execute('SELECT role FROM company_users WHERE user_id = ? AND company_id = ?', [userId, companyId]);
        if (check.length === 0 || !['owner', 'admin'].includes(check[0].role)) {
            return res.status(403).json({ error: 'Admin access required to modify settings' });
        }

        const logoPath = `/uploads/logos/${req.file.filename}`;
        await db.execute('UPDATE companies SET branding_logo = ? WHERE id = ?', [logoPath, companyId]);

        res.json({ message: 'Logo successfully uploaded', logoPath });
    } catch (error) {
        res.status(500).json({ error: 'Logo update failed' });
    }
});

// ============================================
// 4. TEAM MANAGEMENT
// ============================================

// Get team members
router.get('/:id/team', protect, async (req, res) => {
    const companyId = req.params.id;
    const userId = req.user.id;

    try {
        const db = await getPool();
        const [check] = await db.execute('SELECT role FROM company_users WHERE user_id = ? AND company_id = ?', [userId, companyId]);
        if (check.length === 0) return res.status(403).json({ error: 'Access Denied' });

        const [members] = await db.execute(`
            SELECT u.id, u.name, u.email, cu.role, cu.status, cu.created_at
            FROM company_users cu
            JOIN users u ON cu.user_id = u.id
            WHERE cu.company_id = ?
        `, [companyId]);

        res.json({ team: members });
    } catch (error) {
        res.status(500).json({ error: 'Failed to retrieve team members' });
    }
});

// Invite member
router.post('/:id/team/invite', protect, async (req, res) => {
    const companyId = req.params.id;
    const { email, role } = req.body;
    const userId = req.user.id;

    if (!email || !role) return res.status(400).json({ error: 'Email and role required' });

    try {
        const db = await getPool();
        const [check] = await db.execute('SELECT role FROM company_users WHERE user_id = ? AND company_id = ?', [userId, companyId]);
        if (check.length === 0 || !['owner', 'admin'].includes(check[0].role)) {
            return res.status(403).json({ error: 'Admin restriction' });
        }

        // 1. Find user by email (if they don't exist, invite model dictates we create a placeholder or just send an email link and store the invite)
        // For CAE, if user doesn't exist, we create a placeholder user logic:
        let [users] = await db.execute('SELECT id FROM users WHERE email = ?', [email]);
        let targetId = null;

        if (users.length === 0) {
            targetId = uuidv4();
            await db.execute('INSERT INTO users (id, name, email) VALUES (?, ?, ?)', [targetId, email.split('@')[0], email]);
        } else {
            targetId = users[0].id;
        }

        // 2. Check if mapping already exists
        const [mapping] = await db.execute('SELECT id FROM company_users WHERE company_id = ? AND user_id = ?', [companyId, targetId]);
        if (mapping.length > 0) return res.status(400).json({ error: 'User already in team' });

        // 3. Create mapping as 'invited'
        await db.execute(
            'INSERT INTO company_users (id, company_id, user_id, role, status) VALUES (?, ?, ?, ?, ?)',
            [uuidv4(), companyId, targetId, role, 'invited']
        );

        // TODO: Send Nodemailer Email here

        res.json({ message: 'Invitation sent' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to invite user' });
    }
});

// Update member role or remove
router.put('/:id/team/:targetUserId', protect, async (req, res) => {
    const { id: companyId, targetUserId } = req.params;
    const { action, newRole } = req.body; // action = update | remove
    const userId = req.user.id;

    try {
        const db = await getPool();
        const [check] = await db.execute('SELECT role FROM company_users WHERE user_id = ? AND company_id = ?', [userId, companyId]);
        if (check.length === 0 || !['owner', 'admin'].includes(check[0].role)) {
            return res.status(403).json({ error: 'Admin restriction' });
        }

        if (action === 'remove') {
            await db.execute('DELETE FROM company_users WHERE company_id = ? AND user_id = ?', [companyId, targetUserId]);
            return res.json({ message: 'User removed from team' });
        } else if (action === 'update') {
            await db.execute('UPDATE company_users SET role = ? WHERE company_id = ? AND user_id = ?', [newRole, companyId, targetUserId]);
            return res.json({ message: 'User role updated' });
        }

    } catch (error) {
        res.status(500).json({ error: 'Failed to process team modification' });
    }
});

module.exports = router;
