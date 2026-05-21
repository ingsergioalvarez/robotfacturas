import { query, queryOne } from '../config/db.js';
import logger from '../config/logger.js';

const UMBRAL = Number(process.env.ANOMALIA_UMBRAL_PCT) || 20;

export async function detect(facturaId, cfdi) {
  const anomalias = [];
  const rfc = cfdi.rfc_emisor;
  if (!rfc) return anomalias;

  const historico = await query(
    `SELECT total, retencion_isr, retencion_iva, descripcion_conceptos
     FROM facturas
     WHERE rfc_emisor = ? AND status NOT IN ('cancelada','rechazada') AND id != ?
     ORDER BY fecha_emision DESC LIMIT 6`,
    [rfc, facturaId]
  );

  if (!historico.length) {
    anomalias.push(build(facturaId, 'nuevo_proveedor',
      `Primera factura del RFC ${rfc}.`, 'info'));
    await saveAnomalias(anomalias);
    return anomalias;
  }

  // Variación de total
  const totales = historico.map(h => Number(h.total)).filter(Boolean);
  if (totales.length) {
    const promedio = totales.reduce((a, b) => a + b, 0) / totales.length;
    const total = Number(cfdi.total || 0);
    const pct = pctVariacion(promedio, total);
    if (Math.abs(pct) >= UMBRAL) {
      anomalias.push(build(facturaId, 'variacion_monto',
        `Total $${total.toFixed(2)} varía ${pct > 0 ? '+' : ''}${pct.toFixed(1)}% vs promedio $${promedio.toFixed(2)}`,
        Math.abs(pct) >= 50 ? 'critica' : 'alerta',
        pct, promedio, total));
    }
  }

  // Variación ISR
  const isrHist = historico.map(h => Number(h.retencion_isr)).filter(v => v > 0);
  const isrActual = Number(cfdi.retencion_isr || 0);
  if (isrHist.length) {
    const isrProm = isrHist.reduce((a, b) => a + b, 0) / isrHist.length;
    if (Math.abs(pctVariacion(isrProm, isrActual)) >= UMBRAL) {
      anomalias.push(build(facturaId, 'variacion_concepto',
        `Retención ISR $${isrActual.toFixed(2)} vs histórico $${isrProm.toFixed(2)}`, 'alerta'));
    }
  } else if (isrActual > 1) {
    anomalias.push(build(facturaId, 'variacion_concepto',
      `Nueva retención ISR $${isrActual.toFixed(2)} en proveedor sin historial de retención`, 'alerta'));
  }

  if (anomalias.length) await saveAnomalias(anomalias);
  return anomalias;
}

function pctVariacion(base, actual) {
  if (base === 0) return actual > 0 ? 100 : 0;
  return ((actual - base) / base) * 100;
}

function build(facturaId, tipo, descripcion, severidad = 'alerta', variacionPct = null, valorAnterior = null, valorActual = null) {
  return { facturaId, tipo, descripcion, severidad, variacion_pct: variacionPct, valor_anterior: valorAnterior, valor_actual: valorActual };
}

async function saveAnomalias(items) {
  for (const a of items) {
    await query(
      `INSERT INTO anomalias (factura_id, tipo, descripcion, variacion_pct, valor_anterior, valor_actual, severidad)
       VALUES (?,?,?,?,?,?,?)`,
      [a.facturaId, a.tipo, a.descripcion, a.variacion_pct, a.valor_anterior, a.valor_actual, a.severidad]
    );
  }
}
