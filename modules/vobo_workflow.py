"""
Gestión del flujo de Visto Bueno (VoBo) para aprobación de facturas.
- Determina el aprobador según proveedor o monto.
- Genera token único de seguimiento.
- Registra y actualiza solicitudes en la DB.
"""
from __future__ import annotations

import logging
import secrets
from typing import Optional

from config.database import get_db
from config.settings import settings
from modules.notifier import send_vobo

logger = logging.getLogger(__name__)


def request_vobo(factura_id: int, cfdi: dict, anomalias: list[dict] = None) -> bool:
    """
    Determina el aprobador, envía el correo de VoBo y registra la solicitud.
    Retorna True si el correo fue enviado exitosamente.
    """
    aprobador = _get_aprobador(cfdi)
    if not aprobador:
        logger.warning(
            f"No se encontró aprobador para RFC {cfdi.get('rfc_emisor')} / "
            f"monto {cfdi.get('total')}. Factura queda en 'con_alerta'."
        )
        return False

    token = secrets.token_urlsafe(32)
    alertas_texto = [a["descripcion"] for a in (anomalias or [])]

    enviado = send_vobo(
        aprobador_email=aprobador["email"],
        aprobador_nombre=aprobador["nombre"],
        cfdi=cfdi,
        token=token,
        alertas=alertas_texto,
    )

    if enviado:
        _save_solicitud(factura_id, aprobador, token)
        _update_factura_status(factura_id, "vobo_pendiente")

    return enviado


def _get_aprobador(cfdi: dict) -> Optional[dict]:
    """Busca aprobador en tabla proveedores; fallback por monto."""
    with get_db() as db:
        cursor = db.connection.cursor(dictionary=True)
        cursor.execute(
            "SELECT email_aprobador, area FROM proveedores WHERE rfc = %s AND activo = 1",
            (cfdi.get("rfc_emisor"),),
        )
        proveedor = cursor.fetchone()

    if proveedor and proveedor.get("email_aprobador"):
        return {"email": proveedor["email_aprobador"], "nombre": proveedor["area"] or "Aprobador"}

    # Fallback: si el monto supera el umbral automático no hay aprobador definido
    total = float(cfdi.get("total") or 0)
    if total > settings.VOBO_MONTO_AUTOMATICO:
        logger.warning(
            f"Factura de ${total:,.2f} supera umbral automático pero no tiene aprobador configurado."
        )
        return None

    # Montos pequeños: aprobación automática
    return None  # Se manejará como aprobado automáticamente en el orquestador


def _save_solicitud(factura_id: int, aprobador: dict, token: str) -> None:
    with get_db() as db:
        cursor = db.connection.cursor()
        cursor.execute(
            """
            INSERT INTO vobo_solicitudes (factura_id, email_aprobador, nombre_aprobador, token, status)
            VALUES (%s, %s, %s, %s, 'enviada')
            """,
            (factura_id, aprobador["email"], aprobador.get("nombre"), token),
        )


def _update_factura_status(factura_id: int, new_status: str) -> None:
    with get_db() as db:
        cursor = db.connection.cursor()
        cursor.execute(
            "UPDATE facturas SET status = %s WHERE id = %s",
            (new_status, factura_id),
        )


def process_vobo_response(token: str, decision: str, comentarios: str = "") -> bool:
    """
    Procesa la respuesta de un aprobador (llamado desde webhook o lectura de correo).
    decision: 'aprobada' | 'rechazada'
    """
    from datetime import datetime

    if decision not in ("aprobada", "rechazada"):
        logger.error(f"Decisión de VoBo inválida: {decision!r}")
        return False

    with get_db() as db:
        cursor = db.connection.cursor(dictionary=True)
        cursor.execute(
            "SELECT id, factura_id, status FROM vobo_solicitudes WHERE token = %s",
            (token,),
        )
        solicitud = cursor.fetchone()

        if not solicitud:
            logger.warning(f"Token de VoBo no encontrado: {token}")
            return False

        if solicitud["status"] != "enviada":
            logger.info(f"VoBo ya procesado ({solicitud['status']}): {token}")
            return True

        cursor.execute(
            """
            UPDATE vobo_solicitudes
            SET status = %s, fecha_respuesta = %s, comentarios = %s
            WHERE id = %s
            """,
            (decision, datetime.now(), comentarios, solicitud["id"]),
        )

        nuevo_status_factura = "vobo_aprobada" if decision == "aprobada" else "rechazada"
        cursor.execute(
            "UPDATE facturas SET status = %s WHERE id = %s",
            (nuevo_status_factura, solicitud["factura_id"]),
        )
        logger.info(f"VoBo {decision} para factura_id={solicitud['factura_id']}")

    return True
