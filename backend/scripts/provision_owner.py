"""Secure server-side CLI to provision an Owner/Approver or Admin account without hardcoded credentials."""

from __future__ import annotations

import argparse
import getpass
import os
from pathlib import Path
import sys

from pydantic import TypeAdapter, EmailStr, ValidationError
from sqlalchemy.orm import Session

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.database import SessionLocal, init_db
from app.core.security import UserRole
from app.schemas.auth import _validate_strong_password
from app.services import auth_service


def provision_owner_account(
    db: Session,
    *,
    email: str,
    password: str,
    full_name: str,
    role: UserRole = UserRole.APPROVER,
) -> tuple[str, str]:
    """Validate inputs and provision or synchronize a privileged Owner account."""
    if role not in (UserRole.APPROVER, UserRole.ADMIN):
        raise ValueError("Privileged provisioning only supports 'approver' or 'admin' roles.")

    try:
        validated_email = TypeAdapter(EmailStr).validate_python(email.strip())
    except ValidationError as exc:
        raise ValueError("A valid email address is required.") from exc

    cleaned_pw = password.strip()
    if len(cleaned_pw) < 8 or len(cleaned_pw) > 128:
        raise ValueError("Password must be between 8 and 128 characters.")
    _validate_strong_password(cleaned_pw)

    auth_service._ensure_bootstrap_role(
        db,
        email=str(validated_email),
        password=cleaned_pw,
        full_name=full_name.strip() or f"ForgeOps {role.value.title()}",
        role=role,
    )
    return str(validated_email).lower(), role.value


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Securely provision a ForgeOps Owner/Approver or Admin account."
    )
    parser.add_argument("--email", required=True, help="Owner email address")
    parser.add_argument(
        "--role",
        choices=[UserRole.APPROVER.value, UserRole.ADMIN.value],
        default=UserRole.APPROVER.value,
        help="Privileged RBAC role to assign (default: approver)",
    )
    parser.add_argument(
        "--full-name",
        default="ForgeOps Owner",
        help="Display name for new account provisioning",
    )
    parser.add_argument(
        "--password-env",
        default="",
        help="Optional environment variable name holding the password (avoids shell history).",
    )
    args = parser.parse_args(argv)

    if args.password_env:
        raw_password = os.environ.get(args.password_env, "")
        if not raw_password:
            print(
                f"Error: environment variable '{args.password_env}' is empty or unset.",
                file=sys.stderr,
            )
            return 2
    else:
        pw1 = getpass.getpass("Enter strong password (min 8 chars, upper+lower+digit): ")
        pw2 = getpass.getpass("Confirm password: ")
        if pw1 != pw2:
            print("Error: passwords do not match.", file=sys.stderr)
            return 2
        raw_password = pw1

    init_db()
    with SessionLocal() as db:
        try:
            email, assigned_role = provision_owner_account(
                db,
                email=args.email,
                password=raw_password,
                full_name=args.full_name,
                role=UserRole(args.role),
            )
        except ValueError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2

    print(f"Provisioned privileged account: email={email} role={assigned_role}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
