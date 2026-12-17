"""Pydantic schemas for authentication, tokens, and RBAC user management."""

from datetime import datetime
import re

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.security import UserRole


def _validate_strong_password(password: str) -> str:
    if not re.search(r"[A-Z]", password) or not re.search(r"[a-z]", password) or not re.search(r"\d", password):
        raise ValueError(
            "Password must contain at least one uppercase letter, one lowercase letter, and one digit."
        )
    return password


class UserRegisterRequest(BaseModel):
    """Public self-registration payload (always provisioned as lowest-privilege operator)."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=150)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return _validate_strong_password(v)


class AdminCreateUserRequest(BaseModel):
    """Admin-only user creation payload allowing explicit role assignment."""

    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=150)
    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole = UserRole.OPERATOR

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return _validate_strong_password(v)


class LoginRequest(BaseModel):
    """JSON login credentials."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserRoleUpdateRequest(BaseModel):
    """Admin payload to update a user's RBAC role."""

    role: UserRole


class UserStatusUpdateRequest(BaseModel):
    """Admin payload to activate or deactivate a user account."""

    is_active: bool


class UserResponse(BaseModel):
    """Public user representation (never exposes hashed_password)."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    email: EmailStr
    full_name: str
    role: UserRole
    is_active: bool
    created_at: datetime
    updated_at: datetime


class TokenResponse(BaseModel):
    """JWT access token response."""

    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user: UserResponse
