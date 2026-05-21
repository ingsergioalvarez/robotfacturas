"""
Guarda o actualiza una factura parseada en MySQL.
Retorna el id de la fila insertada/actualizada.
"""
from __future__ import annotations

import logging
from typing import Optional

from config.database import get_db

logger = logging.getLogger(__name__)


def upsert_factura(cfdi: dict, email_origen: str = None) -> Optional[int]:
    """
    Inserta la factura si el UUID no existe, o actualiza si ya está.
    Retorna el id de la factura en la DB, o None en error.
    """
    uuid = cfdi.get("uuid")
    if not uuid:
        logger.error("CFDI sin UUID — no se puede guardar.")
        return None

    with get_db() as db:
        cursor = db.connection.cursor(dictionary=True)

        # Verificar si ya existe
        cursor.execute("SELECT id FROM facturas WHERE uuid = %s", (uuid,))
        existing = cursor.fetchone()

        proveedor_id = _get_or_create_proveedor(cursor, cfdi)

        if existing:
            logger.info(f"UUID {uuid} ya existe (id={existing['id']}), omitiendo.")
            return existing["id"]

        cursor.execute(
            """
            INSERT INTO facturas (
                uuid, rfc_emisor, nombre_emisor, regimen_fiscal_emisor,
                rfc_receptor, nombre_receptor, uso_cfdi,
                fecha_emision, fecha_timbrado, serie, folio,
                subtotal, descuento, iva_trasladado,
                retencion_isr, retencion_iva, total,
                moneda, tipo_cambio, metodo_pago, forma_pago,
                tipo_comprobante, descripcion_conceptos,
                archivo_xml, archivo_pdf, fuente_extraccion,
                email_origen, proveedor_id, status
            ) VALUES (
                %s,%s,%s,%s, %s,%s,%s, %s,%s,%s,%s,
                %s,%s,%s, %s,%s,%s, %s,%s,%s,%s,
                %s,%s, %s,%s,%s, %s,%s,'recibida'
            )
            """,
            (
                uuid,
                cfdi.get("rfc_emisor"), cfdi.get("nombre_emisor"), cfdi.get("regimen_fiscal_emisor"),
                cfdi.get("rfc_receptor"), cfdi.get("nombre_receptor"), cfdi.get("uso_cfdi"),
                cfdi.get("fecha_emision"), cfdi.get("fecha_timbrado"),
                cfdi.get("serie"), cfdi.get("folio"),
                float(cfdi.get("subtotal") or 0), float(cfdi.get("descuento") or 0),
                float(cfdi.get("iva_trasladado") or 0),
                float(cfdi.get("retencion_isr") or 0), float(cfdi.get("retencion_iva") or 0),
                float(cfdi.get("total") or 0),
                cfdi.get("moneda", "MXN"), float(cfdi.get("tipo_cambio") or 1),
                cfdi.get("metodo_pago"), cfdi.get("forma_pago"),
                cfdi.get("tipo_comprobante", "I"),
                cfdi.get("descripcion_conceptos"),
                cfdi.get("archivo_xml"), cfdi.get("archivo_pdf"),
                cfdi.get("fuente_extraccion"),
                email_origen, proveedor_id,
            ),
        )
        factura_id = cursor.lastrowid
        logger.info(f"Factura guardada: id={factura_id}, UUID={uuid}")
        return factura_id


def update_validacion(factura_id: int, sat_result: dict) -> None:
    with get_db() as db:
        cursor = db.connection.cursor()
        cursor.execute(
            """
            UPDATE facturas SET
                sat_status = %s,
                sat_notas = %s,
                sat_validado_at = NOW(),
                retencion_valida = %s,
                retencion_alerta = %s
            WHERE id = %s
            """,
            (
                sat_result.get("sat_status"),
                sat_result.get("sat_notas"),
                sat_result.get("retencion_valida"),
                sat_result.get("retencion_alerta"),
                factura_id,
            ),
        )


def _get_or_create_proveedor(cursor, cfdi: dict) -> Optional[int]:
    rfc = cfdi.get("rfc_emisor")
    if not rfc:
        return None
    cursor.execute("SELECT id FROM proveedores WHERE rfc = %s", (rfc,))
    row = cursor.fetchone()
    if row:
        return row["id"]

    cursor.execute(
        """
        INSERT INTO proveedores (rfc, nombre, regimen_fiscal)
        VALUES (%s, %s, %s)
        """,
        (rfc, cfdi.get("nombre_emisor"), cfdi.get("regimen_fiscal_emisor")),
    )
    logger.info(f"Proveedor nuevo creado: RFC={rfc}")
    return cursor.lastrowid
