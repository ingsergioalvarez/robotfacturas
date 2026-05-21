"""
Extrae los campos fiscales de un CFDI.
Estrategia:
  1. Si hay XML: parseo directo (exacto, sin costo IA).
  2. Si solo hay PDF: extracción vía IA (Claude o fallback OpenAI).
"""
from __future__ import annotations

import base64
import logging
import re
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import Optional
from xml.etree import ElementTree as ET

import pdfplumber

from config.settings import settings

logger = logging.getLogger(__name__)

# ── Namespaces CFDI ──────────────────────────────────────────────────────────
NS = {
    "cfdi": "http://www.sat.gob.mx/cfd/4",
    "cfdi3": "http://www.sat.gob.mx/cfd/3",
    "tfd": "http://www.sat.gob.mx/TimbreFiscalDigital",
}

# Campos que devuelve el parser (contrato público)
EMPTY_CFDI = {
    "uuid": None,
    "rfc_emisor": None,
    "nombre_emisor": None,
    "regimen_fiscal_emisor": None,
    "rfc_receptor": None,
    "nombre_receptor": None,
    "uso_cfdi": None,
    "fecha_emision": None,
    "fecha_timbrado": None,
    "serie": None,
    "folio": None,
    "subtotal": Decimal("0"),
    "descuento": Decimal("0"),
    "iva_trasladado": Decimal("0"),
    "retencion_isr": Decimal("0"),
    "retencion_iva": Decimal("0"),
    "total": Decimal("0"),
    "moneda": "MXN",
    "tipo_cambio": Decimal("1"),
    "metodo_pago": None,
    "forma_pago": None,
    "tipo_comprobante": "I",
    "descripcion_conceptos": None,
    "fuente_extraccion": None,
}


def parse_attachments(attachments: list[dict]) -> Optional[dict]:
    """
    Recibe la lista de adjuntos de un correo.
    Prioriza XML; si no hay, usa el primer PDF encontrado.
    """
    xml_path = next((a["path"] for a in attachments if a["ext"] == ".xml"), None)
    pdf_path = next((a["path"] for a in attachments if a["ext"] == ".pdf"), None)

    if xml_path:
        try:
            result = _parse_xml(xml_path)
            result["fuente_extraccion"] = "xml"
            return result
        except Exception as e:
            logger.warning(f"Error al parsear XML {xml_path}: {e}. Intentando con PDF.")

    if pdf_path:
        return _parse_pdf(pdf_path)

    logger.error("No se encontró XML ni PDF válido en los adjuntos.")
    return None


# ── XML parsing ───────────────────────────────────────────────────────────────

def _parse_xml(xml_path: str) -> dict:
    tree = ET.parse(xml_path)
    root = tree.getroot()

    # Detectar versión (3.3 o 4.0)
    ns_cfdi = NS["cfdi"] if root.tag.startswith("{" + NS["cfdi"]) else NS["cfdi3"]
    ns_prefix = f"{{{ns_cfdi}}}"
    ns_tfd = NS["tfd"]

    def attr(element, name, default=None):
        return element.get(name, default) if element is not None else default

    emisor = root.find(f"{ns_prefix}Emisor")
    receptor = root.find(f"{ns_prefix}Receptor")
    impuestos = root.find(f"{ns_prefix}Impuestos")
    tfd_node = root.find(f".//{{{ns_tfd}}}TimbreFiscalDigital")
    conceptos = root.findall(f".//{ns_prefix}Concepto")

    # Retenciones
    retencion_isr = Decimal("0")
    retencion_iva = Decimal("0")
    iva_trasladado = Decimal("0")

    if impuestos is not None:
        for ret in impuestos.findall(f".//{ns_prefix}Retencion"):
            impuesto = attr(ret, "Impuesto", "")
            monto = Decimal(attr(ret, "Importe", "0"))
            if impuesto == "001":
                retencion_isr += monto
            elif impuesto == "002":
                retencion_iva += monto

        for tras in impuestos.findall(f".//{ns_prefix}Traslado"):
            impuesto = attr(tras, "Impuesto", "")
            if impuesto == "002":
                iva_trasladado += Decimal(attr(tras, "Importe", "0"))

    desc_conceptos = " | ".join(
        attr(c, "Descripcion", "") for c in conceptos if attr(c, "Descripcion")
    )

    fecha_emision_raw = attr(root, "Fecha")
    fecha_timbrado_raw = attr(tfd_node, "FechaTimbrado")

    return {
        "uuid": attr(tfd_node, "UUID"),
        "rfc_emisor": attr(emisor, "Rfc"),
        "nombre_emisor": attr(emisor, "Nombre"),
        "regimen_fiscal_emisor": attr(emisor, "RegimenFiscal"),
        "rfc_receptor": attr(receptor, "Rfc"),
        "nombre_receptor": attr(receptor, "Nombre"),
        "uso_cfdi": attr(receptor, "UsoCFDI"),
        "fecha_emision": _parse_date(fecha_emision_raw),
        "fecha_timbrado": _parse_datetime(fecha_timbrado_raw),
        "serie": attr(root, "Serie"),
        "folio": attr(root, "Folio"),
        "subtotal": Decimal(attr(root, "SubTotal", "0")),
        "descuento": Decimal(attr(root, "Descuento", "0")),
        "iva_trasladado": iva_trasladado,
        "retencion_isr": retencion_isr,
        "retencion_iva": retencion_iva,
        "total": Decimal(attr(root, "Total", "0")),
        "moneda": attr(root, "Moneda", "MXN"),
        "tipo_cambio": Decimal(attr(root, "TipoCambio", "1")),
        "metodo_pago": attr(root, "MetodoPago"),
        "forma_pago": attr(root, "FormaPago"),
        "tipo_comprobante": attr(root, "TipoDeComprobante", "I"),
        "descripcion_conceptos": desc_conceptos,
    }


