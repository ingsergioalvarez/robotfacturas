/**
 * Validación SAT: UUID vigente y retenciones por régimen fiscal.
 * Usa el web service SOAP de SAT para verificar el estado del CFDI.
 */
import axios from 'axios';
import logger from '../config/logger.js';

const SAT_SOAP_URL =
  'https://consultaqr.facturaelectronica.sat.gob.mx/ConsultaCFDIService.svc';

// Retención ISR esperada por régimen (porcentaje sobre subtotal)
const REGLAS_RETENCION = {
  '606': { desc: 'Arrendamiento', isr_pct: 10, iva_ret_pct: 0 },
  '612': { desc: 'Personas Físicas con Act. Empresariales y Profesionales', isr_pct: 10, iva_ret_pct: 0 },
  '614': { desc: 'Ingresos por intereses', isr_pct: 0, iva_ret_pct: 0 },
  '616': { desc: 'Sin obligaciones fiscales', isr_pct: 0, iva_ret_pct: 0 },
  '621': { desc: 'Incorporación Fiscal', isr_pct: 0, iva_ret_pct: 0 },
  '625': { desc: 'Plataformas Tecnológicas', isr_pct: 0, iva_ret_pct: 0 },
  '626': { desc: 'Régimen Simplificado de Confianza', isr_pct: 0, iva_ret_pct: 0 },
  '601': { desc: 'General de Ley Personas Morales', isr_pct: 0, iva_ret_pct: 0 },
};

const TOLERANCIA = 1.0; // 1 peso de tolerancia por redondeos

export async function validateCfdi(cfdi) {
  const result = {
    sat_status: 'sin_validar',
    sat_notas: null,
    retencion_valida: null,
    retencion_alerta: null,
  };

  // 1. RFC receptor correcto
  if (process.env.RFC_RECEPTOR && cfdi.rfc_receptor !== process.env.RFC_RECEPTOR) {
    result.retencion_valida = false;
    result.retencion_alerta = `RFC receptor incorrecto: CFDI dice '${cfdi.rfc_receptor}', empresa es '${process.env.RFC_RECEPTOR}'`;
  }

  // 2. UUID en SAT
  const [satStatus, satNotas] = await consultarSAT(cfdi);
  result.sat_status = satStatus;
  result.sat_notas = satNotas;

  // 3. Retenciones por régimen
  const [retValida, retAlerta] = validarRetenciones(cfdi);
  if (result.retencion_valida === null) result.retencion_valida = retValida;
  result.retencion_alerta = retAlerta || result.retencion_alerta;

  return result;
}

async function consultarSAT(cfdi) {
  if (!cfdi.uuid) return ['sin_validar', 'UUID vacío'];

  const expresion =
    `?re=${cfdi.rfc_emisor || ''}` +
    `&rr=${cfdi.rfc_receptor || ''}` +
    `&tt=${Number(cfdi.total || 0).toFixed(6)}` +
    `&id=${cfdi.uuid}`;

  const body = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"
               xmlns:tem="http://tempuri.org/">
  <soap:Header/>
  <soap:Body>
    <tem:Consulta>
      <tem:expresionImpresa>${expresion}</tem:expresionImpresa>
    </tem:Consulta>
  </soap:Body>
</soap:Envelope>`;

  try {
    const { data } = await axios.post(SAT_SOAP_URL, body, {
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: 'http://tempuri.org/IConsultaCFDIService/Consulta',
      },
      timeout: 15_000,
    });

    const match = data.match(/<a:Estado>([^<]+)<\/a:Estado>/);
    const estado = match?.[1] || '';
    const map = { Vigente: 'vigente', Cancelado: 'cancelado', 'No Encontrado': 'no_encontrado' };
    return [map[estado] || 'sin_validar', `SAT: ${estado}`];
  } catch (e) {
    logger.warn(`SAT no disponible para ${cfdi.uuid}: ${e.message}`);
    return ['sin_validar', `Error SAT: ${e.message.slice(0, 100)}`];
  }
}

function validarRetenciones(cfdi) {
  const regimen = String(cfdi.regimen_fiscal_emisor || '').trim();
  if (!regimen || !REGLAS_RETENCION[regimen]) return [null, null];

  const regla = REGLAS_RETENCION[regimen];
  const subtotal = Number(cfdi.subtotal || 0);
  const retIsrReal = Number(cfdi.retencion_isr || 0);
  const retIvaReal = Number(cfdi.retencion_iva || 0);
  const alertas = [];

  const isrEsperado = Math.round((subtotal * regla.isr_pct) / 100 * 100) / 100;
  if (regla.isr_pct > 0 && Math.abs(retIsrReal - isrEsperado) > TOLERANCIA) {
    alertas.push(
      `ISR esperado $${isrEsperado.toFixed(2)} (${regla.isr_pct}% de $${subtotal.toFixed(2)}), factura tiene $${retIsrReal.toFixed(2)}`
    );
  } else if (regla.isr_pct === 0 && retIsrReal > TOLERANCIA) {
    alertas.push(`Régimen ${regimen} no requiere ISR pero la factura tiene $${retIsrReal.toFixed(2)}`);
  }

  return alertas.length ? [false, alertas.join(' | ')] : [true, null];
}
