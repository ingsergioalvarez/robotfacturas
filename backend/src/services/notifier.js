import nodemailer from 'nodemailer';
import logger from '../config/logger.js';

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
});

const FROM = `"${process.env.EMAIL_FROM_NAME || 'Robot Pago'}" <${process.env.SMTP_USER}>`;

async function send(to, subject, html) {
  try {
    await transporter.sendMail({ from: FROM, to, subject, html });
    logger.info(`Correo enviado a ${to}: ${subject}`);
    return true;
  } catch (e) {
    logger.error(`Error enviando correo a ${to}: ${e.message}`);
    return false;
  }
}

function formatMXN(n) {
  return Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2 });
}

export async function sendVobo(aprobadorEmail, aprobadorNombre, cfdi, token, alertas = []) {
  const alertasHtml = alertas.length
    ? `<div style="background:#fff3cd;border:1px solid #ffc107;padding:12px;border-radius:4px;margin:16px 0">
         <strong>Alertas detectadas:</strong><ul>${alertas.map(a => `<li>${a}</li>`).join('')}</ul>
       </div>`
    : '';

  const html = `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#333;max-width:640px;margin:auto">
<div style="background:#1a3c5e;color:#fff;padding:20px;border-radius:8px 8px 0 0">
  <h2 style="margin:0">Solicitud de VoBo — Factura de Proveedor</h2>
</div>
<div style="padding:24px;border:1px solid #ddd;border-top:none;border-radius:0 0 8px 8px">
  <p>Hola <strong>${aprobadorNombre || aprobadorEmail}</strong>,</p>
  <p>Se requiere tu Visto Bueno para el siguiente pago:</p>
  <table style="width:100%;border-collapse:collapse;margin:16px 0">
    <tr style="background:#f5f5f5"><th style="padding:8px;border:1px solid #ddd;text-align:left">Campo</th><th style="padding:8px;border:1px solid #ddd;text-align:left">Valor</th></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Proveedor</td><td style="padding:8px;border:1px solid #ddd"><strong>${cfdi.nombre_emisor || ''}</strong></td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">RFC</td><td style="padding:8px;border:1px solid #ddd">${cfdi.rfc_emisor || ''}</td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">UUID</td><td style="padding:8px;border:1px solid #ddd;font-size:11px">${cfdi.uuid || ''}</td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Fecha</td><td style="padding:8px;border:1px solid #ddd">${cfdi.fecha_emision || ''}</td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Subtotal</td><td style="padding:8px;border:1px solid #ddd">${cfdi.moneda} ${formatMXN(cfdi.subtotal)}</td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">IVA</td><td style="padding:8px;border:1px solid #ddd">${cfdi.moneda} ${formatMXN(cfdi.iva_trasladado)}</td></tr>
    ${cfdi.retencion_isr > 0 ? `<tr><td style="padding:8px;border:1px solid #ddd">Ret. ISR</td><td style="padding:8px;border:1px solid #ddd">${cfdi.moneda} ${formatMXN(cfdi.retencion_isr)}</td></tr>` : ''}
    <tr style="background:#e8f4e8"><td style="padding:8px;border:1px solid #ddd"><strong>Total a Pagar</strong></td><td style="padding:8px;border:1px solid #ddd"><strong>${cfdi.moneda} ${formatMXN(cfdi.total)}</strong></td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Conceptos</td><td style="padding:8px;border:1px solid #ddd;font-size:12px">${cfdi.descripcion_conceptos || ''}</td></tr>
  </table>
  ${alertasHtml}
  <p>Responde a este correo con <strong>APROBADO</strong> o <strong>RECHAZADO</strong> y tus comentarios.</p>
  <p style="font-size:10px;color:#aaa">Ref: ${token}</p>
</div></body></html>`;

  return send(aprobadorEmail, `VoBo Requerido: ${cfdi.nombre_emisor} $${formatMXN(cfdi.total)} MXN`, html);
}

export async function sendAnomaliaAlert(email, cfdi, anomalias) {
  const items = anomalias.map(a =>
    `<li><strong>[${a.severidad?.toUpperCase()}]</strong> ${a.descripcion}</li>`
  ).join('');

  const html = `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#333;max-width:640px;margin:auto">
<div style="background:#c0392b;color:#fff;padding:20px;border-radius:8px 8px 0 0">
  <h2 style="margin:0">Alerta en Factura — ${cfdi.nombre_emisor || cfdi.rfc_emisor}</h2>
</div>
<div style="padding:24px;border:1px solid #ddd;border-top:none;border-radius:0 0 8px 8px">
  <p>Se detectaron variaciones en la factura <strong>${cfdi.uuid}</strong>:</p>
  <ul>${items}</ul>
  <p>Total: <strong>${cfdi.moneda} ${formatMXN(cfdi.total)}</strong></p>
  <p>Por favor valida si estas variaciones son correctas antes de autorizar el pago.</p>
</div></body></html>`;

  return send(email, `Alerta Factura: ${cfdi.nombre_emisor} — Revisar variaciones`, html);
}

export async function sendProgramacionConfirmacion(proveedorEmail, cfdi) {
  const html = `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#333;max-width:640px;margin:auto">
<div style="background:#27ae60;color:#fff;padding:20px;border-radius:8px 8px 0 0">
  <h2 style="margin:0">Factura Programada para Pago</h2>
</div>
<div style="padding:24px;border:1px solid #ddd;border-top:none;border-radius:0 0 8px 8px">
  <p>Su factura fue recibida y programada para pago:</p>
  <p><strong>UUID:</strong> ${cfdi.uuid}</p>
  <p><strong>Total:</strong> ${cfdi.moneda} ${formatMXN(cfdi.total)}</p>
</div></body></html>`;

  return send(proveedorEmail, `Factura Programada — ${cfdi.uuid}`, html);
}
