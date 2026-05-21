import 'dotenv/config';
import { mkdirSync } from 'fs';
import express from 'express';
import cors from 'cors';
import cron from 'node-cron';
import { testConnection } from './config/db.js';
import logger from './config/logger.js';
import { runPipeline } from './services/orchestrator.js';

import facturasRouter from './routes/facturas.js';
import proveedoresRouter from './routes/proveedores.js';
import voboRouter from './routes/vobo.js';
import reconciliacionRouter from './routes/reconciliacion.js';

const app = express();
const PORT = process.env.PORT || 3001;
const INTERVAL_MIN = Number(process.env.CRON_INTERVAL_MIN) || 15;

app.use(cors({ origin: process.env.FRONTEND_URL || '*' }));
app.use(express.json());

// Rutas
app.use('/api/facturas', facturasRouter);
app.use('/api/proveedores', proveedoresRouter);
app.use('/api/vobo', voboRouter);
app.use('/api/reconciliacion', reconciliacionRouter);

// Trigger manual del pipeline
app.post('/api/pipeline/run', async (req, res) => {
  res.json({ ok: true, msg: 'Pipeline iniciado' });
  runPipeline().catch(e => logger.error(`Pipeline error: ${e.message}`));
});

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

// Error handler
app.use((err, req, res, next) => {
  logger.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

async function start() {
  const attachmentsDir = process.env.ATTACHMENTS_PATH || './facturas';
  mkdirSync(attachmentsDir, { recursive: true });

  const dbOk = await testConnection();
  if (!dbOk) {
    logger.error('No se pudo conectar a MySQL. Abortando.');
    process.exit(1);
  }

  app.listen(PORT, () => logger.info(`Backend en http://0.0.0.0:${PORT}`));

  // Scheduler de correos
  const cronExpr = `*/${INTERVAL_MIN} * * * *`;
  cron.schedule(cronExpr, () => {
    logger.info('Cron: ejecutando pipeline...');
    runPipeline().catch(e => logger.error(`Cron error: ${e.message}`));
  }, { timezone: 'America/Mexico_City' });

  logger.info(`Scheduler activo: cada ${INTERVAL_MIN} minutos`);
}

start();
