"""Application configuration.

This module loads environment-driven settings for the backend service.
"""

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str = Field(
        ..., description="SQLAlchemy database connection URL."
    )
    
    @property
    def SQLALCHEMY_DATABASE_URL(self) -> str:
        database_url = self.DATABASE_URL

        if database_url.startswith("postgres://"):
            return database_url.replace(
                "postgres://",
                "postgresql+psycopg://",
                1,
            )

        if database_url.startswith("postgresql://"):
            return database_url.replace(
                "postgresql://",
                "postgresql+psycopg://",
                1,
            )

        return database_url
    

    APP_ENV: str = Field(
        default="development",
        description="Application environment name.",
    )

    DEBUG: bool = Field(
        default=False,
        description="Enable debug mode locally.",
    )

    GEMINI_API_KEY: str = Field(
        ...,
        description="Google Gemini API key.",
    )

    GEMINI_MODEL: str = Field(
        default="gemini-2.5-flash",
        description="Default Gemini model.",
    )
    HEROBRINE_INTERNAL_API_KEY: str = Field(
        default="",
        description="Shared secret; also derives the key that encrypts account tokens.",
    )

    FRONTEND_URL: str = Field(
        default="http://localhost:3000",
        description="Public frontend URL: OAuth redirects and links in Discord messages.",
    )

    WORKER_ENABLED: bool = Field(
        default=False,
        description="Run reminders and syncs here. Only the deployed server should.",
    )

    # Each feature stays hidden until its keys are set.
    DISCORD_BOT_TOKEN: str = ""
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    SLACK_CLIENT_ID: str = ""
    SLACK_CLIENT_SECRET: str = ""

    TESSERACT_CMD: str = Field(
    default="tesseract",
    description="Path or command for the Tesseract OCR executable.",
    )


# Singleton settings object used across the backend.
settings = Settings()