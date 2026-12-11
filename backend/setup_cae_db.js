require('dotenv').config();
const mysql = require('mysql2/promise');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');

async function setupCAEDatabase() {
    let connection;
    try {
        connection = await mysql.createConnection({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            port: process.env.DB_PORT || 3306
        });

        console.log('🔄 Initializing Central Auth Environment (CAE) Database...');
        
        await connection.query('CREATE DATABASE IF NOT EXISTS central_auth_env');
        await connection.query('USE central_auth_env');

        // 1. Companies Model (Multi-tenant)
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS companies (
                id VARCHAR(36) PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                domain VARCHAR(255) UNIQUE,
                branding_logo VARCHAR(500),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
        `);
        console.log('✅ Created companies table');

        // 2. Users Model (Universal Identity)
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id VARCHAR(36) PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                email VARCHAR(255) UNIQUE NOT NULL,
                password_hash VARCHAR(255),
                google_id VARCHAR(255) UNIQUE,
                github_id VARCHAR(255) UNIQUE,
                microsoft_id VARCHAR(255) UNIQUE,
                two_factor_secret VARCHAR(255),
                two_factor_enabled BOOLEAN DEFAULT FALSE,
                is_active BOOLEAN DEFAULT TRUE,
                last_login TIMESTAMP NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
        `);
        console.log('✅ Created users table');

        // 3. Company-Users Relationship (Many-to-Many Pivot)
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS company_users (
                id VARCHAR(36) PRIMARY KEY,
                company_id VARCHAR(36) NOT NULL,
                user_id VARCHAR(36) NOT NULL,
                role ENUM('owner', 'admin', 'editor', 'viewer', 'user') DEFAULT 'user',
                status ENUM('active', 'invited', 'suspended') DEFAULT 'active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                UNIQUE KEY unique_user_company (company_id, user_id)
            )
        `);
        console.log('✅ Created company_users table');

        // 4. Sites Model
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS sites (
                id VARCHAR(36) PRIMARY KEY,
                company_id VARCHAR(36) NOT NULL,
                site_name VARCHAR(200) NOT NULL,
                site_url VARCHAR(255) NOT NULL UNIQUE,
                wp_admin_url VARCHAR(255),
                status ENUM('active', 'inactive', 'maintenance') DEFAULT 'active',
                team_access VARCHAR(100) DEFAULT 'all',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
            )
        `);
        console.log('✅ Created sites table');

        // 5. Auth Sessions (Revocation)
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS user_sessions (
                id VARCHAR(36) PRIMARY KEY,
                user_id VARCHAR(36) NOT NULL,
                token_jti VARCHAR(255) NOT NULL UNIQUE,
                expires_at TIMESTAMP NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        `);
        console.log('✅ Created user_sessions table');

        // Seed Initial Admin and Company
        const [existingUsers] = await connection.execute('SELECT id FROM users LIMIT 1');
        if (existingUsers.length === 0) {
            const companyId = uuidv4();
            const userId = uuidv4();
            const cuId = uuidv4();
            
            await connection.execute(
                'INSERT INTO companies (id, name, domain) VALUES (?, ?, ?)',
                [companyId, 'Growth99', 'growth99.com']
            );
            
            const salt = await bcrypt.genSalt(10);
            const hash = await bcrypt.hash('admin123', salt);
            
            await connection.execute(
                'INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)',
                [userId, 'Sreenivasulu G', 'sreenivasulu.gangarapu@growth99.com', hash]
            );

            await connection.execute(
                'INSERT INTO company_users (id, company_id, user_id, role) VALUES (?, ?, ?, ?)',
                [cuId, companyId, userId, 'owner']
            );
            
            const siteId = uuidv4();
            await connection.execute(
                'INSERT INTO sites (id, company_id, site_name, site_url, wp_admin_url) VALUES (?, ?, ?, ?, ?)',
                [siteId, companyId, 'Growth99 Main', 'growth99.com', 'growth99.com/wp-admin']
            );

            console.log('🌱 Seeded initial Admin User and Growth99 Company');
        }

        console.log('🎉 Phase 1: Database Setup Complete!');
        process.exit(0);
    } catch (error) {
        console.error('❌ Database Initialization Error:', error);
        process.exit(1);
    } finally {
        if (connection) await connection.end();
    }
}

setupCAEDatabase();
