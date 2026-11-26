
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Meal, Workout, User
from app.schemas import ProgressSummary
from app.auth import get_current_user

router = APIRouter(
    prefix="/api/progress",
    tags=["Progress"],
)


@router.get("/summary", response_model=ProgressSummary)
def get_progress_summary(
    start_date: date = Query(...),
    end_date: date = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if start_date > end_date:
        raise HTTPException(
            status_code=400,
            detail="start_date must be before or equal to end_date",
        )

    # Load this user's meals in the requested date range.
    meals = (
        db.query(Meal)
        .filter(
            Meal.user_id == current_user.id,
            Meal.meal_date >= start_date,
            Meal.meal_date <= end_date,
        )
        .all()
    )

    # Load this user's workouts in the requested date range.
    workouts = (
        db.query(Workout)
        .filter(
            Workout.user_id == current_user.id,
            Workout.workout_date >= start_date.isoformat(),
            Workout.workout_date <= end_date.isoformat(),
        )
        .all()
    )

    # Prepare one entry for every date, including dates with no activity.
    daily_data = {}
    current_date = start_date

    while current_date <= end_date:
        daily_data[current_date] = {
            "date": current_date,
            "meal_count": 0,
            "calories_consumed": 0.0,
            "workout_count": 0,
            "exercise_minutes": 0.0,
            "calories_burned": 0.0,
        }
        current_date += timedelta(days=1)

    # Add meal information to each date.
    for meal in meals:
        day = daily_data[meal.meal_date]
        day["meal_count"] += 1
        day["calories_consumed"] += float(meal.calories or 0)

    # Add workout information to each date.
    for workout in workouts:
        workout_day = date.fromisoformat(workout.workout_date)

        if workout_day not in daily_data:
            continue

        day = daily_data[workout_day]
        day["workout_count"] += 1
        day["exercise_minutes"] += float(workout.duration or 0)
        day["calories_burned"] += float(workout.calories or 0)

    days = list(daily_data.values())

    return {
        "start_date": start_date,
        "end_date": end_date,
        "days": days,
        "total_meals": sum(day["meal_count"] for day in days),
        "total_calories_consumed": sum(
            day["calories_consumed"] for day in days
        ),
        "total_workouts": sum(day["workout_count"] for day in days),
        "total_exercise_minutes": sum(
            day["exercise_minutes"] for day in days
        ),
        "total_calories_burned": sum(
            day["calories_burned"] for day in days
        ),
    }
