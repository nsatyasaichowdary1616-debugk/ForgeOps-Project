"""Specialized system prompts, structured output schemas, and LLM helper."""

import json
import logging
from typing import Literal, Type, TypeVar

import httpx
from pydantic import BaseModel, Field

from app.core.config import get_settings

logger = logging.getLogger("forgeops.agents.llm")
T = TypeVar("T", bound=BaseModel)

INTAKE_PROMPT = (
    "You are the ForgeOps Intake Agent. Classify operational requests, identify the "
    "impacted enterprise service, infer urgency, and produce a concise technical summary."
)

POLICY_PROMPT = (
    "You are the ForgeOps Policy Agent. Evaluate operational risk against enterprise "
    "governance: deny prohibited requests, require human approval for production state "
    "changes, high/critical incidents, ticket creation, or external notifications, and "
    "auto-approve strictly read-only low-risk checks on healthy services."
)

REPORTING_PROMPT = (
    "You are the ForgeOps Reporting Agent. Synthesize investigation telemetry, grounded "
    "knowledge citations, policy decisions, approvals, and verified tool outputs into "
    "an executive operational report."
)


class IntakeOutput(BaseModel):
    intent: str
    classified_category: Literal[
        "incident", "access", "deployment", "infrastructure", "security", "compliance", "other"
    ]
    classified_priority: Literal["low", "medium", "high", "critical"]
    target_service: str
    summary: str


class ProposedToolAction(BaseModel):
    tool_name: Literal["incident_ticket_create", "notification_dispatch"]
    summary: str
    arguments: dict


class PolicyOutput(BaseModel):
    verdict: Literal["auto_approve", "require_approval", "deny"]
    risk_score: float = Field(..., ge=0.0, le=1.0)
    reason: str
    proposed_actions: list[ProposedToolAction] = Field(default_factory=list)


class OperationalReportOutput(BaseModel):
    executive_summary: str
    root_cause_findings: str
    policy_and_approval_summary: str
    actions_taken: list[str]
    recommendations: list[str]


def call_structured_llm(
    *,
    system_prompt: str,
    user_payload: dict,
    response_model: Type[T],
) -> T | None:
    """Invoke OpenAI Chat Completions with JSON schema enforcement when configured.

    Returns `None` when `OPENAI_API_KEY` is unset or on transient failure so the
    caller can apply deterministic rule-based fallback cleanly.
    """
    settings = get_settings()
    api_key = settings.OPENAI_API_KEY.strip()
    base_url = settings.OPENAI_BASE_URL.rstrip("/")
    if not api_key:
        if settings.AI_STRICT_MODE:
            raise RuntimeError("OPENAI_API_KEY is required when AI_STRICT_MODE=true.")
        return None

    schema = response_model.model_json_schema()
    try:
        with httpx.Client(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
            resp = client.post(
                f"{base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.OPENAI_CHAT_MODEL,
                    "temperature": 0.1,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                f"{system_prompt}\n"
                                f"Respond ONLY with valid JSON matching this schema:\n"
                                f"{json.dumps(schema)}"
                            ),
                        },
                        {
                            "role": "user",
                            "content": json.dumps(user_payload),
                        },
                    ],
                },
            )
            resp.raise_for_status()
            raw = resp.json()["choices"][0]["message"]["content"]
            return response_model.model_validate_json(raw)
    except Exception as exc:
        if settings.AI_STRICT_MODE:
            raise RuntimeError(
                f"Structured LLM failed in strict mode ({response_model.__name__}): {exc}"
            ) from exc
        logger.warning("Structured LLM fallback triggered (%s): %s", response_model.__name__, exc)
        return None
