-- Database: growth99_hub
CREATE DATABASE IF NOT EXISTS growth99_hub;
USE growth99_hub;

-- 1. Teams Table
CREATE TABLE IF NOT EXISTS teams (
    id INT AUTO_INCREMENT PRIMARY KEY,
    team_name VARCHAR(100) NOT NULL,
    wp_account_email VARCHAR(255) NOT NULL,
    wp_account_username VARCHAR(100) NOT NULL,
    color_code VARCHAR(50) DEFAULT '#6366f1',
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Users Table
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    team_id INT,
    role ENUM('admin', 'user') DEFAULT 'user',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL
);

-- 3. OTP Sessions Table
CREATE TABLE IF NOT EXISTS otp_sessions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    otp_code VARCHAR(10) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. Sites Table
CREATE TABLE IF NOT EXISTS sites (
    id INT AUTO_INCREMENT PRIMARY KEY,
    site_name VARCHAR(255) NOT NULL,
    site_url VARCHAR(255) NOT NULL,
    server_name VARCHAR(100) DEFAULT 'Production',
    status ENUM('active', 'inactive', 'maintenance') DEFAULT 'active',
    client_name VARCHAR(255),
    wp_admin_url VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Site Access (Granular Team-to-Site permissions)
CREATE TABLE IF NOT EXISTS site_access (
    id INT AUTO_INCREMENT PRIMARY KEY,
    site_id INT NOT NULL,
    team_id INT NOT NULL,
    permission ENUM('full', 'readonly', 'none') DEFAULT 'full',
    created_by INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    UNIQUE KEY unique_site_team (site_id, team_id)
);

-- 6. Login Logs Table
CREATE TABLE IF NOT EXISTS login_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT,
    user_email VARCHAR(255) NOT NULL,
    team_id INT,
    team_name VARCHAR(100),
    site_id INT,
    ip_address VARCHAR(45),
    country VARCHAR(100),
    city VARCHAR(100),
    device VARCHAR(255),
    login_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status ENUM('success', 'failed', 'suspicious') DEFAULT 'success',
    risk_score INT DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (team_id) REFERENCES teams(id),
    FOREIGN KEY (site_id) REFERENCES sites(id)
);

-- 7. Audit Logs Table
CREATE TABLE IF NOT EXISTS audit_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT,
    action_type VARCHAR(100) NOT NULL,
    target_type VARCHAR(50),
    target_id INT,
    old_value JSON,
    new_value JSON,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

-- 8. Security Alerts Table
CREATE TABLE IF NOT EXISTS security_alerts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_email VARCHAR(255) NOT NULL,
    risk_score INT NOT NULL,
    severity ENUM('low', 'medium', 'high', 'critical') NOT NULL,
    details TEXT,
    location VARCHAR(100),
    device VARCHAR(255),
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 9. System Config Table
CREATE TABLE IF NOT EXISTS system_config (
    id INT AUTO_INCREMENT PRIMARY KEY,
    config_key VARCHAR(100) NOT NULL UNIQUE,
    config_value TEXT,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 10. Initial Data Injection
INSERT IGNORE INTO teams (id, team_name, wp_account_email, wp_account_username, color_code) VALUES
(1, 'Infra', 'growth99infra@growth99.com', 'admin_infra', 'hsl(174 85% 44%)'),
(2, 'SEO', 'seo.loginuser@growth99.com', 'admin_seo', 'hsl(210 80% 55%)'),
(3, 'Support', 'support.loginuser@growth99.net', 'admin_support', 'hsl(38 92% 50%)'),
(4, 'Onboarding', 'onboarding.india@growth99.com', 'admin_onboarding', 'hsl(280 65% 55%)');

INSERT IGNORE INTO users (full_name, email, team_id, role) VALUES
('Sreenivasulu G', 'sreenivasulu.gangarapu@growth99.com', 1, 'admin'),
('Growth99 Infra', 'growth99infra@growth99.com', 1, 'admin'),
('Saidinesh', 'saidinesh@growth99.com', 4, 'user'),
('Chanakya', 'chanakya@growth99.com', 2, 'user'),
('Reshmi', 'reshmi.sukumar@growth99.com', 3, 'user');

INSERT IGNORE INTO sites (site_name, site_url, server_name, status, client_name, wp_admin_url) VALUES
('Plugin Test', 'plugin-test.gogroth.com', 'Server 1', 'active', 'Growth99', 'plugin-test.gogroth.com/wp-admin'),
('Growth99 Main', 'growth99.com', 'Server 1', 'active', 'Growth99', 'growth99.com/wp-admin');

INSERT IGNORE INTO site_access (site_id, team_id, permission) VALUES
(1, 1, 'full'),
(2, 2, 'full');
