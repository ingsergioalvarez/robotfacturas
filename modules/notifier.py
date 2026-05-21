"""
Envío de correos: VoBo, alertas de anomalías, confirmación de programación.
Usa SMTP con TLS (Zoho, Gmail, etc.).
"""
from __future__ import annotations

import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Optional

from jinja2 import Environment, BaseLoader

from config.settings import settings

logger = logging.getLogger(__name__)

# ── Templates HTML ─────────────────────────────────────────────────────────────

TEMPLATE_VOBO = """
<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#333;max-width:600px;margin:auto">
<div style="background:#1a3c5e;color:#fff;padding:20px;border-radius:8px 8px 0 0">
  <h2 style="margin:0">Solicitud de VoBo — Factura de Proveedor</h2>
</div>
<div style="padding:24px;border:1px solid #ddd;border-top:none;border-radius:0 0 8px 8px">
  <p>Hola <strong>{{ aprobador }}</strong>,</p>
  <p>Se requiere tu Visto Bueno para autorizar el pago de la siguiente factura:</p>
  <table style="width:100%;border-collapse:collapse;margin:16px 0">
    <tr style="background:#f5f5f5"><th style="padding:8px;text-align:left;border:1px solid #ddd">Campo</th><th style="padding:8px;text-align:left;border:1px solid #ddd">Valor</th></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Proveedor</td><td style="padding:8px;border:1px solid #ddd"><strong>{{ nombre_emisor }}</strong></td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">RFC</td><td style="padding:8px;border:1px solid #ddd">{{ rfc_emisor }}</td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">UUID / Folio Fiscal</td><td style="padding:8px;border:1px solid #ddd;font-size:11px">{{ uuid }}</td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Fecha</td><td style="padding:8px;border:1px solid #ddd">{{ fecha_emision }}</td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Subtotal</td><td style="padding:8px;border:1px solid #ddd">{{ moneda }} {{ subtotal }}</td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">IVA</td><td style="padding:8px;border:1px solid #ddd">{{ moneda }} {{ iva_trasladado }}</td></tr>
    {% if retencion_isr %}<tr><td style="padding:8px;border:1px solid #ddd">Retención ISR</td><td style="padding:8px;border:1px solid #ddd">{{ moneda }} {{ retencion_isr }}</td></tr>{% endif %}
    {% if retencion_iva %}<tr><td style="padding:8px;border:1px solid #ddd">Retención IVA</td><td style="padding:8px;border:1px solid #ddd">{{ moneda }} {{ retencion_iva }}</td></tr>{% endif %}
    <tr style="background:#e8f4e8"><td style="padding:8px;border:1px solid #ddd"><strong>Total a Pagar</strong></td><td style="padding:8px;border:1px solid #ddd"><strong>{{ moneda }} {{ total }}</strong></td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Conceptos</td><td style="padding:8px;border:1px solid #ddd;font-size:12px">{{ descripcion_conceptos }}</td></tr>
  </table>
  {% if alertas %}
  <div style="background:#fff3cd;border:1px solid #ffc107;padding:12px;border-radius:4px;margin:16px 0">
    <strong>Alertas detectadas:</strong>
    <ul>{% for a in alertas %}<li>{{ a }}</li>{% endfor %}</ul>
  </div>
  {% endif %}
  <p>Responde a este correo con <strong>APROBADO</strong> o <strong>RECHAZADO</strong>, con tus comentarios.</p>
  <p style="font-size:11px;color:#888">Token: {{ token }}</p>
</div>
</body></html>
"""

TEMPLATE_ALERTA = """
<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#333;max-width:600px;margin:auto">
<div style="background:#c0392b;color:#fff;padding:20px;border-radius:8px 8px 0 0">
  <h2 style="margin:0">Alerta en Factura — {{ nombre_emisor }}</h2>
</div>
<div style="padding:24px;border:1px solid #ddd;border-top:none;border-radius:0 0 8px 8px">
  <p>Se detectaron las siguientes variaciones en la factura <strong>{{ uuid }}</strong>
     del proveedor <strong>{{ nombre_emisor }}</strong> ({{ rfc_emisor }}):</p>
  <ul>
    {% for a in anomalias %}
    <li style="margin:8px 0"><strong>[{{ a.severidad|upper }}]</strong> {{ a.descripcion }}</li>
    {% endfor %}
  </ul>
  <p>Por favor valida si estas variaciones son correctas antes de autorizar el pago.</p>
  <p>Total de la factura: <strong>{{ moneda }} {{ total }}</strong></p>
</div>
</body></html>
"""