# ── PDF → IA ─────────────────────────────────────────────────────────────────

def _parse_pdf(pdf_path: str) -> Optional[dict]:
    """Extrae texto del PDF y llama a la IA para estructurar los datos CFDI."""
    text = _extract_pdf_text(pdf_path)

    if settings.AI_PROVIDER == "anthropic":
        raw = _extract_with_anthropic(pdf_path, text)
    elif settings.AI_PROVIDER == "openai":
        raw = _extract_with_openai(text)
    else:
        logger.error(f"AI_PROVIDER '{settings.AI_PROVIDER}' no soportado.")
        return None

    if not raw:
        return None

    result = {**EMPTY_CFDI, **raw, "fuente_extraccion": "pdf_ia"}
    _coerce_types(result)
    return result


def _extract_pdf_text(pdf_path: str) -> str:
    try:
        with pdfplumber.open(pdf_path) as pdf:
            return "\n".join(page.extract_text() or "" for page in pdf.pages)
    except Exception as e:
        logger.warning(f"pdfplumber no pudo extraer texto de {pdf_path}: {e}")
        return ""


def _extract_with_anthropic(pdf_path: str, text: str) -> Optional[dict]:
    try:
        import anthropic
        client = anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY)

        # Adjuntar PDF como imagen en base64 para mejor lectura visual
        pdf_b64 = base64.standard_b64encode(Path(pdf_path).read_bytes()).decode()

        prompt = _build_extraction_prompt(text)

        response = client.messages.create(
            model="claude-opus-4-7",
            max_tokens=1024,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "document",
                            "source": {
                                "type": "base64",
                                "media_type": "application/pdf",
                                "data": pdf_b64,
                            },
                        },
                        {"type": "text", "text": prompt},
                    ],
                }
            ],
        )
        return _parse_ai_response(response.content[0].text)
    except Exception as e:
        logger.error(f"Error en extracción Anthropic: {e}", exc_info=True)
        return None


def _extract_with_openai(text: str) -> Optional[dict]:
    try:
        from openai import OpenAI
        client = OpenAI(api_key=settings.OPENAI_API_KEY)

        response = client.chat.completions.create(
            model="gpt-4o",
            messages=[
                {"role": "system", "content": "Eres un experto en CFDI mexicano. Extrae datos fiscales en JSON."},
                {"role": "user", "content": _build_extraction_prompt(text)},
            ],
            response_format={"type": "json_object"},
            max_tokens=1024,
        )
        return _parse_ai_response(response.choices[0].message.content)
    except Exception as e:
        logger.error(f"Error en extracción OpenAI: {e}", exc_info=True)
        return None


def _build_extraction_prompt(text: str) -> str:
    return f"""Analiza este CFDI (factura electrónica mexicana) y extrae los datos en JSON.
Si no encuentras un campo, usa null.

Devuelve SOLO el JSON con estas claves exactas:
{{
  "uuid": "folio fiscal UUID",
  "rfc_emisor": "RFC del emisor",
  "nombre_emisor": "nombre del emisor",
  "regimen_fiscal_emisor": "clave régimen SAT emisor",
  "rfc_receptor": "RFC del receptor/pagador",
  "nombre_receptor": "nombre del receptor",
  "uso_cfdi": "clave uso CFDI",
  "fecha_emision": "YYYY-MM-DD",
  "fecha_timbrado": "YYYY-MM-DDTHH:MM:SS",
  "serie": "serie",
  "folio": "folio",
  "subtotal": 0.00,
  "descuento": 0.00,
  "iva_trasladado": 0.00,
  "retencion_isr": 0.00,
  "retencion_iva": 0.00,
  "total": 0.00,
  "moneda": "MXN",
  "tipo_cambio": 1.0,
  "metodo_pago": "PUE o PPD",
  "forma_pago": "clave SAT forma de pago",
  "tipo_comprobante": "I/E/N/T",
  "descripcion_conceptos": "descripción resumida de los conceptos"
}}

Texto del CFDI:
{text[:6000]}
"""


def _parse_ai_response(raw: str) -> Optional[dict]:
    import json
    try:
        # Extraer bloque JSON si viene con markdown
        match = re.search(r"```json\s*([\s\S]*?)```", raw)
        json_str = match.group(1) if match else raw.strip()
        return json.loads(json_str)
    except Exception as e:
        logger.error(f"No se pudo parsear respuesta IA como JSON: {e}\nRespuesta: {raw[:500]}")
        return None


def _coerce_types(data: dict) -> None:
    """Convierte strings a Decimal/date donde corresponde."""
    decimal_fields = ["subtotal", "descuento", "iva_trasladado", "retencion_isr",
                      "retencion_iva", "total", "tipo_cambio"]
    for f in decimal_fields:
        try:
            data[f] = Decimal(str(data.get(f) or "0"))
        except Exception:
            data[f] = Decimal("0")

    data["fecha_emision"] = _parse_date(data.get("fecha_emision"))
    data["fecha_timbrado"] = _parse_datetime(data.get("fecha_timbrado"))


def _parse_date(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value)[:10]).date()
    except Exception:
        return None


def _parse_datetime(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value)[:19])
    except Exception:
        return None
