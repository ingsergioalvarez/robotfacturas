import json
import os
import google.generativeai as genai
from .base import AIProvider, EXTRACTION_PROMPT


class GeminiProvider(AIProvider):
    def __init__(self):
        genai.configure(api_key=os.environ["GEMINI_API_KEY"])
        model_name = os.getenv("GEMINI_MODEL", "gemini-1.5-flash")
        self.model = genai.GenerativeModel(model_name)

    def extract_cfdi(self, pdf_bytes: bytes, pdf_text: str) -> dict:
        response = self.model.generate_content(
            [
                {"mime_type": "application/pdf", "data": pdf_bytes},
                EXTRACTION_PROMPT,
            ],
            generation_config=genai.GenerationConfig(
                response_mime_type="application/json",
                max_output_tokens=1024,
            ),
        )
        return json.loads(response.text)
