import base64
import json
import os
import anthropic
from .base import AIProvider, EXTRACTION_PROMPT


class AnthropicProvider(AIProvider):
    def __init__(self):
        self.client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])
        self.model = os.getenv("ANTHROPIC_MODEL", "claude-opus-4-7")

    def extract_cfdi(self, pdf_bytes: bytes, pdf_text: str) -> dict:
        pdf_b64 = base64.standard_b64encode(pdf_bytes).decode()
        response = self.client.messages.create(
            model=self.model,
            max_tokens=1024,
            messages=[{
                "role": "user",
                "content": [
                    {
                        "type": "document",
                        "source": {"type": "base64", "media_type": "application/pdf", "data": pdf_b64},
                    },
                    {"type": "text", "text": EXTRACTION_PROMPT},
                ],
            }],
        )
        return json.loads(response.content[0].text)
