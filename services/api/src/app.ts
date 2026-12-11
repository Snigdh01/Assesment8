import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { attachCorrelationId } from './middleware/auth';
import { router as erpRoutes } from './routes/erpRoutes';
import { config } from './config';

export const app = express();

let requestCount = 0;

app.use(helmet());
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(attachCorrelationId);

app.use((req: Request, _res: Response, next: NextFunction) => {
  requestCount += 1;
  if (config.nodeEnv !== 'test') {
    console.log(JSON.stringify({ level: 'info', method: req.method, path: req.path, correlationId: req.correlationId }));
  }
  next();
});

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'enterprisex-api', timestamp: new Date().toISOString() });
});

app.get('/ready', (_req: Request, res: Response) => {
  res.json({ status: 'ready', aiEnabled: config.aiEnabled });
});

app.get('/metrics', (_req: Request, res: Response) => {
  res.json({ requestsTotal: requestCount, uptimeSeconds: Math.floor(process.uptime()) });
});

app.use('/api/v1', erpRoutes);

// Safe global error handler — never exposes stack traces
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  console.error(JSON.stringify({ level: 'error', message: err.message, correlationId: req.correlationId }));
  res.status(500).json({ error: 'INTERNAL_ERROR', message: 'An unexpected error occurred', correlationId: req.correlationId });
});
