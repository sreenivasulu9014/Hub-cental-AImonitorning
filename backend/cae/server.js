const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
require('dotenv').config();
if (!process.env.JWT_SECRET) throw new Error('Set JWT_SECRET to start the CAE API.');

const app = express();

// Security & CORS Configuration
app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:8080',
    credentials: true,
}));

app.use(express.json());

// API Rate Limiting Setup
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per `window`
    message: 'Too many requests from this IP, please try again after 15 minutes',
    standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
    legacyHeaders: false, // Disable the `X-RateLimit-*` headers
});
app.use('/api', apiLimiter);

// Import Routes
const authRoutes = require('./routes/auth');
const companyRoutes = require('./routes/companies');
const userRoutes = require('./routes/users');

// API Documentation/Health Endpoint
app.get('/api/health', (req, res) => {
    res.json({
        service: 'Central Auth Environment (CAE)',
        status: 'Operational',
        timestamp: new Date().toISOString()
    });
});

// Register Routes
app.use('/api/auth', authRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/users', userRoutes);

const PORT = process.env.CAE_PORT || 4000;

app.listen(PORT, () => {
    console.log(`🚀 Central Auth Environment running on http://localhost:${PORT}`);
    console.log(`📚 API Documentation (Health): http://localhost:${PORT}/api/health`);
});
