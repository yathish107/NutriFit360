from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AIWorkoutPlan, User
from app.schemas import (
    AIWorkoutPlanCreate,
    AIWorkoutPlanProgressUpdate,
    AIWorkoutPlanResponse,
)
from app.auth import get_current_user

router = APIRouter(prefix="/api/ai/workout-plans", tags=["Saved AI Workout Plans"])
IST = timezone(timedelta(hours=5, minutes=30))


def local_today() -> date:
    return datetime.now(IST).date()


def current_week_range(today: date | None = None) -> tuple[str, str]:
    current = today or local_today()
    monday = current - timedelta(days=current.weekday())
    return monday.isoformat(), (monday + timedelta(days=6)).isoformat()


def plan_week(plan: AIWorkoutPlan) -> tuple[str | None, str | None]:
    plan_data = plan.plan_data or {}
    lock = plan_data.get("weekly_lock") or {}
    return lock.get("week_start"), lock.get("week_end")


def exercise_day_key(key: str) -> tuple[int, str] | None:
    try:
        day_text, exercise_name = key.split("::", 1)
        day_number = int(day_text)
        if 1 <= day_number <= 7 and exercise_name.strip():
            return day_number, exercise_name
    except (ValueError, AttributeError):
        pass
    return None


@router.post("/", response_model=AIWorkoutPlanResponse)
def save_ai_workout_plan(
    plan_data: AIWorkoutPlanCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    week_start, week_end = current_week_range()
    existing_plans = (
        db.query(AIWorkoutPlan)
        .filter(AIWorkoutPlan.user_id == current_user.id)
        .order_by(AIWorkoutPlan.created_at.desc())
        .all()
    )
    for existing in existing_plans:
        if plan_week(existing)[0] == week_start:
            return existing

    values = plan_data.model_dump()
    submitted_plan = dict(values["plan_data"] or {})
    lock = dict(submitted_plan.get("weekly_lock") or {})
    # The API server uses India-local calendar dates as the source of truth.
    lock["week_start"] = week_start
    lock["week_end"] = week_end
    lock.setdefault("profile_snapshot", {})
    lock.setdefault("profile_changed", False)
    submitted_plan["weekly_lock"] = lock
    values["plan_data"] = submitted_plan

    plan = AIWorkoutPlan(user_id=current_user.id, **values)
    db.add(plan)
    try:
        db.commit()
    except Exception:
        db.rollback()
        refreshed = (
            db.query(AIWorkoutPlan)
            .filter(AIWorkoutPlan.user_id == current_user.id)
            .order_by(AIWorkoutPlan.created_at.desc())
            .all()
        )
        for existing in refreshed:
            if plan_week(existing)[0] == week_start:
                return existing
        raise HTTPException(status_code=500, detail="Could not save the AI workout plan. Please try again.")
    db.refresh(plan)
    return plan


@router.get("/", response_model=list[AIWorkoutPlanResponse])
def get_saved_ai_workout_plans(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(AIWorkoutPlan)
        .filter(AIWorkoutPlan.user_id == current_user.id)
        .order_by(AIWorkoutPlan.created_at.desc())
        .all()
    )


@router.put("/{client_id}/progress", response_model=AIWorkoutPlanResponse)
def update_ai_workout_plan_progress(
    client_id: str,
    progress: AIWorkoutPlanProgressUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    plan = (
        db.query(AIWorkoutPlan)
        .filter(AIWorkoutPlan.user_id == current_user.id, AIWorkoutPlan.client_id == client_id)
        .first()
    )
    if plan is None:
        raise HTTPException(status_code=404, detail="Saved AI workout plan not found")

    current = set(plan.completed_exercises or [])
    requested = set(progress.completed_exercises or [])

    # Completion is permanent: clients may add today's exercises, never remove
    # completed exercises or edit a previous/future day's progress.
    removed = current - requested
    if removed:
        raise HTTPException(status_code=409, detail="Completed exercises are locked and cannot be unchecked.")

    added = requested - current
    if added:
        today = local_today()
        week_start_text, _ = plan_week(plan)
        if not week_start_text:
            raise HTTPException(status_code=409, detail="This plan has no valid weekly schedule.")
        try:
            week_start = date.fromisoformat(week_start_text)
        except ValueError:
            raise HTTPException(status_code=409, detail="This plan has an invalid weekly schedule.")

        if today < week_start or today > week_start + timedelta(days=6):
            raise HTTPException(status_code=403, detail="This plan is read-only outside its scheduled week.")

        today_day_number = today.weekday() + 1
        plan_days = plan_data_days = (plan.plan_data or {}).get("days") or []
        today_plan_day = next(
            (item for item in plan_days if int(item.get("day", 0)) == today_day_number),
            None,
        )
        allowed_names = {
            str(exercise.get("name", "")).strip().casefold()
            for exercise in ((today_plan_day or {}).get("exercises") or [])
        }
        for key in added:
            parsed = exercise_day_key(key)
            if (
                parsed is None
                or parsed[0] != today_day_number
                or parsed[1].strip().casefold() not in allowed_names
            ):
                raise HTTPException(
                    status_code=403,
                    detail="You can mark only an exercise from today's scheduled plan as completed.",
                )

    plan.completed_exercises = sorted(current | requested)
    db.commit()
    db.refresh(plan)
    return plan


@router.delete("/{client_id}")
def delete_ai_workout_plan(
    client_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    plan = (
        db.query(AIWorkoutPlan)
        .filter(AIWorkoutPlan.user_id == current_user.id, AIWorkoutPlan.client_id == client_id)
        .first()
    )
    if plan is None:
        raise HTTPException(status_code=404, detail="Saved AI workout plan not found")
    db.delete(plan)
    db.commit()
    return {"message": "AI workout plan deleted successfully"}
