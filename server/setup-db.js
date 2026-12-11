const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

async function setupDatabase() {
    console.log('🚀 Starting database setup...');

    // Connect without database selected
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        multipleStatements: true
    });

    try {
        // Create database if not exists
        console.log(`📁 Creating database ${process.env.DB_NAME || 'growth99_hub'} if not exists...`);
        await connection.execute(
            `CREATE DATABASE IF NOT EXISTS ${process.env.DB_NAME || 'growth99_hub'} 
             CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
        );

        console.log(`✅ Database ${process.env.DB_NAME || 'growth99_hub'} ready`);

        // Use the database
        await connection.execute(`USE ${process.env.DB_NAME || 'growth99_hub'}`);

        // Read schema file
        console.log('📄 Reading schema.sql...');
        const schemaPath = path.join(__dirname, 'schema.sql');
        const schema = fs.readFileSync(schemaPath, 'utf8');

        // Execute schema
        console.log('🛠️  Creating tables...');
        await connection.query(schema);

        console.log('✅ Tables created successfully');

        // Verify tables
        const [tables] = await connection.execute('SHOW TABLES');
        console.log('\n📊 Created tables:');
        tables.forEach(table => {
            console.log(`   - ${Object.values(table)[0]}`);
        });

        console.log('\n🎉 Database setup complete!');

    } catch (error) {
        console.error('❌ Setup failed:', error);
        process.exit(1);
    } finally {
        await connection.end();
    }
}

setupDatabase();
