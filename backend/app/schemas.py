
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# --------------------------------------------------
# COMMON CONFIGURATION
# --------------------------------------------------

class ORMBaseSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --------------------------------------------------
# AUTHENTICATION SCHEMAS
# --------------------------------------------------

class UserRegister(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserResponse(ORMBaseSchema):
    id: int
    username: str
    email: EmailStr
    is_active: bool
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse


# --------------------------------------------------
# PROFILE SCHEMAS
# --------------------------------------------------

class ProfileUpdate(BaseModel):
    name: str | None = None
    age: int | None = None
    gender: str | None = None
    height: float | None = None
    weight: float | None = None
    fitness_goal: str | None = None
    fitness_level: str | None = None
    activity_type: str | None = None
    diabetes: str | None = None
    hypertension: str | None = None


class ProfileResponse(ORMBaseSchema):
    id: int
    user_id: int
    name: str | None = None
    age: int | None = None
    gender: str | None = None
    height: float | None = None
    weight: float | None = None
    fitness_goal: str | None = None
    fitness_level: str | None = None
    activity_type: str | None = None
    diabetes: str | None = None
    hypertension: str | None = None
    created_at: datetime
    updated_at: datetime


# --------------------------------------------------
# MEAL SCHEMAS
# --------------------------------------------------

class MealSync(BaseModel):
    client_id: str
    name: str
    type: str
    calories: float = 0
    protein: float = 0
    carbs: float = 0
    fats: float = 0
    meal_date: date


class MealResponse(ORMBaseSchema):
    id: int
    client_id: str
    user_id: int
    name: str
    type: str
    calories: float
    protein: float
    carbs: float
    fats: float
    meal_date: date
    created_at: datetime
    updated_at: datetime


class MealSummary(BaseModel):
    meal_date: date
    total_calories: float
    total_protein: float
    total_carbs: float
    total_fats: float
    meal_count: int


# --------------------------------------------------
# WORKOUT SCHEMAS
# --------------------------------------------------

class WorkoutSync(BaseModel):
    client_id: str
    name: str
    category: str
    duration: float = 0
    calories: float = 0
    workout_date: str
    completed_at: str


class WorkoutResponse(ORMBaseSchema):
    id: int
    client_id: str
    user_id: int
    name: str
    category: str
    duration: float
    calories: float
    workout_date: str
    completed_at: str
    created_at: datetime
    updated_at: datetime


class WorkoutSummary(BaseModel):
    workout_count: int
    total_duration: float
    total_calories: float


# --------------------------------------------------
# PROGRESS SCHEMAS
# --------------------------------------------------

class ProgressDay(BaseModel):
    date: date
    meal_count: int
    calories_consumed: float
    workout_count: int
    exercise_minutes: float
    calories_burned: float


class ProgressSummary(BaseModel):
    start_date: date
    end_date: date
    days: list[ProgressDay]
    total_meals: int
    total_calories_consumed: float
    total_workouts: int
    total_exercise_minutes: float
    total_calories_burned: float


# --------------------------------------------------
# SAVED AI WORKOUT PLAN SCHEMAS
# --------------------------------------------------

class AIWorkoutPlanCreate(BaseModel):
    client_id: str = Field(min_length=1)
    title: str = Field(
        default="My AI Workout Plan",
        min_length=1,
        max_length=200,
    )
    workout_mode: Literal["gym", "home", "both"]
    plan_days: int = Field(ge=1, le=7)
    plan_data: dict[str, Any]
    completed_exercises: list[str] = Field(default_factory=list)


class AIWorkoutPlanProgressUpdate(BaseModel):
    completed_exercises: list[str] = Field(default_factory=list)


class AIWorkoutPlanResponse(ORMBaseSchema):
    id: int
    client_id: str
    user_id: int
    title: str
    workout_mode: str
    plan_days: int
    plan_data: dict[str, Any]
    completed_exercises: list[str]
    created_at: datetime
    updated_at: datetime
