"""
Validaciones SAT para CFDIs:
  1. Verificación de UUID vigente vía web service del SAT (SOAP).
  2. Validación de retenciones de impuestos según régimen fiscal.
  3. Detección de RFC receptor incorrecto.
"""
from __future__ import annotations

import logging
from decimal import Decimal
from typing import Optional

import requests
from zeep import Client as ZeepClient
from zeep.transports import Transport

from config.settings import settings

logger = logging.getLogger(__name__)

# ── Web service SAT ───────────────────────────────────────────────────────────
SAT_WSDL = "https://consultaqr.facturaelectronica.sat.gob.mx/ConsultaCFDIService.svc?wsdl"

# Estados devueltos por el SAT
SAT_STATUS_MAP = {
    "Vigente": "vigente",
    "Cancelado": "cancelado",
    "No Encontrado": "no_encontrado",
}

# ── Reglas de retención por régimen ──────────────────────────────────────────
# clave_regimen: {descripcion, isr_pct, iva_ret_pct}
REGLAS_RETENCION = {
    "606": {"desc": "Arrendamiento",                  "isr_pct": Decimal("10"), "iva_ret_pct": Decimal("0")},
    "612": {"desc": "Personas Físicas con Actividades Empresariales y Profesionales",
                                                      "isr_pct": Decimal("10"), "iva_ret_pct": Decimal("0")},
    "614": {"desc": "Ingresos por intereses",         "isr_pct": Decimal("0"),  "iva_ret_pct": Decimal("0")},
    "616": {"desc": "Sin obligaciones fiscales",      "isr_pct": Decimal("0"),  "iva_ret_pct": Decimal("0")},
    "621": {"desc": "Incorporación Fiscal",           "isr_pct": Decimal("0"),  "iva_ret_pct": Decimal("0")},
    "625": {"desc": "Régimen de las Actividades Empresariales con ingresos a través de Plataformas Tecnológicas",
                                                      "isr_pct": Decimal("0"),  "iva_ret_pct": Decimal("0")},
    "626": {"desc": "Régimen Simplificado de Confianza", "isr_pct": Decimal("0"), "iva_ret_pct": Decimal("0")},
    "601": {"desc": "General de Ley Personas Morales", "isr_pct": Decimal("0"), "iva_ret_pct": Decimal("0")},
    "603": {"desc": "Personas Morales con Fines no Lucrativos", "isr_pct": Decimal("0"), "iva_ret_pct": Decimal("0")},
}

TOLERANCIA = Decimal("1.00")  # 1 peso de tolerancia por redondeos


def validate_cfdi(cfdi: dict) -> dict:
    """
    Valida el CFDI y retorna un dict con:
      - sat_status: 'vigente' | 'cancelado' | 'no_encontrado' | 'sin_validar'
      - sat_notas: descripción
      - retencion_valida: True/False/None
      - retencion_alerta: mensaje de error o None
    """
    result = {
        "sat_status": "sin_validar",
        "sat_notas": None,
        "retencion_valida": None,
        "retencion_alerta": None,
    }

    # 1. RFC receptor
    if settings.RFC_RECEPTOR and cfdi.get("rfc_receptor") != settings.RFC_RECEPTOR:
        result["retencion_valida"] = False
        result["retencion_alerta"] = (
            f"RFC receptor incorrecto: CFDI dice '{cfdi.get('rfc_receptor')}', "
            f"empresa es '{settings.RFC_RECEPTOR}'"
        )

    # 2. Validación UUID en SAT
    uuid_status, uuid_notas = _consultar_sat(cfdi)
    result["sat_status"] = uuid_status
    result["sat_notas"] = uuid_notas

    # 3. Retenciones según régimen
    ret_valida, ret_alerta = _validar_retenciones(cfdi)
    if result["retencion_valida"] is None:
        result["retencion_valida"] = ret_valida
    result["retencion_alerta"] = ret_alerta or result["retencion_alerta"]

    return result


def _consultar_sat(cfdi: dict) -> tuple[str, Optional[str]]:
    uuid = cfdi.get("uuid")
    if not uuid:
        return "sin_validar", "UUID vacío"

    try:
        transport = Transport(timeout=15)
        client = ZeepClient(SAT_WSDL, transport=transport)

        # La expresión impresa que usa el SAT para identificar el CFDI
        expresion = (
            f"?re={cfdi.get('rfc_emisor', '')}"
            f"&rr={cfdi.get('rfc_receptor', '')}"
            f"&tt={float(cfdi.get('total', 0)):.6f}"
            f"&id={uuid}"
        )

        response = client.service.Consulta(expresionImpresa=expresion)
        estado = response.Estado or ""
        sat_mapped = SAT_STATUS_MAP.get(estado, "sin_validar")
        return sat_mapped, f"SAT responde: {estado}"

    except Exception as e:
        logger.warning(f"No se pudo consultar SAT para UUID {uuid}: {e}")
        return "sin_validar", f"Error al consultar SAT: {str(e)[:200]}"


def _validar_retenciones(cfdi: dict) -> tuple[Optional[bool], Optional[str]]:
    regimen = str(cfdi.get("regimen_fiscal_emisor") or "").strip()
    if not regimen or regimen not in REGLAS_RETENCION:
        return None, None

    regla = REGLAS_RETENCION[regimen]
    subtotal = Decimal(str(cfdi.get("subtotal") or 0))
    ret_isr_real = Decimal(str(cfdi.get("retencion_isr") or 0))
    ret_iva_real = Decimal(str(cfdi.get("retencion_iva") or 0))

    alertas = []

    # Validar ISR
    isr_esperado = (subtotal * regla["isr_pct"] / 100).quantize(Decimal("0.01"))
    if regla["isr_pct"] > 0:
        if abs(ret_isr_real - isr_esperado) > TOLERANCIA:
            alertas.append(
                f"ISR: se esperaba {isr_esperado} ({regla['isr_pct']}% de {subtotal}), "
                f"la factura tiene {ret_isr_real}"
            )
    elif ret_isr_real > TOLERANCIA:
        alertas.append(
            f"Régimen {regimen} ({regla['desc']}) no debería tener retención ISR, "
            f"pero la factura tiene {ret_isr_real}"
        )

    # Validar IVA retenido
    iva_ret_esperado = (subtotal * regla["iva_ret_pct"] / 100).quantize(Decimal("0.01"))
    if regla["iva_ret_pct"] > 0:
        if abs(ret_iva_real - iva_ret_esperado) > TOLERANCIA:
            alertas.append(
                f"Retención IVA: se esperaba {iva_ret_esperado}, la factura tiene {ret_iva_real}"
            )

    if alertas:
        return False, " | ".join(alertas)

    return True, None
