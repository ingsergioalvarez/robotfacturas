"""
Robot Pago a Proveedores — Orquestador principal.

Modos de ejecución:
  python main.py                → procesa correos pendientes una vez
  python main.py --daemon       → loop continuo (APScheduler, cada 15 min)
  python main.py --reconcile ARCHIVO.xlsx  → concilia One Facture manualmente
  python main.py --vobo-response TOKEN DECISION → procesa respuesta de VoBo
"""
from __future__ import annotations

import argparse
import logging
import sys
from datetime import datetime

from config.database import test_connection
from config.settings import settings
from modules import (
    anomaly_detector,
    cfdi_parser,
    db_writer,
    email_reader,
    notifier,
    sat_validator,
    vobo_workflow,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-8s %(name)s — %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler("robot_pagos.log", encoding="utf-8"),
    ],
)
logger = logging.getLogger("main")


# ── Pipeline principal ────────────────────────────────────────────────────────

def process_inbox() -> None:
    """Procesa todos los correos nuevos en el buzón IMAP."""
    logger.info("=== Iniciando ciclo de procesamiento de correos ===")

    emails = email_reader.fetch_new_emails()
    if not emails:
        logger.info("Sin correos nuevos.")
        return

    for email_data in emails:
        _process_single_email(email_data)

    logger.info("=== Ciclo completado ===")


def _process_single_email(email_data: dict) -> None:
    email_from = email_data["email_from"]
    attachments = email_data["attachments"]

    logger.info(f"Procesando correo de: {email_from} | Adjuntos: {len(attachments)}")

    # 1. Parsear CFDI (XML preferido, PDF como fallback vía IA)
    cfdi = cfdi_parser.parse_attachments(attachments)
    if not cfdi:
        logger.warning(f"No se pudo extraer CFDI del correo de {email_from}.")
        return

    # Asociar rutas de archivo al cfdi para guardar en DB
    xml_att = next((a for a in attachments if a["ext"] == ".xml"), None)
    pdf_att = next((a for a in attachments if a["ext"] == ".pdf"), None)
    cfdi["archivo_xml"] = xml_att["path"] if xml_att else None
    cfdi["archivo_pdf"] = pdf_att["path"] if pdf_att else None

    # 2. Guardar en DB (idempotente: si el UUID ya existe, omite)
    factura_id = db_writer.upsert_factura(cfdi, email_origen=email_from)
    if not factura_id:
        return

    # 3. Validación SAT: UUID vigente + retenciones por régimen
    sat_result = sat_validator.validate_cfdi(cfdi)
    db_writer.update_validacion(factura_id, sat_result)

    if sat_result["sat_status"] == "cancelado":
        logger.warning(f"CFDI cancelado en SAT: {cfdi.get('uuid')}. No se procesa.")
        _update_status(factura_id, "cancelada")
        return

    # 4. Detección de anomalías vs histórico del proveedor
    anomalias = anomaly_detector.detect(factura_id, cfdi)
    criticas = [a for a in anomalias if a["severidad"] == "critica"]
    alertas = [a for a in anomalias if a["severidad"] in ("alerta", "critica")]

    # Notificar alertas al responsable del área
    if alertas:
        responsable = _get_responsable_email(cfdi)
        if responsable:
            notifier.send_anomalia_alert(responsable, cfdi, alertas)
            _mark_anomalias_notificadas([a for a in alertas])

    # 5. Flujo de VoBo
    total = float(cfdi.get("total") or 0)

    if criticas:
        # Anomalía crítica → no enviar VoBo automático, esperar revisión manual
        _update_status(factura_id, "con_alerta")
        logger.warning(f"Factura {cfdi.get('uuid')} en espera por anomalías críticas.")
        return

    if total <= settings.VOBO_MONTO_AUTOMATICO and not alertas:
        # Monto pequeño y sin alertas → aprobación automática
        _update_status(factura_id, "vobo_aprobada")
        logger.info(f"Aprobación automática: ${total:,.2f} <= umbral ${settings.VOBO_MONTO_AUTOMATICO:,.2f}")
    else:
        vobo_workflow.request_vobo(factura_id, cfdi, anomalias=alertas)

    # 6. Resultado final en log
    logger.info(
        f"Factura procesada | UUID={cfdi.get('uuid')} | "
        f"Emisor={cfdi.get('rfc_emisor')} | Total={cfdi.get('moneda')} {total:,.2f} | "
        f"SAT={sat_result['sat_status']} | Anomalías={len(anomalias)}"
    )


def _update_status(factura_id: int, status: str) -> None:
    from config.database import get_db
    with get_db() as db:
        cursor = db.connection.cursor()
        cursor.execute("UPDATE facturas SET status = %s WHERE id = %s", (status, factura_id))


def _get_responsable_email(cfdi: dict) -> str | None:
    from config.database import get_db
    with get_db() as db:
        cursor = db.connection.cursor(dictionary=True)
        cursor.execute(
            "SELECT email_aprobador FROM proveedores WHERE rfc = %s",
            (cfdi.get("rfc_emisor"),),
        )
        row = cursor.fetchone()
        return row["email_aprobador"] if row else None


def _mark_anomalias_notificadas(anomalias: list[dict]) -> None:
    from config.database import get_db
    ids = [a.get("id") for a in anomalias if a.get("id")]
    if not ids:
        return
    with get_db() as db:
        cursor = db.connection.cursor()
        placeholders = ",".join(["%s"] * len(ids))
        cursor.execute(
            f"UPDATE anomalias SET notificado=1, notificado_at=NOW() WHERE id IN ({placeholders})",
            ids,
        )


# ── CLI ───────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Robot Pago a Proveedores")
    parser.add_argument("--daemon", action="store_true", help="Ejecutar en modo continuo")
    parser.add_argument("--reconcile", metavar="ARCHIVO", help="Conciliar reporte One Facture")
    parser.add_argument("--vobo-response", nargs=2, metavar=("TOKEN", "DECISION"),
                        help="Procesar respuesta VoBo (aprobada|rechazada)")
    args = parser.parse_args()

    if not test_connection():
        logger.error("No se pudo conectar a MySQL. Revisa configuración en .env")
        sys.exit(1)

    if args.reconcile:
        from modules.reconciliation import reconcile
        stats = reconcile(args.reconcile, fecha_reporte=datetime.today().strftime("%Y-%m-%d"))
        print(f"Conciliación: {stats}")
        return

    if args.vobo_response:
        token, decision = args.vobo_response
        ok = vobo_workflow.process_vobo_response(token, decision.lower())
        print(f"VoBo {'procesado' if ok else 'ERROR'}: {token} → {decision}")
        return

    if args.daemon:
        _run_daemon()
    else:
        process_inbox()


def _run_daemon():
    from apscheduler.schedulers.blocking import BlockingScheduler
    scheduler = BlockingScheduler(timezone="America/Mexico_City")
    scheduler.add_job(process_inbox, "interval", minutes=15, id="inbox_check")
    logger.info("Daemon iniciado — revisando correos cada 15 minutos. Ctrl+C para detener.")
    try:
        scheduler.start()
    except KeyboardInterrupt:
        logger.info("Daemon detenido.")


if __name__ == "__main__":
    main()
