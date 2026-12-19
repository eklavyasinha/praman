from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


class NoteCreateRequest(BaseModel):
    text: str = Field(default="", max_length=140)
    chips: List[str] = Field(default_factory=list, max_length=5)

    @field_validator("text")
    @classmethod
    def trim_text(cls, v: str) -> str:
        return v.strip()


class NoteUpdateRequest(BaseModel):
    text: Optional[str] = Field(default=None, max_length=140)
    chips: Optional[List[str]] = Field(default=None, max_length=5)


class PaymentFlagRequest(BaseModel):
    manual_flag: bool


class SimulatePaymentRequest(BaseModel):
    amount_paise: Optional[int] = Field(default=None, gt=0, le=500000000)
    label: Optional[str] = Field(default=None, max_length=80)


class SettingsUpdateRequest(BaseModel):
    ai_external_consent: Optional[bool] = None
    ai_consent_provider: Optional[str] = Field(default=None, max_length=40)
    language: Optional[Literal["en", "hi"]] = None


class ClassifyCaseRequest(BaseModel):
    route: Literal["ROUTE_A_MHA_NCRP", "ROUTE_B_RBI_DEBIT_HOLD", "UNKNOWN"]
    confirm: bool = True


class AnalyzeCaseRequest(BaseModel):
    use_external_ai: bool = False


class ExtractionReviewRequest(BaseModel):
    document_id: str
    reviewed_fields: Dict[str, str] = Field(default_factory=dict)
    mark_reviewed: bool = True


class MatchActionRequest(BaseModel):
    payment_id: str
    action: Literal["confirm", "reject"]


class CaseUpdateRequest(BaseModel):
    holding_entity: Optional[str] = Field(default=None, max_length=160)
    hold_date: Optional[str] = Field(default=None, max_length=20)
    notice_date: Optional[str] = Field(default=None, max_length=20)
    explanation_submitted_date: Optional[str] = Field(default=None, max_length=20)
    police_reference_date: Optional[str] = Field(default=None, max_length=20)
    grievance_submitted_date: Optional[str] = Field(default=None, max_length=20)
    rbi_early_adopted: Optional[Literal["yes", "no", "unknown"]] = None
    edd_satisfied: Optional[Literal["yes", "no", "unknown"]] = None
    continuation_direction_received: Optional[Literal["yes", "no", "unknown"]] = None
    disputed_amount_paise: Optional[int] = Field(default=None, ge=0, le=500000000)
    notice_reference: Optional[str] = Field(default=None, max_length=120)
    delivery_applicable: Optional[bool] = None
    status: Optional[
        Literal["INTAKE", "REVIEWING", "GATHERING_EVIDENCE", "READY_FOR_REVIEW", "ARCHIVED"]
    ] = None


class ChecklistToggleRequest(BaseModel):
    reviewed: bool


class SampleIntakeRequest(BaseModel):
    sample_id: str
