import json
import os
from openai import OpenAI  # DeepSeek es compatible con la API de OpenAI
from .base import AIProvider, EXTRACTION_PROMPT


class DeepSeekProvider(AIProvider):
    """DeepSeek usa API compatible con OpenAI — solo cambia el base_url y el modelo."""

    def __init__(self):
        self.client = OpenAI(
            api_key=os.environ["DEEPSEEK_API_KEY"],
            base_url="https://api.deepseek.com/v1",
        )
        self.model = os.getenv("DEEPSEEK_MODEL", "deepseek-chat")

    def extract_cfdi(self, pdf_bytes: bytes, pdf_text: str) -> dict:
        response = self.client.chat.completions.create(
            model=self.model,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": "Eres experto en CFDI mexicano. Extrae datos fiscales en JSON estricto."},
                {"role": "user", "content": f"{EXTRACTION_PROMPT}\n\nTexto del CFDI:\n{pdf_text[:6000]}"},
            ],
            max_tokens=1024,
        )
        return json.loads(response.choices[0].message.content)
