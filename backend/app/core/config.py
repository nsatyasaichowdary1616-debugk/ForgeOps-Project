"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import Annotated, List

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    """Centralized typed settings for ForgeOps backend."""

    model_config = SettingsConfigDict(
        env_file=str(_ROOT_ENV) if _ROOT_ENV.exists() else ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    # Application
    APP_NAME: str = "ForgeOps"
    APP_ENV: str = "development"
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = False
    LOG_LEVEL: str = "INFO"
    API_V1_PREFIX: str = "/api/v1"
    CORS_ORIGINS: Annotated[List[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # Database
    DATABASE_URL: str = "sqlite:///./forgeops_dev.db"
    REDIS_URL: str = "redis://localhost:6379/0"

    # Security / JWT / Rate Limiting
    JWT_SECRET_KEY: str = "dev-insecure-secret-change-in-production-32chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_AUTH_PER_MINUTE: int = 15
    RATE_LIMIT_EXECUTION_PER_MINUTE: int = 30

    # Optional bootstrap privileged/demo users (provisioned only when env vars are set)
    BOOTSTRAP_ADMIN_EMAIL: str = ""
    BOOTSTRAP_ADMIN_PASSWORD: str = ""
    BOOTSTRAP_ADMIN_NAME: str = "ForgeOps Platform Admin"
    BOOTSTRAP_APPROVER_EMAIL: str = ""
    BOOTSTRAP_APPROVER_PASSWORD: str = ""
    BOOTSTRAP_APPROVER_NAME: str = "ForgeOps Change Approver"
    BOOTSTRAP_VIEWER_EMAIL: str = ""
    BOOTSTRAP_VIEWER_PASSWORD: str = ""
    BOOTSTRAP_VIEWER_NAME: str = "Recruiter Sandbox Reviewer"

    # AI / Agent Runtime (used in Phase 3+)
    OPENAI_API_KEY: str = ""
    OPENAI_BASE_URL: str = "https://api.openai.com/v1"
    OPENAI_CHAT_MODEL: str = "gpt-4o-mini"
    OPENAI_EMBEDDING_MODEL: str = "text-embedding-3-small"
    AI_STRICT_MODE: bool = False
    LLM_TIMEOUT_SECONDS: int = 30
    MAX_WORKFLOW_STEPS: int = 15
    MAX_AGENT_RETRIES: int = 2

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, value: object) -> str:
        url = str(value).strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg2://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg2://" + url[len("postgresql://") :]
        return url

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> List[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        if isinstance(value, list):
            return [str(origin).strip() for origin in value if str(origin).strip()]
        return ["http://localhost:5173"]

    @property
    def is_production(self) -> bool:
        return self.APP_ENV.lower() in {"prod", "production"}

    def validate_production_security(self) -> None:
        """Fail fast if unsafe defaults are used when APP_ENV=production."""
        if not self.is_production:
            return
        if self.DEBUG:
            raise RuntimeError("DEBUG must be false when APP_ENV=production.")
        if self.JWT_ALGORITHM.upper() not in {"HS256", "HS384", "HS512"}:
            raise RuntimeError(
                f"Unsupported JWT_ALGORITHM '{self.JWT_ALGORITHM}' in production."
            )
        if not self.CORS_ORIGINS or any(origin == "*" for origin in self.CORS_ORIGINS):
            raise RuntimeError(
                "CORS_ORIGINS must specify explicit allowed origins (no '*') in production."
            )
        secret = self.JWT_SECRET_KEY.strip()
        if (
            len(secret) < 32
            or "dev-insecure" in secret
            or "REPLACE_WITH" in secret
        ):
            raise RuntimeError(
                "Unsafe JWT_SECRET_KEY in production. Provide a random secret >= 32 chars."
            )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
