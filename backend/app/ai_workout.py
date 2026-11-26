import json
import logging
import os
import re
from datetime import date, timedelta
from urllib.parse import quote_plus

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException
from openai import OpenAI
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import AIWorkoutPlan, Profile, User

load_dotenv()
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/ai", tags=["AI Planner"])

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

# Exercise count is based on the user's selected fitness level.
EXERCISE_COUNT_BY_LEVEL = {
    "underweight": 4,
    "normal": 5,
    "overweight": 6,
    "obese": 4,
}

# Structured workout duration is separate from the 90-minute daily activity target.
SESSION_MINUTES_BY_LEVEL = {
    "underweight": 35,
    "normal": 45,
    "overweight": 40,
    "obese": 35,
}


class WorkoutPlanRequest(BaseModel):
    # Kept for compatibility with the existing app.
    days: int = Field(default=6, ge=3, le=6)
    workout_location: str = Field(default="gym", pattern="^(gym|home|both)$")


def youtube_search_url(exercise_name: str) -> str:
    query = quote_plus(f"{exercise_name} proper form exercise tutorial")
    return f"https://www.youtube.com/results?search_query={query}"


def parse_json_response(content: str) -> dict:
    """Parse JSON returned as plain text or inside a Markdown code fence."""
    cleaned = content.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("The AI response did not contain a complete JSON object.")

    parsed = json.loads(cleaned[start : end + 1])
    if not isinstance(parsed, dict):
        raise ValueError("The AI response must be a JSON object.")
    return parsed


def _profile_snapshot(profile: Profile) -> dict:
    height_cm = float(profile.height) if profile.height else None
    weight_kg = float(profile.weight) if profile.weight else None
    bmi = None

    if height_cm and height_cm > 0 and weight_kg and weight_kg > 0:
        height_m = height_cm / 100
        bmi = round(weight_kg / (height_m * height_m), 1)

    return {
        "age": profile.age,
        "gender": profile.gender or "Not provided",
        "height_cm": height_cm,
        "weight_kg": weight_kg,
        "bmi": bmi,
        "fitness_goal": profile.fitness_goal or "General Fitness",
        "fitness_level": profile.fitness_level or "Normal",
        "fitness_type": profile.activity_type or "Overall Fitness",
        "diabetes": profile.diabetes or "No",
        "hypertension": profile.hypertension or "No",
    }


def _normalized_level(snapshot: dict) -> str:
    level = str(snapshot.get("fitness_level") or "Normal").strip().lower()
    return level if level in EXERCISE_COUNT_BY_LEVEL else "normal"


def _exercise_count(snapshot: dict) -> int:
    return EXERCISE_COUNT_BY_LEVEL[_normalized_level(snapshot)]


def _daily_duration_target(snapshot: dict) -> int:
    """The app's overall daily movement/activity target, in minutes."""
    return 90


def _session_duration_limit(snapshot: dict) -> int:
    """Return the personalized structured-workout duration, not the activity target."""
    level = _normalized_level(snapshot)
    limit = SESSION_MINUTES_BY_LEVEL[level]

    age = snapshot.get("age")
    diabetes = str(snapshot.get("diabetes") or "").strip().lower() == "yes"
    hypertension = str(snapshot.get("hypertension") or "").strip().lower() == "yes"

    # Use a more conservative session for younger and older users.
    if isinstance(age, int) and (age < 18 or age >= 65):
        limit = min(limit, 30)

    # Health flags lower the session cap; they do not change the exercise count.
    if diabetes or hypertension:
        limit = min(limit, 35)

    return limit


def _allocate_durations(total_minutes: int, exercise_count: int) -> list[int]:
    """Allocate whole minutes so every exercise is positive and totals exactly."""
    if exercise_count < 1 or total_minutes < exercise_count:
        raise ValueError("Workout duration is too short for the selected exercise count.")

    base, remainder = divmod(total_minutes, exercise_count)
    return [base + (1 if index < remainder else 0) for index in range(exercise_count)]


