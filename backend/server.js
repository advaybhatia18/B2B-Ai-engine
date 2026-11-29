import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import { isLlmConfigured } from './lib/llm.js';
import { initWebPush, isPushConfigured } from './lib/push.js';
import { isSupabaseConfigured } from './lib/supabase.js';
import followupsRouter from './routes/followups.js';
import personalizeRouter from './routes/personalize.js';
import repliesRouter from './routes/replies.js';
import subscribeRouter from './routes/subscribe.js';

const app = express();
const PORT = process.env.PORT || 5000;

initWebPush();

const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'https://advaybhatia18.github.io',
];

const envOrigins = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = Array.from(new Set([...DEFAULT_ORIGINS, ...envOrigins]));

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser requests (curl, health checks) and whitelisted browser origins
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '1mb' }));

// Health check endpoint for Render
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'b2b-ai-engine-backend',
    timestamp: new Date().toISOString(),
    config: {
      supabase: isSupabaseConfigured(),
      llm: isLlmConfigured(),
      webPush: isPushConfigured(),
    },
  });
});

// Core API routes
app.use('/api', personalizeRouter);
app.use('/api', repliesRouter);
app.use('/api', subscribeRouter);
app.use('/api', followupsRouter);

// Centralized error handler
app.use((err, _req, res, _next) => {
  const status = err.statusCode || 500;
  console.error('[backend error]', err);
  res.status(status).json({
    error: err.message || 'Internal server error',
  });
});

app.listen(PORT, () => {
  console.log(`B2B AI Engine backend listening on port ${PORT}`);
});