TEMPLATE_PROGRAMACION = """
<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#333;max-width:600px;margin:auto">
<div style="background:#27ae60;color:#fff;padding:20px;border-radius:8px 8px 0 0">
  <h2 style="margin:0">Factura Programada para Pago</h2>
</div>
<div style="padding:24px;border:1px solid #ddd;border-top:none;border-radius:0 0 8px 8px">
  <p>Estimado proveedor,</p>
  <p>Su factura ha sido recibida, validada y programada para pago:</p>
  <table style="width:100%;border-collapse:collapse;margin:16px 0">
    <tr><td style="padding:8px;border:1px solid #ddd">UUID</td><td style="padding:8px;border:1px solid #ddd;font-size:11px">{{ uuid }}</td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Total</td><td style="padding:8px;border:1px solid #ddd"><strong>{{ moneda }} {{ total }}</strong></td></tr>
    <tr><td style="padding:8px;border:1px solid #ddd">Status SAT</td><td style="padding:8px;border:1px solid #ddd">{{ sat_status }}</td></tr>
  </table>
  <p>Recibirá confirmación cuando el pago sea procesado.</p>
</div>
</body></html>
"""

_jinja_env = Environment(loader=BaseLoader())


def _render(template_str: str, **kwargs) -> str:
    return _jinja_env.from_string(template_str).render(**kwargs)


def _send(to: str | list[str], subject: str, html_body: str, cc: list[str] = None) -> bool:
    recipients = [to] if isinstance(to, str) else to
    msg = MIMEMultipart("alternative")
    msg["From"] = f"{settings.EMAIL_FROM_NAME} <{settings.SMTP_USER}>"
    msg["To"] = ", ".join(recipients)
    msg["Subject"] = subject
    if cc:
        msg["Cc"] = ", ".join(cc)
        recipients = recipients + cc
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT) as server:
            server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.sendmail(settings.SMTP_USER, recipients, msg.as_string())
        logger.info(f"Correo enviado a {recipients}: {subject!r}")
        return True
    except Exception as e:
        logger.error(f"Error enviando correo a {recipients}: {e}")
        return False


def send_vobo(aprobador_email: str, aprobador_nombre: str, cfdi: dict, token: str, alertas: list[str] = None) -> bool:
    html = _render(
        TEMPLATE_VOBO,
        aprobador=aprobador_nombre or aprobador_email,
        token=token,
        alertas=alertas or [],
        **_cfdi_context(cfdi),
    )
    return _send(
        aprobador_email,
        f"VoBo Requerido: Factura {cfdi.get('nombre_emisor', '')} ${cfdi.get('total', 0):,.2f}",
        html,
    )


def send_anomalia_alert(responsable_email: str, cfdi: dict, anomalias: list[dict]) -> bool:
    html = _render(
        TEMPLATE_ALERTA,
        anomalias=anomalias,
        **_cfdi_context(cfdi),
    )
    return _send(
        responsable_email,
        f"Alerta en Factura: {cfdi.get('nombre_emisor', '')} — Revisar variaciones",
        html,
    )


def send_programacion_confirmacion(proveedor_email: str, cfdi: dict) -> bool:
    html = _render(TEMPLATE_PROGRAMACION, **_cfdi_context(cfdi))
    return _send(
        proveedor_email,
        f"Factura Programada — {cfdi.get('uuid', '')}",
        html,
    )


def _cfdi_context(cfdi: dict) -> dict:
    return {
        "uuid": cfdi.get("uuid", ""),
        "rfc_emisor": cfdi.get("rfc_emisor", ""),
        "nombre_emisor": cfdi.get("nombre_emisor", ""),
        "fecha_emision": cfdi.get("fecha_emision", ""),
        "subtotal": f"{float(cfdi.get('subtotal') or 0):,.2f}",
        "iva_trasladado": f"{float(cfdi.get('iva_trasladado') or 0):,.2f}",
        "retencion_isr": f"{float(cfdi.get('retencion_isr') or 0):,.2f}" if cfdi.get("retencion_isr") else None,
        "retencion_iva": f"{float(cfdi.get('retencion_iva') or 0):,.2f}" if cfdi.get("retencion_iva") else None,
        "total": f"{float(cfdi.get('total') or 0):,.2f}",
        "moneda": cfdi.get("moneda", "MXN"),
        "descripcion_conceptos": cfdi.get("descripcion_conceptos", ""),
        "sat_status": cfdi.get("sat_status", ""),
    }
