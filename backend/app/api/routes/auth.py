"""Authentication endpoints: registration, login, token issuance, logout, and profile."""

from fastapi import APIRouter, Depends, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.core.security import (
    UserRole,
    get_current_user,
    oauth2_scheme,
    revoke_access_token,
)
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    TokenResponse,
    UserRegisterRequest,
    UserResponse,
)
from app.services import audit_service, auth_service

router = APIRouter(prefix="/auth", tags=["Authentication"])

_auth_rate_limit = rate_limit("auth", lambda s: s.RATE_LIMIT_AUTH_PER_MINUTE)


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a standard operator account",
    dependencies=[Depends(_auth_rate_limit)],
)
def register(
    payload: UserRegisterRequest,
    db: Session = Depends(get_db),
) -> User:
    """Self-register a new user. Public registration always assigns operator role."""
    return auth_service.create_user(
        db,
        email=payload.email,
        full_name=payload.full_name,
        password=payload.password,
        role=UserRole.OPERATOR,
    )


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate with email and password (JSON)",
    dependencies=[Depends(_auth_rate_limit)],
)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Verify credentials and return a bearer JWT access token."""
    settings = get_settings()
    user, token = auth_service.authenticate_user(
        db,
        email=payload.email,
        password=payload.password,
    )
    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=UserResponse.model_validate(user),
    )


@router.post(
    "/token",
    response_model=TokenResponse,
    summary="OAuth2 password flow token endpoint (for OpenAPI Swagger)",
    dependencies=[Depends(_auth_rate_limit)],
)
def login_oauth_form(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Support OAuth2 form-encoded login using email in the username field."""
    settings = get_settings()
    user, token = auth_service.authenticate_user(
        db,
        email=form_data.username,
        password=form_data.password,
    )
    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=UserResponse.model_validate(user),
    )


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    summary="Revoke current JWT access token",
)
def logout(
    token: str = Depends(oauth2_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Invalidate the caller's active JWT immediately."""
    revoke_access_token(db, token=token, user_id=current_user.id)
    audit_service.record_event(
        db,
        event_type="auth.logout",
        resource_type="user",
        resource_id=current_user.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
    )
    return {"status": "logged_out"}


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get authenticated user profile",
)
def read_current_user(current_user: User = Depends(get_current_user)) -> User:
    """Return the currently authenticated user profile."""
    return current_user