def _safe_int(value, default: int, minimum: int, maximum: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        parsed = default
    return max(minimum, min(parsed, maximum))


def _week_dates(today: date | None = None) -> tuple[date, date]:
    current = today or date.today()
    monday = current - timedelta(days=current.weekday())
    return monday, monday + timedelta(days=6)


def _validate_and_normalize_plan(
    result: dict,
    snapshot: dict,
    workout_location: str,
    daily_target: int,
    week_start: date,
    week_end: date,
) -> dict:
    """
    Validate the AI exercise choices, then enforce exercise counts and exact
    session durations in application code. The AI cannot cause duration drift.
    """
    training_days = result.get("days")
    if not isinstance(training_days, list) or len(training_days) != 6:
        raise ValueError("The AI must return exactly six training days, Monday to Saturday.")

    expected_count = _exercise_count(snapshot)
    session_minutes = _session_duration_limit(snapshot)
    allocated_minutes = _allocate_durations(session_minutes, expected_count)

    normalized_days = []

    for day_number, day in enumerate(training_days, start=1):
        if not isinstance(day, dict):
            raise ValueError(f"The AI returned an invalid workout for {WEEKDAYS[day_number - 1]}.")

        exercises = day.get("exercises")
        if not isinstance(exercises, list) or len(exercises) != expected_count:
            raise ValueError(
                f"{snapshot.get('fitness_level', 'Normal')} fitness level requires "
                f"exactly {expected_count} exercises per training day. "
                f"The AI returned {len(exercises) if isinstance(exercises, list) else 0}."
            )

        normalized_exercises = []

        for index, exercise in enumerate(exercises):
            if not isinstance(exercise, dict) or not str(exercise.get("name") or "").strip():
                raise ValueError(f"Exercise {index + 1} on {WEEKDAYS[day_number - 1]} is invalid.")

            name = str(exercise["name"]).strip()
            instructions = exercise.get("instructions")
            if not isinstance(instructions, list):
                instructions = []
            instructions = [str(item).strip() for item in instructions if str(item).strip()][:2]
            while len(instructions) < 2:
                instructions.append(
                    "Move slowly and maintain controlled form."
                    if not instructions
                    else "Stop if you feel pain, dizziness or unusual discomfort."
                )

            home_alternative = exercise.get("home_alternative")
            if workout_location in {"gym", "both"} and not home_alternative:
                home_alternative = f"Use a suitable bodyweight variation of {name}."

            normalized_exercises.append(
                {
                    "name": name,
                    "sets": _safe_int(exercise.get("sets"), 2, 1, 5),
                    "reps": str(exercise.get("reps") or "8-12"),
                    "rest_seconds": _safe_int(exercise.get("rest_seconds"), 60, 30, 180),
                    "equipment": str(exercise.get("equipment") or "Bodyweight"),
                    # Do not trust model-provided minutes: allocate exact totals below.
                    "duration_minutes": allocated_minutes[index],
                    "instructions": instructions,
                    "home_alternative": home_alternative if workout_location != "home" else None,
                    "youtube_url": youtube_search_url(name),
                }
            )

        normalized_days.append(
            {
                "day": day_number,
                "weekday": WEEKDAYS[day_number - 1],
                "focus": str(day.get("focus") or "Full body fitness"),
                "duration_minutes": sum(item["duration_minutes"] for item in normalized_exercises),
                "daily_target_minutes": daily_target,
                "session_limit_minutes": session_minutes,
                "exercises": normalized_exercises,
                "is_rest_day": False,
            }
        )

    normalized_days.append(
        {
            "day": 7,
            "weekday": "Sunday",
            "focus": "Rest and recovery",
            "duration_minutes": 0,
            "daily_target_minutes": 0,
            "session_limit_minutes": 0,
            "exercises": [],
            "is_rest_day": True,
        }
    )

    recommendations = result.get("recommendations")
    if not isinstance(recommendations, list):
        recommendations = []

    safety_notes = result.get("safety_notes")
    if not isinstance(safety_notes, list):
        safety_notes = []

    return {
        "goal": str(result.get("goal") or snapshot["fitness_goal"]),
        "level": str(result.get("level") or snapshot["fitness_level"]),
        "fitness_type": snapshot["fitness_type"],
        "location": workout_location,
        "exercise_count_per_day": expected_count,
        "workout_duration_minutes": session_minutes,
        "daily_activity_target_minutes": daily_target,
        "days": normalized_days,
        "recommendations": [str(item) for item in recommendations[:8]],
        "safety_notes": [str(item) for item in safety_notes[:8]],
        "weekly_lock": {
            "week_start": week_start.isoformat(),
            "week_end": week_end.isoformat(),
            "profile_snapshot": snapshot,
            "profile_changed": False,
        },
    }


@router.post("/workout-plan")
def generate_workout_plan(
    request: WorkoutPlanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = (
        db.query(Profile)
        .filter(Profile.user_id == current_user.id)
        .first()
    )
    if profile is None:
        raise HTTPException(
            status_code=404,
            detail="Please complete your profile before generating a workout plan.",
        )

    snapshot = _profile_snapshot(profile)
    daily_target = _daily_duration_target(snapshot)
    week_start, week_end = _week_dates()

    # Return the already-saved plan unchanged for this calendar week.
    saved_plans = (
        db.query(AIWorkoutPlan)
        .filter(AIWorkoutPlan.user_id == current_user.id)
        .order_by(AIWorkoutPlan.created_at.desc())
        .all()
    )

    for saved_plan in saved_plans:
        saved_data = saved_plan.plan_data or {}
        lock_data = saved_data.get("weekly_lock") or {}

        if (
            lock_data.get("week_start") == week_start.isoformat()
            and lock_data.get("week_end") == week_end.isoformat()
        ):
            saved_snapshot = lock_data.get("profile_snapshot") or {}
            profile_changed = saved_snapshot != snapshot
            existing_plan = dict(saved_data)
            existing_lock = dict(lock_data)
            existing_lock["profile_changed"] = profile_changed
            existing_plan["weekly_lock"] = existing_lock

            return {
                "success": True,
                "already_locked": True,
                "profile_changed": profile_changed,
                "profile_used": saved_snapshot,
                "current_profile": snapshot,
                "daily_duration_target": daily_target,
                "plan": existing_plan,
            }

    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="Groq API key is not configured.")

    mode_instructions = {
        "gym": "Use realistic gym machines, cables, dumbbells and barbells.",
        "home": "Use bodyweight and realistic home equipment only.",
        "both": "Use gym exercises and provide a practical home alternative for every exercise.",
    }[request.workout_location]

    exercise_count = _exercise_count(snapshot)
    session_minutes = _session_duration_limit(snapshot)

    prompt = f"""
Create a safe, individualized SIX-DAY workout plan for Monday to Saturday.
Sunday is always a full rest day and must NOT be included in the generated days list.

USER PROFILE: {json.dumps(snapshot)}
TRAINING MODE: {request.workout_location}
DAILY ACTIVITY TARGET: {daily_target} minutes (overall movement, not strenuous exercise)
STRUCTURED WORKOUT DURATION PER TRAINING DAY: {session_minutes} minutes
EXACT EXERCISES REQUIRED PER TRAINING DAY: {exercise_count}
{mode_instructions}

PERSONALIZATION:
- Personalize the exercise choices using the COMBINATION of fitness_level, fitness_goal,
  fitness_type, age, gender, height, weight and BMI. BMI is supporting context only.
- Weight Loss: suitable resistance work plus manageable conditioning.
- Weight Gain: progressive resistance, appropriate volume and recovery.
- Muscle Building: resistance exercises covering suitable muscle groups.
- General Fitness: balanced movement patterns and whole-body conditioning.
- Muscular Fitness: emphasize resistance training.
- Cardio Fitness: emphasize low-impact conditioning alongside strength.
- Flexibility: include safe mobility and controlled flexibility exercises.
- Overall Fitness: balance strength, mobility and conditioning.
- Underweight: conservative strength-focused choices; exactly 4 exercises.
- Normal: balanced choices; exactly 5 exercises.
- Overweight: joint-friendly choices and manageable conditioning; exactly 6 exercises.
- Obese: low-impact, accessible choices with gradual progression; exactly 4 exercises.
- Vary muscle groups and avoid hard training of the same muscles on consecutive days.
- Consider age and health conditions when choosing variations and intensity.
- For diabetes, include sensible warm-up/cool-down and glucose-safety reminders without
  giving medical or medication advice.
- For hypertension, avoid maximal effort, straining and breath-holding.
- Under 18: no maximal lifts or aggressive loading; recommend qualified supervision.
- Do not diagnose or prescribe treatment.

STRUCTURE:
- Return exactly six days in Monday-to-Saturday order.
- Return EXACTLY {exercise_count} exercises on EVERY training day. Do not return fewer or more.
- Include a distinct exercise name, sets, reps, rest_seconds, equipment and exactly two
  short form instructions for every exercise.
- Include home_alternative for gym/both mode; use null for home mode.
- duration_minutes may be set to 1 for every exercise; the server will allocate the exact
  {session_minutes}-minute total evenly and correct the final values.
- Do not use walking, dancing or yoga as the main workout.
- Do not invent YouTube URLs; the server creates search links.
- Return concise strings and valid JSON only.

Return this JSON shape:
{{
  "goal": "profile goal",
  "level": "profile fitness level",
  "days": [
    {{
      "day": 1,
      "focus": "Upper body",
      "exercises": [
        {{
          "name": "Incline push-up",
          "sets": 2,
          "reps": "8-10",
          "rest_seconds": 60,
          "equipment": "Bench",
          "duration_minutes": 1,
          "instructions": ["Keep your body aligned.", "Move with control."],
          "home_alternative": null
        }}
      ]
    }}
  ],
  "recommendations": ["Progress gradually and prioritize good form."],
  "safety_notes": ["Stop if you experience chest pain, dizziness or unusual breathlessness."]
}}
The days array must contain six days. Each day's exercises array must contain exactly
{exercise_count} exercises.
"""

    try:
        client = OpenAI(
            api_key=api_key,
            base_url="https://api.groq.com/openai/v1",
        )
        response = client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You create individualized, conservative and safe exercise plans. "
                        "Return valid JSON only and follow every requested exercise count."
                    ),
                },
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            max_completion_tokens=6000,
        )

        choice = response.choices[0]
        content = choice.message.content
        if not content:
            raise ValueError("Groq returned an empty response.")
        if choice.finish_reason == "length":
            raise ValueError("The AI response was cut off. Please try again.")

        result = parse_json_response(content)
        plan = _validate_and_normalize_plan(
            result=result,
            snapshot=snapshot,
            workout_location=request.workout_location,
            daily_target=daily_target,
            week_start=week_start,
            week_end=week_end,
        )

        return {
            "success": True,
            "already_locked": False,
            "profile_changed": False,
            "profile_used": snapshot,
            "daily_duration_target": daily_target,
            "plan": plan,
        }

    except HTTPException:
        raise
    except Exception as error:
        logger.exception("AI workout plan generation failed")
        detail = (
            str(error)
            if isinstance(error, ValueError)
            else "AI workout generation failed. Check the backend terminal and try again."
        )
        raise HTTPException(status_code=502, detail=detail)
