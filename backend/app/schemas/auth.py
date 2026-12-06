"""Pydantic schemas for authentication, tokens, and RBAC user management."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.security import UserRole


class UserRegisterRequest(BaseModel):
    """Public self-registration payload (always provisioned as lowest-privilege operator/viewer)."""

    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=150)
    password: str = Field(..., min_length=8, max_length=128)


class AdminCreateUserRequest(BaseModel):
    """Admin-only user creation payload allowing explicit role assignment."""

    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=150)
    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole = UserRole.OPERATOR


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
