import 'dotenv/config';

import express from 'express';
import cors from 'cors';
import connectDB from './config/db';
import errorHandler from './middleware/errorHandler';

import authRoutes from './routes/auth';
import uploadRoutes from './routes/upload';
import analysisRoutes from './routes/analysis';
import razorpayRoutes from './routes/razorpay';
import googleRoutes from './routes/google';

import fs from 'fs';
import path from 'path';

const app = express();
const PORT = process.env.PORT || 5002;

app.set('trust proxy', 1);

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Connect to MongoDB

// Middleware
const allowedOrigins = process.env.FRONTEND_URL 
  ? process.env.FRONTEND_URL.split(',').map(url => url.trim())
  : ['http://localhost:3000', 'http://127.0.0.1:3000'];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);
      
      const isAllowed = allowedOrigins.includes(origin) || 
                        allowedOrigins.includes('*') || 
                        origin.startsWith('http://localhost:') || 
                        origin.startsWith('http://127.0.0.1:');
      
      if (isAllowed) {
        callback(null, true);
      } else {
        console.log(`CORS blocked for origin: ${origin}`);
        console.log(`Allowed origins: ${allowedOrigins.join(', ')}`);
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: [
      'Content-Type', 
      'Authorization', 
      'ngrok-skip-browser-warning',
      'Origin',
      'Accept',
      'X-Requested-With'
    ],
    exposedHeaders: ['Content-Disposition'],
    optionsSuccessStatus: 200,
  })
);

// Razorpay webhook route
app.use('/api/razorpay', razorpayRoutes);

// JSON parser for all other routes
app.use(express.json({ limit: '10mb' }));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/analysis', analysisRoutes);
app.use('/api/google', googleRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handler
app.use(errorHandler);

app.listen(PORT, async() => {
  await connectDB();
  console.log(`Server running on port ${PORT}`);
});

export default app;
