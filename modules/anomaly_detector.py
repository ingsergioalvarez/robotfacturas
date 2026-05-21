"""
Detecta variaciones significativas comparando la factura actual
contra el historial del mismo proveedor en la base de datos.
"""
from __future__ import annotations

import logging
from decimal import Decimal

from config.database import get_db
from config.settings import settings

logger = logging.getLogger(__name__)

UMBRAL_PCT = settings.ANOMALIA_UMBRAL_PCT


def detect(factura_id: int, cfdi: dict) -> list[dict]:
    """
    Compara la factura contra el historial del proveedor.
    Retorna lista de anomalías encontradas (puede estar vacía).
    """
    anomalias = []
    rfc = cfdi.get("rfc_emisor")
    if not rfc:
        return anomalias

    with get_db() as db:
        cursor = db.connection.cursor(dictionary=True)

        # Historial de las últimas 6 facturas del mismo emisor
        cursor.execute(
            """
            SELECT total, retencion_isr, retencion_iva, iva_trasladado, descripcion_conceptos
            FROM facturas
            WHERE rfc_emisor = %s AND status NOT IN ('cancelada','rechazada') AND id != %s
            ORDER BY fecha_emision DESC
            LIMIT 6
            """,
            (rfc, factura_id),
        )
        historico = cursor.fetchall()

    if not historico:
        # Primera factura del proveedor — solo registrar como info
        anomalias.append(_build(
            factura_id, "nuevo_proveedor",
            f"Primera factura recibida del RFC {rfc}.",
            severidad="info",
        ))
        return anomalias

    # Promedio histórico de totales
    totales = [Decimal(str(h["total"])) for h in historico if h["total"]]
    if totales:
        promedio = sum(totales) / len(totales)
        total_actual = Decimal(str(cfdi.get("total") or 0))
        variacion = _pct_variacion(promedio, total_actual)

        if abs(variacion) >= UMBRAL_PCT:
            anomalias.append(_build(
                factura_id, "variacion_monto",
                f"Total ${total_actual:,.2f} varía {variacion:+.1f}% respecto al promedio histórico ${promedio:,.2f}.",
                variacion_pct=float(variacion),
                valor_anterior=float(promedio),
                valor_actual=float(total_actual),
                severidad="alerta" if abs(variacion) < 50 else "critica",
            ))

    # Variación en retención ISR
    ret_isr_hist = [Decimal(str(h["retencion_isr"])) for h in historico if h["retencion_isr"]]
    if ret_isr_hist:
        ret_isr_prom = sum(ret_isr_hist) / len(ret_isr_hist)
        ret_isr_actual = Decimal(str(cfdi.get("retencion_isr") or 0))
        if ret_isr_prom > 0 and abs(_pct_variacion(ret_isr_prom, ret_isr_actual)) >= UMBRAL_PCT:
            anomalias.append(_build(
                factura_id, "variacion_concepto",
                f"Retención ISR ${ret_isr_actual:,.2f} vs histórico ${ret_isr_prom:,.2f}.",
                severidad="alerta",
            ))
        elif ret_isr_prom == 0 and ret_isr_actual > 1:
            anomalias.append(_build(
                factura_id, "variacion_concepto",
                f"Retención ISR nueva en esta factura (${ret_isr_actual:,.2f}); historial no tenía.",
                severidad="alerta",
            ))

    # Registrar en DB
    if anomalias:
        _save_anomalias(anomalias)

    return anomalias


def _pct_variacion(base: Decimal, actual: Decimal) -> Decimal:
    if base == 0:
        return Decimal("100") if actual > 0 else Decimal("0")
    return ((actual - base) / base * 100).quantize(Decimal("0.01"))


def _build(
    factura_id: int,
    tipo: str,
    descripcion: str,
    variacion_pct: float = None,
    valor_anterior: float = None,
    valor_actual: float = None,
    severidad: str = "alerta",
) -> dict:
    return {
        "factura_id": factura_id,
        "tipo": tipo,
        "descripcion": descripcion,
        "variacion_pct": variacion_pct,
        "valor_anterior": valor_anterior,
        "valor_actual": valor_actual,
        "severidad": severidad,
        "notificado": 0,
    }


def _save_anomalias(anomalias: list[dict]) -> None:
    with get_db() as db:
        cursor = db.connection.cursor()
        for a in anomalias:
            cursor.execute(
                """
                INSERT INTO anomalias
                    (factura_id, tipo, descripcion, variacion_pct, valor_anterior, valor_actual, severidad, notificado)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    a["factura_id"], a["tipo"], a["descripcion"],
                    a.get("variacion_pct"), a.get("valor_anterior"), a.get("valor_actual"),
                    a["severidad"], a["notificado"],
                ),
            )
        logger.info(f"Guardadas {len(anomalias)} anomalías para factura_id={anomalias[0]['factura_id']}")
