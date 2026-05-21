"""
AI Service — FastAPI
Recibe PDF (y opcionalmente XML) y retorna los datos del CFDI en JSON.
Configura el proveedor de IA con AI_PROVIDER en el entorno.
"""
from __future__ import annotations

import io
import json
import logging
import os
import re
from typing import Optional

import pdfplumber
from dotenv import load_dotenv
from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.responses import JSONResponse

load_dotenv()

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("ai-service")

app = FastAPI(title="AI CFDI Extractor", version="1.0.0")

# Lazy-load del proveedor para no fallar en startup si faltan keys opcionales
_provider = None

def provider():
    global _provider
    if _provider is None:
        from providers import get_provider
        _provider = get_provider()
        logger.info(f"Proveedor IA: {os.getenv('AI_PROVIDER', 'anthropic')}")
    return _provider


@app.get("/health")
def health():
    return {"status": "ok", "provider": os.getenv("AI_PROVIDER", "anthropic")}


@app.post("/extract")
async def extract_cfdi(
    pdf: UploadFile = File(...),
    xml: Optional[UploadFile] = File(default=None),
):
    """
    Extrae datos del CFDI.
    Prioridad: si viene XML se parsea directo en el backend de Node.
    Este endpoint solo se llama cuando Node no pudo parsear el XML.
    """
    pdf_bytes = await pdf.read()
    pdf_text = _extract_text(pdf_bytes)

    try:
        result = provider().extract_cfdi(pdf_bytes, pdf_text)
        result = _coerce(result)
        return JSONResponse(content=result)
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=422, detail=f"La IA no devolvió JSON válido: {e}")
    except Exception as e:
        logger.error(f"Error en extracción: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/provider/switch")
def switch_provider(body: dict):
    """Permite cambiar el proveedor en caliente sin reiniciar (útil para comparar)."""
    global _provider
    new_provider = body.get("provider", "").lower()
    os.environ["AI_PROVIDER"] = new_provider
    _provider = None  # forzar re-init
    return {"ok": True, "provider": new_provider}


def _extract_text(pdf_bytes: bytes) -> str:
    try:
        with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
            return "\n".join(p.extract_text() or "" for p in pdf.pages)
    except Exception:
        return ""


def _coerce(data: dict) -> dict:
    """Normaliza tipos para evitar errores de serialización."""
    numeric = ["subtotal", "descuento", "iva_trasladado", "retencion_isr",
               "retencion_iva", "total", "tipo_cambio"]
    for f in numeric:
        try:
            data[f] = float(data.get(f) or 0)
        except (TypeError, ValueError):
            data[f] = 0.0
    return data
