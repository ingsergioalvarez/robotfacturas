import { query, queryOne } from '../config/db.js';
import logger from '../config/logger.js';

export async function upsertFactura(cfdi, emailOrigen = null) {
  if (!cfdi.uuid) { logger.error('CFDI sin UUID'); return null; }

  const existing = await queryOne('SELECT id FROM facturas WHERE uuid = ?', [cfdi.uuid]);
  if (existing) {
    logger.info(`UUID ${cfdi.uuid} ya existe (id=${existing.id}), omitiendo.`);
    return existing.id;
  }

  const proveedorId = await getOrCreateProveedor(cfdi);

  const [result] = await query(
    `INSERT INTO facturas (
      uuid, rfc_emisor, nombre_emisor, regimen_fiscal_emisor,
      rfc_receptor, nombre_receptor, uso_cfdi,
      fecha_emision, fecha_timbrado, serie, folio,
      subtotal, descuento, iva_trasladado,
      retencion_isr, retencion_iva, total,
      moneda, tipo_cambio, metodo_pago, forma_pago,
      tipo_comprobante, descripcion_conceptos,
      archivo_xml, archivo_pdf, fuente_extraccion,
      email_origen, proveedor_id, status
    ) VALUES (?,?,?,?, ?,?,?, ?,?,?,?, ?,?,?, ?,?,?, ?,?,?,?, ?,?, ?,?,?, ?,?,'recibida')`,
    [
      cfdi.uuid,
      cfdi.rfc_emisor, cfdi.nombre_emisor, cfdi.regimen_fiscal_emisor,
      cfdi.rfc_receptor, cfdi.nombre_receptor, cfdi.uso_cfdi,
      cfdi.fecha_emision, cfdi.fecha_timbrado, cfdi.serie, cfdi.folio,
      cfdi.subtotal ?? 0, cfdi.descuento ?? 0, cfdi.iva_trasladado ?? 0,
      cfdi.retencion_isr ?? 0, cfdi.retencion_iva ?? 0, cfdi.total ?? 0,
      cfdi.moneda ?? 'MXN', cfdi.tipo_cambio ?? 1,
      cfdi.metodo_pago, cfdi.forma_pago,
      cfdi.tipo_comprobante ?? 'I',
      cfdi.descripcion_conceptos,
      cfdi.archivo_xml, cfdi.archivo_pdf, cfdi.fuente_extraccion,
      emailOrigen, proveedorId,
    ]
  );

  logger.info(`Factura guardada: id=${result.insertId}, UUID=${cfdi.uuid}`);
  return result.insertId;
}

export async function updateValidacion(facturaId, satResult) {
  await query(
    `UPDATE facturas SET
      sat_status = ?, sat_notas = ?, sat_validado_at = NOW(),
      retencion_valida = ?, retencion_alerta = ?
     WHERE id = ?`,
    [
      satResult.sat_status, satResult.sat_notas,
      satResult.retencion_valida, satResult.retencion_alerta,
      facturaId,
    ]
  );
}

export async function updateStatus(facturaId, status) {
  await query('UPDATE facturas SET status = ? WHERE id = ?', [status, facturaId]);
}

async function getOrCreateProveedor(cfdi) {
  if (!cfdi.rfc_emisor) return null;
  const existing = await queryOne('SELECT id FROM proveedores WHERE rfc = ?', [cfdi.rfc_emisor]);
  if (existing) return existing.id;

  const [result] = await query(
    'INSERT INTO proveedores (rfc, nombre, regimen_fiscal) VALUES (?,?,?)',
    [cfdi.rfc_emisor, cfdi.nombre_emisor, cfdi.regimen_fiscal_emisor]
  );
  logger.info(`Proveedor nuevo: RFC=${cfdi.rfc_emisor}`);
  return result.insertId;
}
