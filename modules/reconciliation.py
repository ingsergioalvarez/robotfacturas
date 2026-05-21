"""
Concilia facturas procesadas contra el reporte CSV/Excel de One Facture.
One Facture exporta un listado de CFDIs timbrados con su status (pagado,
pendiente, cancelado, etc.). Unimos por UUID (folio fiscal).
"""
from __future__ import annotations

import logging
from decimal import Decimal
from pathlib import Path

import pandas as pd

from config.database import get_db

logger = logging.getLogger(__name__)

# Mapeo de columnas One Facture → nombres internos
# Ajusta estas claves si One Facture cambia sus encabezados
ONE_FACTURE_COLUMNS = {
    "uuid": ["UUID", "Folio Fiscal", "folio_fiscal", "uuid"],
    "status": ["Estatus", "Status", "Estado", "estatus"],
    "referencia": ["Referencia", "No. Pago", "referencia", "Núm. Pago"],
    "total": ["Total", "Importe Total", "total"],
}


def load_one_facture_report(file_path: str) -> pd.DataFrame:
    """Carga el archivo Excel o CSV de One Facture y normaliza columnas."""
    path = Path(file_path)
    if path.suffix.lower() in (".xlsx", ".xls"):
        df = pd.read_excel(path, dtype=str)
    elif path.suffix.lower() == ".csv":
        df = pd.read_csv(path, dtype=str, encoding="utf-8-sig")
    else:
        raise ValueError(f"Formato no soportado: {path.suffix}")

    df.columns = [c.strip() for c in df.columns]
    df = _normalize_columns(df)
    df["uuid"] = df["uuid"].str.upper().str.strip()
    logger.info(f"Reporte One Facture cargado: {len(df)} registros desde '{path.name}'")
    return df


def _normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Renombra columnas al esquema interno buscando aliases."""
    rename_map = {}
    for internal_name, aliases in ONE_FACTURE_COLUMNS.items():
        for alias in aliases:
            if alias in df.columns:
                rename_map[alias] = internal_name
                break
    return df.rename(columns=rename_map)


def reconcile(file_path: str, fecha_reporte: str | None = None) -> dict:
    """
    Concilia el reporte One Facture contra las facturas en la base de datos.
    Retorna estadísticas del proceso.
    """
    df = load_one_facture_report(file_path)
    uuids_of = set(df["uuid"].dropna().unique())

    stats = {"total_of": len(uuids_of), "conciliadas": 0, "no_en_db": 0, "diferencias": 0}

    with get_db() as db:
        cursor = db.connection.cursor(dictionary=True)

        for _, row in df.iterrows():
            uuid = str(row.get("uuid") or "").upper().strip()
            if not uuid:
                continue

            cursor.execute("SELECT id, total, status FROM facturas WHERE uuid = %s", (uuid,))
            factura = cursor.fetchone()

            if not factura:
                stats["no_en_db"] += 1
                logger.debug(f"UUID en One Facture no encontrado en DB: {uuid}")
                continue

            factura_id = factura["id"]
            of_status = str(row.get("status") or "").strip()
            of_total = _parse_decimal(row.get("total"))

            diferencia = abs((of_total or Decimal("0")) - Decimal(str(factura["total"] or "0")))
            if diferencia > Decimal("1"):
                stats["diferencias"] += 1
                logger.warning(f"Diferencia de total en {uuid}: DB={factura['total']}, OF={of_total}")

            cursor.execute(
                """
                INSERT INTO conciliaciones
                    (factura_id, one_facture_status, one_facture_ref, fecha_archivo, diferencia_total)
                VALUES (%s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    one_facture_status = VALUES(one_facture_status),
                    diferencia_total   = VALUES(diferencia_total)
                """,
                (
                    factura_id,
                    of_status,
                    str(row.get("referencia") or ""),
                    fecha_reporte,
                    float(diferencia),
                ),
            )

            # Actualizar status de factura si One Facture dice que está pagada
            new_status = _map_of_status(of_status, factura["status"])
            if new_status and new_status != factura["status"]:
                cursor.execute(
                    "UPDATE facturas SET status = %s WHERE id = %s",
                    (new_status, factura_id),
                )
                logger.info(f"Factura {uuid}: status actualizado a '{new_status}'")

            stats["conciliadas"] += 1

    logger.info(f"Conciliación completada: {stats}")
    return stats


def _map_of_status(of_status: str, current_status: str) -> str | None:
    """Traduce el status de One Facture al enum interno de la DB."""
    of_lower = of_status.lower()
    if "pagad" in of_lower:
        return "pagada"
    if "program" in of_lower:
        return "programada" if current_status not in ("pagada",) else None
    if "cancel" in of_lower:
        return "cancelada"
    return None


def _parse_decimal(value) -> Decimal | None:
    try:
        clean = str(value).replace(",", "").replace("$", "").strip()
        return Decimal(clean)
    except Exception:
        return None
