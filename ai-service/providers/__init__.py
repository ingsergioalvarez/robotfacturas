import os
import logging

logger = logging.getLogger(__name__)

def get_provider():
    """Retorna la instancia del proveedor configurado en AI_PROVIDER."""
    provider = os.getenv("AI_PROVIDER", "anthropic").lower()

    if provider == "anthropic":
        from .anthropic_provider import AnthropicProvider
        return AnthropicProvider()
    elif provider == "openai":
        from .openai_provider import OpenAIProvider
        return OpenAIProvider()
    elif provider == "gemini":
        from .gemini_provider import GeminiProvider
        return GeminiProvider()
    elif provider == "deepseek":
        from .deepseek_provider import DeepSeekProvider
        return DeepSeekProvider()
    else:
        raise ValueError(f"AI_PROVIDER '{provider}' no reconocido. Opciones: anthropic, openai, gemini, deepseek")
