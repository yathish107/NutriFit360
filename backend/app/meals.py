
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Meal, User
from app.schemas import MealSync, MealResponse, MealSummary
from app.auth import get_current_user

router = APIRouter(
    prefix="/api/meals",
    tags=["Meals"],
)


# Get all meals for a particular date
@router.get("/", response_model=list[MealResponse])
def get_meals(
    meal_date: date = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(Meal)
        .filter(
            Meal.user_id == current_user.id,
            Meal.meal_date == meal_date,
        )
        .order_by(Meal.created_at)
        .all()
    )


# Add a meal or synchronize an existing frontend meal
@router.post("/sync", response_model=MealResponse)
def sync_meal(
    meal_data: MealSync,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    meal = (
        db.query(Meal)
        .filter(
            Meal.user_id == current_user.id,
            Meal.client_id == meal_data.client_id,
        )
        .first()
    )

    if meal is None:
        meal = Meal(
            client_id=meal_data.client_id,
            user_id=current_user.id,
        )
        db.add(meal)

    for field, value in meal_data.model_dump().items():
        setattr(meal, field, value)

    db.commit()
    db.refresh(meal)

    return meal


# Update an existing meal
@router.put("/{client_id}", response_model=MealResponse)
def update_meal(
    client_id: str,
    meal_data: MealSync,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if client_id != meal_data.client_id:
        raise HTTPException(
            status_code=400,
            detail="Meal ID in URL and request body must match",
        )

    meal = (
        db.query(Meal)
        .filter(
            Meal.user_id == current_user.id,
            Meal.client_id == client_id,
        )
        .first()
    )

    if meal is None:
        raise HTTPException(status_code=404, detail="Meal not found")

    for field, value in meal_data.model_dump().items():
        setattr(meal, field, value)

    db.commit()
    db.refresh(meal)

    return meal


# Delete an existing meal
@router.delete("/{client_id}")
def delete_meal(
    client_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    meal = (
        db.query(Meal)
        .filter(
            Meal.user_id == current_user.id,
            Meal.client_id == client_id,
        )
        .first()
    )

    if meal is None:
        raise HTTPException(status_code=404, detail="Meal not found")

    db.delete(meal)
    db.commit()

    return {"message": "Meal deleted successfully"}


# Calculate daily nutrition totals
@router.get("/summary", response_model=MealSummary)
def get_meal_summary(
    meal_date: date = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = (
        db.query(
            func.coalesce(func.sum(Meal.calories), 0).label("total_calories"),
            func.coalesce(func.sum(Meal.protein), 0).label("total_protein"),
            func.coalesce(func.sum(Meal.carbs), 0).label("total_carbs"),
            func.coalesce(func.sum(Meal.fats), 0).label("total_fats"),
            func.count(Meal.id).label("meal_count"),
        )
        .filter(
            Meal.user_id == current_user.id,
            Meal.meal_date == meal_date,
        )
        .one()
    )

    return {
        "meal_date": meal_date,
        "total_calories": result.total_calories,
        "total_protein": result.total_protein,
        "total_carbs": result.total_carbs,
        "total_fats": result.total_fats,
        "meal_count": result.meal_count,
    }
