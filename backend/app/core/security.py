"""Password hashing, JWT issuance/verification, and RBAC dependencies."""

from datetime import datetime, timedelta, timezone
from enum import Enum
from typing import Callable
import uuid

import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db


class UserRole(str, Enum):
    """Enterprise RBAC roles enforced across ForgeOps APIs."""

    ADMIN = "admin"
    APPROVER = "approver"
    OPERATOR = "operator"
    VIEWER = "viewer"


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/token")


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using bcrypt with a fresh salt."""
    password_bytes = plain_password.encode("utf-8")
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password_bytes, salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against its stored bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except ValueError:
        return False


def create_access_token(
    subject: str,
    role: str,
    expires_delta: timedelta | None = None,
) -> str:
    """Create a signed JWT access token."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expire = now + (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    payload = {
        "sub": subject,
        "role": role,
        "type": "access",
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(
        payload,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate authentication credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except JWTError as exc:
        raise credentials_exception from exc

    if payload.get("type") != "access" or not payload.get("sub"):
        raise credentials_exception
    return payload


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
):
    """Resolve authenticated active User from Bearer JWT, checking revocation."""
    from app.models.user import RevokedToken, User

    payload = decode_access_token(token)
    jti = payload.get("jti")
    if jti:
        revoked = db.query(RevokedToken).filter(RevokedToken.jti == jti).first()
        if revoked is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication token has been revoked.",
                headers={"WWW-Authenticate": "Bearer"},
            )

    user_id = payload["sub"]
    user = db.query(User).filter(User.id == user_id).first()
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Inactive or unknown user account.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def revoke_access_token(db: Session, *, token: str, user_id: str) -> None:
    """Persist token JTI in revoked_tokens so logout invalidates the token immediately."""
    from app.models.user import RevokedToken

    payload = decode_access_token(token)
    jti = payload.get("jti")
    exp_ts = payload.get("exp")
    if not jti or not exp_ts:
        return
    if db.query(RevokedToken).filter(RevokedToken.jti == jti).first() is not None:
        return
    db.add(
        RevokedToken(
            jti=jti,
            user_id=user_id,
            expires_at=datetime.fromtimestamp(int(exp_ts), tz=timezone.utc),
        )
    )
    db.commit()


def require_roles(*allowed_roles: UserRole) -> Callable:
    """Dependency factory enforcing server-side RBAC on route handlers."""
    allowed_values = {role.value for role in allowed_roles}

    def _role_checker(current_user=Depends(get_current_user)):
        if current_user.role not in allowed_values:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Insufficient permissions. Required role: "
                    f"{', '.join(sorted(allowed_values))}."
                ),
            )
        return current_user

    return _role_checker
