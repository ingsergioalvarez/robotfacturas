/**
 * Pipeline principal: email → parse → validar → detectar → VoBo
 */
import { fetchNewEmails } from './emailReader.js';
import { parseAttachments } from './cfdiParser.js';
import { validateCfdi } from './satValidator.js';
import { detect } from './anomalyDetector.js';
import { upsertFactura, updateValidacion, updateStatus } from './dbWriter.js';
import { sendVobo, sendAnomaliaAlert } from './notifier.js';
import { query, queryOne } from '../config/db.js';
import { v4 as uuidv4 } from 'uuid';
import logger from '../config/logger.js';

const VOBO_UMBRAL = Number(process.env.VOBO_MONTO_AUTOMATICO) || 5000;

export async function runPipeline() {
  logger.info('=== Ciclo de procesamiento iniciado ===');
  const emails = await fetchNewEmails();
  if (!emails.length) { logger.info('Sin correos nuevos.'); return; }

  for (const email of emails) {
    try {
      await processEmail(email);
    } catch (e) {
      logger.error(`Error procesando correo de ${email.emailFrom}: ${e.message}`, e);
    }
  }
  logger.info('=== Ciclo completado ===');
}

async function processEmail(email) {
  const cfdi = await parseAttachments(email.attachments);
  if (!cfdi) return;

  // 1. Persistir
  const facturaId = await upsertFactura(cfdi, email.emailFrom);
  if (!facturaId) return;

  // 2. Validar SAT + retenciones
  const satResult = await validateCfdi(cfdi);
  await updateValidacion(facturaId, satResult);

  if (satResult.sat_status === 'cancelado') {
    logger.warn(`CFDI cancelado en SAT: ${cfdi.uuid}`);
    await updateStatus(facturaId, 'cancelada');
    return;
  }

  // 3. Anomalías
  const anomalias = await detect(facturaId, cfdi);
  const criticas = anomalias.filter(a => a.severidad === 'critica');
  const alertas = anomalias.filter(a => ['alerta', 'critica'].includes(a.severidad));

  if (alertas.length) {
    const responsable = await getResponsable(cfdi.rfc_emisor);
    if (responsable) await sendAnomaliaAlert(responsable, cfdi, alertas);
  }

  // 4. VoBo
  if (criticas.length) {
    await updateStatus(facturaId, 'con_alerta');
    return;
  }

  const total = Number(cfdi.total || 0);
  if (total <= VOBO_UMBRAL && !alertas.length) {
    await updateStatus(facturaId, 'vobo_aprobada');
    logger.info(`Aprobación automática: $${total.toFixed(2)}`);
  } else {
    await requestVobo(facturaId, cfdi, alertas);
  }

  logger.info(`OK | UUID=${cfdi.uuid} | RFC=${cfdi.rfc_emisor} | Total=${cfdi.moneda} ${total.toFixed(2)} | SAT=${satResult.sat_status} | Anomalías=${anomalias.length}`);
}

async function requestVobo(facturaId, cfdi, anomalias) {
  const proveedor = await queryOne(
    'SELECT email_aprobador, area FROM proveedores WHERE rfc = ? AND activo = 1',
    [cfdi.rfc_emisor]
  );

  if (!proveedor?.email_aprobador) {
    logger.warn(`Sin aprobador para ${cfdi.rfc_emisor}`);
    await updateStatus(facturaId, 'con_alerta');
    return;
  }

  const token = uuidv4().replace(/-/g, '');
  await query(
    `INSERT INTO vobo_solicitudes (factura_id, email_aprobador, nombre_aprobador, token, status)
     VALUES (?,?,?,?,'enviada')`,
    [facturaId, proveedor.email_aprobador, proveedor.area, token]
  );

  const alertasTexto = anomalias.map(a => a.descripcion);
  const ok = await sendVobo(proveedor.email_aprobador, proveedor.area, cfdi, token, alertasTexto);
  if (ok) await updateStatus(facturaId, 'vobo_pendiente');
}

async function getResponsable(rfc) {
  const p = await queryOne('SELECT email_aprobador FROM proveedores WHERE rfc = ?', [rfc]);
  return p?.email_aprobador ?? null;
}
