"""
Lee el buzón IMAP dedicado, descarga adjuntos XML y PDF de facturas
y mueve los correos procesados a la carpeta correspondiente.
"""
from imap_tools import MailBox, AND, MailMessageFlags
from pathlib import Path
from datetime import datetime
import logging
import uuid as uuid_lib

from config.settings import settings

logger = logging.getLogger(__name__)

VALID_EXTENSIONS = {".xml", ".pdf"}


def _is_likely_cfdi(filename: str) -> bool:
    """Descarta adjuntos que claramente no son facturas (imágenes inline, etc.)."""
    ext = Path(filename).suffix.lower()
    return ext in VALID_EXTENSIONS


def fetch_new_emails() -> list[dict]:
    """
    Conecta al IMAP, descarga adjuntos de correos no leídos y retorna
    una lista de dicts con metadatos + rutas de archivos descargados.
    Mueve cada correo a la carpeta Procesados o Errores según resultado.
    """
    results = []
    attachments_base = settings.ATTACHMENTS_PATH
    attachments_base.mkdir(parents=True, exist_ok=True)

    try:
        with MailBox(settings.IMAP_HOST, settings.IMAP_PORT).login(
            settings.IMAP_USER, settings.IMAP_PASSWORD
        ) as mailbox:
            mailbox.folder.set(settings.IMAP_FOLDER_INBOX)

            messages = list(mailbox.fetch(AND(seen=False), mark_seen=False))
            logger.info(f"Correos no leídos en bandeja: {len(messages)}")

            for msg in messages:
                email_data = _process_message(msg, attachments_base)
                if email_data:
                    results.append(email_data)
                    _move_message(mailbox, msg, settings.IMAP_FOLDER_PROCESSED)
                else:
                    # Sin adjuntos válidos — marcar leído y mover a errores
                    _move_message(mailbox, msg, settings.IMAP_FOLDER_ERROR)

    except Exception as e:
        logger.error(f"Error al acceder al buzón IMAP: {e}", exc_info=True)

    return results


def _process_message(msg, base_path: Path) -> dict | None:
    """Extrae y guarda adjuntos relevantes de un mensaje."""
    attachments = []
    msg_folder = base_path / datetime.now().strftime("%Y%m") / str(uuid_lib.uuid4())[:8]

    for att in msg.attachments:
        if not _is_likely_cfdi(att.filename):
            continue
        msg_folder.mkdir(parents=True, exist_ok=True)
        safe_name = Path(att.filename).name
        dest = msg_folder / safe_name
        dest.write_bytes(att.payload)
        attachments.append({"filename": safe_name, "path": str(dest), "ext": Path(safe_name).suffix.lower()})
        logger.debug(f"Guardado adjunto: {dest}")

    if not attachments:
        logger.info(f"Correo sin adjuntos válidos: {msg.subject!r} de {msg.from_}")
        return None

    return {
        "email_from": msg.from_,
        "email_subject": msg.subject,
        "email_date": msg.date,
        "message_id": msg.headers.get("message-id", [""])[0],
        "attachments": attachments,
    }


def _move_message(mailbox: MailBox, msg, folder: str) -> None:
    try:
        # Crear carpeta si no existe
        existing = [f.name for f in mailbox.folder.list()]
        if folder not in existing:
            mailbox.folder.create(folder)
        mailbox.move(msg.uid, folder)
        mailbox.flag(msg.uid, MailMessageFlags.SEEN, True)
    except Exception as e:
        logger.warning(f"No se pudo mover mensaje {msg.uid} a '{folder}': {e}")
