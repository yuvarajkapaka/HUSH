import { Router } from 'express';
import { getHealth } from '../lib/health.ts';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  const health = await getHealth();
  res.set('Cache-Control', 'no-store').json(health);
});
