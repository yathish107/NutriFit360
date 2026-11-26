
from sqlalchemy import (
    Column, Integer, String, Boolean, Float, DateTime, ForeignKey,
    UniqueConstraint, Date, JSON
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, nullable=False, index=True)
    username = Column(String, nullable=False)
    hashed_password = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    profile = relationship(
        "Profile",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan"
    )


class Profile(Base):
    __tablename__ = "profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False
    )

    name = Column(String)
    age = Column(Integer)
    gender = Column(String)
    height = Column(Float)
    weight = Column(Float)
    fitness_goal = Column(String)
    fitness_level = Column(String)
    activity_type = Column(String)
    diabetes = Column(String, nullable=True)
    hypertension = Column(String, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now()
    )

    user = relationship("User", back_populates="profile")


class Meal(Base):
    __tablename__ = "meals"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(String, nullable=False)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    name = Column(String, nullable=False)
    type = Column(String, nullable=False)
    calories = Column(Float, default=0)
    protein = Column(Float, default=0)
    carbs = Column(Float, default=0)
    fats = Column(Float, default=0)
    meal_date = Column(Date, nullable=False, index=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    __table_args__ = (
        UniqueConstraint("user_id", "client_id", name="uq_meal_user_client"),
    )


class Workout(Base):
    __tablename__ = "workouts"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(String, nullable=False)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    name = Column(String, nullable=False)
    category = Column(String, nullable=False)
    duration = Column(Float, default=0)
    calories = Column(Float, default=0)
    workout_date = Column(String, nullable=False)
    completed_at = Column(String, nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    __table_args__ = (
        UniqueConstraint("user_id", "client_id", name="uq_workout_user_client"),
    )


class AIWorkoutPlan(Base):
    __tablename__ = "ai_workout_plans"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(String, nullable=False)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    title = Column(String, nullable=False, default="My AI Workout Plan")
    workout_mode = Column(String, nullable=False)
    plan_days = Column(Integer, nullable=False)
    plan_data = Column(JSON, nullable=False)
    completed_exercises = Column(JSON, nullable=False, default=list)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "client_id",
            name="uq_ai_workout_plan_user_client",
        ),
    )


class AIDietPlan(Base):
    """
    Stores one active seven-day AI diet plan per user.

    The existing plan remains stored until its seven-day period expires.
    A new plan can replace it only after the end date.
    """

    __tablename__ = "ai_diet_plans"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )

    # First and last calendar dates covered by the plan.
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False, index=True)

    # Complete seven-day AI-generated meal plan.
    plan_data = Column(JSON, nullable=False)

    # Profile details used when the plan was generated.
    profile_snapshot = Column(JSON, nullable=False)

    # Personalized daily nutrition targets.
    daily_calorie_target = Column(Float, nullable=False)
    daily_protein_target = Column(Float, nullable=False)
    daily_carbs_target = Column(Float, nullable=False)
    daily_fats_target = Column(Float, nullable=False)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
