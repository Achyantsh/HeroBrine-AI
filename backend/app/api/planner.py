"""AI planner routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy.orm import Session

from app.auth.dependencies import get_user_id
from app.database.session import get_db
from app.models.plan import Plan
from app.planner.service import build_plan, save_plan
from app.services.profiles import get_profile

router = APIRouter(prefix="/planner", tags=["Planner"])


class PlanRequest(BaseModel):
    days: int = Field(3, ge=1, le=7)
    start_hour: int = Field(9, ge=0, le=23)
    end_hour: int = Field(21, ge=1, le=24)
    focus: str = Field("", max_length=500)

    @model_validator(mode="after")
    def hours_in_order(self) -> PlanRequest:
        if self.end_hour <= self.start_hour:
            raise ValueError("Your day has to end after it starts.")
        return self


@router.get("")
def get_plan(
    user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
) -> dict[str, Any] | None:
    plan = db.get(Plan, user_id)
    return plan.data if plan else None


@router.post("")
def create_plan(
    payload: PlanRequest, user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
) -> dict[str, Any]:
    try:
        data = build_plan(db, get_profile(db, user_id), **payload.model_dump())
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    save_plan(db, user_id, data)
    return data
