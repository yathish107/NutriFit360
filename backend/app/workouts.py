from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AIWorkoutPlan, Workout, User
from app.schemas import WorkoutSync, WorkoutResponse, WorkoutSummary
from app.auth import get_current_user

router = APIRouter(prefix="/api/workouts", tags=["Workouts"])
IST = timezone(timedelta(hours=5, minutes=30))


def local_today() -> date:
    return datetime.now(IST).date()


def sync_matching_ai_plan_completion(
    db: Session,
    user_id: int,
    workout_name: str,
    workout_date: date,
) -> None:
    """Mirror a regular workout completion into today's matching AI-plan exercise."""
    monday = workout_date - timedelta(days=workout_date.weekday())
    week_start = monday.isoformat()
    day_number = workout_date.weekday() + 1
    plans = db.query(AIWorkoutPlan).filter(AIWorkoutPlan.user_id == user_id).all()

    for plan in plans:
        plan_data = plan.plan_data or {}
        lock = plan_data.get("weekly_lock") or {}
        if lock.get("week_start") != week_start:
            continue

        day = next(
            (item for item in (plan_data.get("days") or []) if int(item.get("day", 0)) == day_number),
            None,
        )
        if not day:
            continue

        matching_exercise = next(
            (
                exercise for exercise in (day.get("exercises") or [])
                if str(exercise.get("name", "")).strip().casefold() == workout_name.strip().casefold()
            ),
            None,
        )
        if not matching_exercise:
            continue

        completed = list(plan.completed_exercises or [])
        key = f"{day_number}::{matching_exercise['name']}"
        if key not in completed:
            completed.append(key)
            plan.completed_exercises = completed


@router.post("/sync", response_model=WorkoutResponse)
def sync_workout(
    workout_data: WorkoutSync,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        requested_date = date.fromisoformat(workout_data.workout_date)
    except ValueError:
        raise HTTPException(status_code=422, detail="workout_date must use YYYY-MM-DD format.")

    # Prevent backdating or future-dating a completion through a modified client.
    if requested_date != local_today():
        raise HTTPException(
            status_code=403,
            detail="Workouts can be marked completed only on the current local calendar day.",
        )

    normalized_name = workout_data.name.strip().casefold()

    # A workout name can be completed only once per user per calendar day.
    # Check by date + normalized name as well as client_id, so generating a new
    # client_id or tapping twice cannot create a second completion record.
    existing_completion = (
        db.query(Workout)
        .filter(
            Workout.user_id == current_user.id,
            Workout.workout_date == workout_data.workout_date,
            func.lower(Workout.name) == normalized_name,
        )
        .order_by(Workout.created_at.asc())
        .first()
    )
    if existing_completion is not None:
        sync_matching_ai_plan_completion(
            db=db,
            user_id=current_user.id,
            workout_name=existing_completion.name,
            workout_date=requested_date,
        )
        db.commit()
        db.refresh(existing_completion)
        return existing_completion

    workout = (
        db.query(Workout)
        .filter(Workout.user_id == current_user.id, Workout.client_id == workout_data.client_id)
        .first()
    )
    if workout is None:
        workout = Workout(client_id=workout_data.client_id, user_id=current_user.id)
        db.add(workout)

    for field, value in workout_data.model_dump().items():
        setattr(workout, field, value)

    sync_matching_ai_plan_completion(
        db=db,
        user_id=current_user.id,
        workout_name=workout_data.name,
        workout_date=requested_date,
    )
    db.commit()
    db.refresh(workout)
    return workout


@router.get("/", response_model=list[WorkoutResponse])
def get_workouts(
    workout_date: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Workout).filter(Workout.user_id == current_user.id)
    if workout_date:
        query = query.filter(Workout.workout_date == workout_date)
    return query.order_by(Workout.created_at.desc()).all()


@router.put("/{client_id}", response_model=WorkoutResponse)
def update_workout(
    client_id: str,
    workout_data: WorkoutSync,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if client_id != workout_data.client_id:
        raise HTTPException(status_code=400, detail="Workout ID in URL and request body must match")
    try:
        requested_date = date.fromisoformat(workout_data.workout_date)
    except ValueError:
        raise HTTPException(status_code=422, detail="workout_date must use YYYY-MM-DD format.")
    if requested_date != local_today():
        raise HTTPException(status_code=403, detail="Only today's workout record can be updated.")

    workout = (
        db.query(Workout)
        .filter(Workout.user_id == current_user.id, Workout.client_id == client_id)
        .first()
    )
    if workout is None:
        raise HTTPException(status_code=404, detail="Workout not found")
    for field, value in workout_data.model_dump().items():
        setattr(workout, field, value)
    sync_matching_ai_plan_completion(db, current_user.id, workout_data.name, requested_date)
    db.commit()
    db.refresh(workout)
    return workout


@router.delete("/{client_id}")
def delete_workout(
    client_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    workout = (
        db.query(Workout)
        .filter(Workout.user_id == current_user.id, Workout.client_id == client_id)
        .first()
    )
    if workout is None:
        raise HTTPException(status_code=404, detail="Workout not found")
    db.delete(workout)
    db.commit()
    return {"message": "Workout deleted successfully"}


@router.get("/summary", response_model=WorkoutSummary)
def get_workout_summary(
    workout_date: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(
        func.count(Workout.id).label("workout_count"),
        func.coalesce(func.sum(Workout.duration), 0).label("total_duration"),
        func.coalesce(func.sum(Workout.calories), 0).label("total_calories"),
    ).filter(Workout.user_id == current_user.id)
    if workout_date:
        query = query.filter(Workout.workout_date == workout_date)
    result = query.one()
    return {
        "workout_count": result.workout_count,
        "total_duration": result.total_duration,
        "total_calories": result.total_calories,
    }
