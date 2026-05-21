from pathlib import Path
from dotenv import load_dotenv
import os

load_dotenv(Path(__file__).parent.parent / ".env")


class Settings:
    # IMAP
    IMAP_HOST: str = os.getenv("IMAP_HOST", "imap.zoho.com")
    IMAP_PORT: int = int(os.getenv("IMAP_PORT", "993"))
    IMAP_USER: str = os.getenv("IMAP_USER", "")
    IMAP_PASSWORD: str = os.getenv("IMAP_PASSWORD", "")
    IMAP_FOLDER_INBOX: str = os.getenv("IMAP_FOLDER_INBOX", "INBOX")
    IMAP_FOLDER_PROCESSED: str = os.getenv("IMAP_FOLDER_PROCESSED", "Procesados")
    IMAP_FOLDER_ERROR: str = os.getenv("IMAP_FOLDER_ERROR", "Errores")

    # SMTP
    SMTP_HOST: str = os.getenv("SMTP_HOST", "smtp.zoho.com")
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER: str = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "")
    EMAIL_FROM_NAME: str = os.getenv("EMAIL_FROM_NAME", "Robot Pago Proveedores")

    # MySQL
    DB_HOST: str = os.getenv("DB_HOST", "localhost")
    DB_PORT: int = int(os.getenv("DB_PORT", "3306"))
    DB_NAME: str = os.getenv("DB_NAME", "robot_pagos")
    DB_USER: str = os.getenv("DB_USER", "robot_user")
    DB_PASSWORD: str = os.getenv("DB_PASSWORD", "")

    @property
    def DB_URL(self) -> str:
        return (
            f"mysql+mysqlconnector://{self.DB_USER}:{self.DB_PASSWORD}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}?charset=utf8mb4"
        )

    # IA
    AI_PROVIDER: str = os.getenv("AI_PROVIDER", "anthropic")
    ANTHROPIC_API_KEY: str = os.getenv("ANTHROPIC_API_KEY", "")
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")

    # Empresa
    RFC_RECEPTOR: str = os.getenv("RFC_RECEPTOR", "")

    # Reglas negocio
    VOBO_MONTO_AUTOMATICO: float = float(os.getenv("VOBO_MONTO_AUTOMATICO", "5000"))
    ANOMALIA_UMBRAL_PCT: float = float(os.getenv("ANOMALIA_UMBRAL_PCT", "20.0"))

    # Rutas
    ATTACHMENTS_PATH: Path = Path(os.getenv("ATTACHMENTS_PATH", "/app/facturas"))


settings = Settings()
