/**
 * Parsea CFDI desde XML (directo) o PDF (delegado al servicio Python de IA).
 */
import { readFileSync } from 'fs';
import { parseStringPromise } from 'xml2js';
import axios from 'axios';
import FormData from 'form-data';
import logger from '../config/logger.js';

const AI_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';

// ── XML directo ───────────────────────────────────────────────────────────────

export async function parseAttachments(attachments) {
  const xmlAtt = attachments.find(a => a.ext === '.xml');
  const pdfAtt = attachments.find(a => a.ext === '.pdf');

  if (xmlAtt) {
    try {
      const result = await parseXml(xmlAtt.path);
      result.fuente_extraccion = 'xml';
      result.archivo_xml = xmlAtt.path;
      result.archivo_pdf = pdfAtt?.path ?? null;
      return result;
    } catch (e) {
      logger.warn(`Error al parsear XML ${xmlAtt.path}: ${e.message}. Intentando PDF.`);
    }
  }

  if (pdfAtt) {
    return parsePdfViaAI(pdfAtt.path, xmlAtt?.path ?? null);
  }

  logger.error('No se encontró XML ni PDF válido.');
  return null;
}

async function parseXml(xmlPath) {
  const content = readFileSync(xmlPath, 'utf-8');
  const parsed = await parseStringPromise(content, { explicitArray: false, tagNameProcessors: [stripNs] });

  const root = parsed['Comprobante'] || parsed['cfdi:Comprobante'];
  if (!root) throw new Error('Estructura XML de CFDI no reconocida');

  const emisor = root['Emisor'] || root['cfdi:Emisor'] || {};
  const receptor = root['Receptor'] || root['cfdi:Receptor'] || {};
  const impuestos = root['Impuestos'] || root['cfdi:Impuestos'] || {};
  const complemento = root['Complemento'] || root['cfdi:Complemento'] || {};
  const tfd = complemento['TimbreFiscalDigital'] || complemento['tfd:TimbreFiscalDigital'] || {};
  const conceptos = toArray(
    (root['Conceptos'] || root['cfdi:Conceptos'])?.['Concepto'] ||
    (root['Conceptos'] || root['cfdi:Conceptos'])?.['cfdi:Concepto'] || []
  );

  const { retIsr, retIva, trasIva } = extractImpuestos(impuestos);

  return {
    uuid: attrs(tfd)?.UUID || null,
    rfc_emisor: attrs(emisor)?.Rfc || null,
    nombre_emisor: attrs(emisor)?.Nombre || null,
    regimen_fiscal_emisor: attrs(emisor)?.RegimenFiscal || null,
    rfc_receptor: attrs(receptor)?.Rfc || null,
    nombre_receptor: attrs(receptor)?.Nombre || null,
    uso_cfdi: attrs(receptor)?.UsoCFDI || null,
    fecha_emision: isoDate(attrs(root)?.Fecha),
    fecha_timbrado: isoDatetime(attrs(tfd)?.FechaTimbrado),
    serie: attrs(root)?.Serie || null,
    folio: attrs(root)?.Folio || null,
    subtotal: parseFloat(attrs(root)?.SubTotal || 0),
    descuento: parseFloat(attrs(root)?.Descuento || 0),
    iva_trasladado: trasIva,
    retencion_isr: retIsr,
    retencion_iva: retIva,
    total: parseFloat(attrs(root)?.Total || 0),
    moneda: attrs(root)?.Moneda || 'MXN',
    tipo_cambio: parseFloat(attrs(root)?.TipoCambio || 1),
    metodo_pago: attrs(root)?.MetodoPago || null,
    forma_pago: attrs(root)?.FormaPago || null,
    tipo_comprobante: attrs(root)?.TipoDeComprobante || 'I',
    descripcion_conceptos: conceptos
      .map(c => attrs(c)?.Descripcion || '')
      .filter(Boolean)
      .join(' | '),
  };
}

// ── PDF → Python AI Service ───────────────────────────────────────────────────

async function parsePdfViaAI(pdfPath, xmlPath = null) {
  try {
    const form = new FormData();
    form.append('pdf', readFileSync(pdfPath), { filename: 'factura.pdf' });
    if (xmlPath) form.append('xml', readFileSync(xmlPath), { filename: 'factura.xml' });

    const { data } = await axios.post(`${AI_URL}/extract`, form, {
      headers: form.getHeaders(),
      timeout: 60_000,
    });

    return {
      ...data,
      fuente_extraccion: 'pdf_ia',
      archivo_pdf: pdfPath,
      archivo_xml: xmlPath,
    };
  } catch (e) {
    logger.error(`Error llamando AI service: ${e.message}`);
    return null;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function attrs(node) {
  return node?.['$'] || node || {};
}

function stripNs(name) {
  return name.includes(':') ? name.split(':')[1] : name;
}

function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function extractImpuestos(imp) {
  let retIsr = 0, retIva = 0, trasIva = 0;
  const retenciones = toArray(
    imp?.['Retenciones']?.['Retencion'] || imp?.['cfdi:Retenciones']?.['cfdi:Retencion']
  );
  const traslados = toArray(
    imp?.['Traslados']?.['Traslado'] || imp?.['cfdi:Traslados']?.['cfdi:Traslado']
  );
  for (const r of retenciones) {
    const a = attrs(r);
    if (a.Impuesto === '001') retIsr += parseFloat(a.Importe || 0);
    if (a.Impuesto === '002') retIva += parseFloat(a.Importe || 0);
  }
  for (const t of traslados) {
    const a = attrs(t);
    if (a.Impuesto === '002') trasIva += parseFloat(a.Importe || 0);
  }
  return { retIsr, retIva, trasIva };
}

function isoDate(val) {
  if (!val) return null;
  return val.slice(0, 10);
}

function isoDatetime(val) {
  if (!val) return null;
  return val.slice(0, 19).replace('T', ' ');
}
