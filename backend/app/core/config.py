from dotenv import load_dotenv
import os
from pathlib import Path

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

class Settings:
    GROQ_API_KEY: str | None = os.getenv("GROQ_API_KEY")
    MISTRAL_API_KEY: str | None = os.getenv("MISTRAL_API_KEY")
    OPEN_ROUTER_API_KEY: str | None = os.getenv("OPEN_ROUTER_API_KEY")

settings = Settings()