from abc import ABC, abstractmethod


EXTRACTION_PROMPT = """Analiza este CFDI (factura electrónica mexicana) y extrae los datos en JSON.
Si no encuentras un campo, usa null. Devuelve SOLO el JSON, sin markdown.

Campos requeridos:
{
  "uuid": "folio fiscal UUID",
  "rfc_emisor": "RFC del emisor",
  "nombre_emisor": "nombre del emisor",
  "regimen_fiscal_emisor": "clave régimen SAT del emisor",
  "rfc_receptor": "RFC del receptor",
  "nombre_receptor": "nombre del receptor",
  "uso_cfdi": "clave uso CFDI",
  "fecha_emision": "YYYY-MM-DD",
  "fecha_timbrado": "YYYY-MM-DD HH:MM:SS",
  "serie": "serie del comprobante",
  "folio": "folio del comprobante",
  "subtotal": 0.00,
  "descuento": 0.00,
  "iva_trasladado": 0.00,
  "retencion_isr": 0.00,
  "retencion_iva": 0.00,
  "total": 0.00,
  "moneda": "MXN",
  "tipo_cambio": 1.0,
  "metodo_pago": "PUE o PPD",
  "forma_pago": "clave SAT",
  "tipo_comprobante": "I/E/N/T",
  "descripcion_conceptos": "resumen de conceptos facturados"
}
"""


class AIProvider(ABC):
    @abstractmethod
    def extract_cfdi(self, pdf_bytes: bytes, pdf_text: str) -> dict:
        pass
