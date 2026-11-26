
import json
import logging
import math
import os
import re
from urllib.parse import quote_plus
from datetime import date, datetime, timedelta
from typing import Any, Literal
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException
from openai import OpenAI, RateLimitError
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import AIDietPlan, Meal, Profile, User

load_dotenv()
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/ai", tags=["AI Planner"])

INDIA_TIMEZONE = ZoneInfo("Asia/Kolkata")
PLAN_DAYS = 7
MEAL_TYPES = ("Breakfast", "Lunch", "Dinner", "Snack")

GENERIC_NAMES = {
    "breakfast", "lunch", "dinner", "snack", "snacks",
    "meal", "meal name", "food", "dish", "item",
}


class DietPlanRequest(BaseModel):
    # The application now creates seven-day plans only.
    days: int = Field(default=7, ge=7, le=7)
    food_preference: Literal["vegetarian", "non_vegetarian"] = "vegetarian"


def get_local_today() -> date:
    return datetime.now(INDIA_TIMEZONE).date()


def parse_json_response(content: str) -> dict[str, Any]:
    cleaned = content.strip()

    if cleaned.startswith("```"):
        cleaned = re.sub(
            r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE
        )
        cleaned = re.sub(r"\s*```$", "", cleaned)

    start = cleaned.find("{")
    end = cleaned.rfind("}")

    if start < 0 or end <= start:
        raise ValueError("AI response did not contain a complete JSON object.")

    parsed = json.loads(cleaned[start:end + 1])

    if not isinstance(parsed, dict):
        raise ValueError("AI response must be a JSON object.")

    return parsed


def make_youtube_recipe_url(meal_name: str) -> str:
    """Create a dish-specific YouTube recipe search URL."""
    query = quote_plus(f"{meal_name} recipe cooking")
    return f"https://www.youtube.com/results?search_query={query}"


NON_VEGETARIAN_INGREDIENTS = {
    "chicken", "mutton", "lamb", "beef", "pork", "fish", "prawn",
    "prawns", "shrimp", "crab", "lobster", "squid", "octopus",
    "tuna", "salmon", "sardine", "anchovy", "bacon", "ham",
    "sausage", "turkey", "duck", "quail", "egg", "eggs",
}


def contains_non_vegetarian_ingredient(text: str) -> bool:
    lowered = text.lower()
    return any(
        re.search(rf"\b{re.escape(item)}\b", lowered)
        for item in NON_VEGETARIAN_INGREDIENTS
    )


def valid_number(value: Any, field_name: str) -> float:
    if isinstance(value, bool):
        raise ValueError(f"{field_name} must be a number.")

    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{field_name} must be a number.")

    if not math.isfinite(number) or number < 0:
        raise ValueError(f"{field_name} must be a finite non-negative number.")

    return number


def calculate_daily_targets(profile: Profile) -> dict[str, float]:
    """
    Estimate adult daily nutrition targets using Mifflin-St Jeor.

    This is a general planning estimate, not a clinical prescription.
    """

    if not profile.age or profile.age < 18:
        raise HTTPException(
            status_code=400,
            detail=(
                "Personalized adult calorie targets are not calculated for "
                "users under 18. Please seek guidance from a qualified "
                "healthcare professional."
            ),
        )

    if (
        not profile.height or profile.height <= 0
        or not profile.weight or profile.weight <= 0
    ):
        raise HTTPException(
            status_code=400,
            detail="Please add your height and weight to your profile first.",
        )

    gender = (profile.gender or "").strip().lower()

    if gender in {"male", "man", "m"}:
        gender_constant = 5
    elif gender in {"female", "woman", "f"}:
        gender_constant = -161
    else:
        raise HTTPException(
            status_code=400,
            detail=(
                "Please select a supported gender in your profile "
                "to calculate your calorie estimate."
            ),
        )

    weight = float(profile.weight)
    height = float(profile.height)
    age = int(profile.age)

    bmr = (10 * weight) + (6.25 * height) - (5 * age) + gender_constant

    activity = (profile.fitness_level or profile.activity_type or "").lower()

    if any(word in activity for word in ("advanced", "very active", "high")):
        activity_factor = 1.725
    elif any(word in activity for word in ("intermediate", "moderate", "medium")):
        activity_factor = 1.55
    elif any(word in activity for word in ("beginner", "light", "low")):
        activity_factor = 1.375
    else:
        activity_factor = 1.2

    maintenance_calories = bmr * activity_factor

    goal = (profile.fitness_goal or "").lower()

    if any(word in goal for word in ("lose", "loss", "weight loss", "fat loss")):
        calorie_target = maintenance_calories - 300
    elif any(word in goal for word in ("gain", "muscle", "bulk")):
        calorie_target = maintenance_calories + 200
    else:
        calorie_target = maintenance_calories

    # Avoid extreme estimates from this general-purpose calculation.
    calorie_target = max(1200, calorie_target)
    calorie_target = round(calorie_target)

    protein_target = round(min(weight * 1.6, weight * 2.0), 1)
    fat_target = round((calorie_target * 0.27) / 9, 1)

    remaining_calories = (
        calorie_target - (protein_target * 4) - (fat_target * 9)
    )
    carbs_target = round(max(0, remaining_calories / 4), 1)

    return {
        "calories": float(calorie_target),
        "protein": protein_target,
        "carbs": carbs_target,
        "fats": fat_target,
    }


def get_bmi(profile: Profile) -> tuple[float | None, str]:
    if not profile.height or not profile.weight or profile.height <= 0:
        return None, "Unavailable"

    height_m = float(profile.height) / 100
    bmi = round(float(profile.weight) / (height_m ** 2), 1)

    if not profile.age or profile.age < 18:
        return bmi, "Adult BMI categories not applied"

    if bmi < 18.5:
        category = "Below adult reference range"
    elif bmi < 25:
        category = "Within adult reference range"
    elif bmi < 30:
        category = "Above adult reference range"
    else:
        category = "High adult BMI range"

    return bmi, category


def get_consumed_nutrition(
    db: Session,
    user_id: int,
    meal_date: date,
) -> dict[str, float]:
    result = (
        db.query(
            func.coalesce(func.sum(Meal.calories), 0),
            func.coalesce(func.sum(Meal.protein), 0),
            func.coalesce(func.sum(Meal.carbs), 0),
            func.coalesce(func.sum(Meal.fats), 0),
        )
        .filter(
            Meal.user_id == user_id,
            Meal.meal_date == meal_date,
        )
        .first()
    )

    return {
        "calories": round(float(result[0]), 1),
        "protein": round(float(result[1]), 1),
        "carbs": round(float(result[2]), 1),
        "fats": round(float(result[3]), 1),
    }


def calculate_remaining(
    targets: dict[str, float],
    consumed: dict[str, float],
) -> dict[str, float]:
    return {
        key: round(max(0, targets[key] - consumed[key]), 1)
        for key in ("calories", "protein", "carbs", "fats")
    }


def validate_and_normalize_plan(
    plan: dict[str, Any],
    targets: dict[str, float],
    food_preference: str,
) -> dict[str, Any]:
    days = plan.get("days")

    if not isinstance(days, list) or len(days) != PLAN_DAYS:
        raise ValueError("AI must return exactly seven days.")

    normalized_days = []
    used_names: set[str] = set()

    for day_index, day in enumerate(days, start=1):
        if not isinstance(day, dict):
            raise ValueError(f"Day {day_index} must be an object.")

        meals = day.get("meals")

        if not isinstance(meals, list):
            raise ValueError(f"Day {day_index} is missing its meals.")

        meals_by_type = {}

        for meal in meals:
            if not isinstance(meal, dict):
                raise ValueError(f"Day {day_index} contains an invalid meal.")

            raw_type = str(meal.get("type", "")).strip().lower()

            aliases = {
                "breakfast": "Breakfast",
                "lunch": "Lunch",
                "dinner": "Dinner",
                "snack": "Snack",
                "snacks": "Snack",
            }

            meal_type = aliases.get(raw_type)

            if not meal_type or meal_type in meals_by_type:
                raise ValueError(
                    f"Day {day_index} contains an invalid or duplicate meal type."
                )

            name = str(meal.get("name", "")).strip()

            if (
                not name
                or name.lower() in GENERIC_NAMES
                or name.lower() == meal_type.lower()
            ):
                raise ValueError(
                    f"Day {day_index} has an invalid food name for {meal_type}."
                )

            dietary_type = str(meal.get("dietary_type", "")).strip().lower()
            if dietary_type not in {"vegetarian", "non_vegetarian"}:
                raise ValueError(
                    f"Day {day_index} meal '{name}' needs dietary_type."
                )

            description_text = str(meal.get("description", ""))
            contains_non_veg = contains_non_vegetarian_ingredient(
                f"{name} {description_text}"
            )

            if food_preference == "vegetarian" and (
                dietary_type != "vegetarian" or contains_non_veg
            ):
                raise ValueError(
                    f"Vegetarian plan contains a non-vegetarian meal: {name}."
                )

            if dietary_type == "vegetarian" and contains_non_veg:
                raise ValueError(
                    f"Meal '{name}' is labelled vegetarian but contains "
                    "a non-vegetarian ingredient."
                )

            normalized_meal = {
                "name": name,
                "type": meal_type,
                "dietary_type": dietary_type,
                "calories": valid_number(meal.get("calories"), "calories"),
                "protein": valid_number(meal.get("protein"), "protein"),
                "carbs": valid_number(meal.get("carbs"), "carbs"),
                "fats": valid_number(meal.get("fats"), "fats"),
                "youtube_url": make_youtube_recipe_url(name),
            }

            description = meal.get("description")

            if isinstance(description, str) and description.strip():
                normalized_meal["description"] = description.strip()

            meals_by_type[meal_type] = normalized_meal

        if set(meals_by_type) != set(MEAL_TYPES):
            raise ValueError(
                f"Day {day_index} must contain Breakfast, Lunch, Dinner and Snack."
            )

        ordered_meals = [
            meals_by_type[meal_type] for meal_type in MEAL_TYPES
        ]

        # Require varied dishes throughout the seven-day plan.
        for meal in ordered_meals:
            normalized_name = meal["name"].lower()

            if normalized_name in used_names:
                raise ValueError(
                    "The seven-day plan contains repeated dish names."
                )

            used_names.add(normalized_name)

        total_calories = round(
            sum(meal["calories"] for meal in ordered_meals), 1
        )
        total_protein = round(
            sum(meal["protein"] for meal in ordered_meals), 1
        )
        total_carbs = round(
            sum(meal["carbs"] for meal in ordered_meals), 1
        )
        total_fats = round(
            sum(meal["fats"] for meal in ordered_meals), 1
        )

        # Allow an 8% calorie estimation tolerance.
        tolerance = targets["calories"] * 0.08

        if abs(total_calories - targets["calories"]) > tolerance:
            raise ValueError(
                f"Day {day_index} calories do not match the daily target."
            )

        normalized_days.append({
            "day": day_index,
            "meals": ordered_meals,
            "total_calories": total_calories,
            "total_protein": total_protein,
            "total_carbs": total_carbs,
            "total_fats": total_fats,
            "daily_targets": targets,
        })

    recommendations = plan.get("recommendations", [])
    health_notes = plan.get("health_notes", [])

    if not isinstance(recommendations, list) or not all(
        isinstance(item, str) and item.strip()
        for item in recommendations
    ):
        raise ValueError("Recommendations must be non-empty strings.")

    if not isinstance(health_notes, list) or not all(
        isinstance(item, str) and item.strip()
        for item in health_notes
    ):
        raise ValueError("Health notes must be non-empty strings.")

    return {
        "days": normalized_days,
        "recommendations": [item.strip() for item in recommendations],
        "health_notes": [item.strip() for item in health_notes],
        "food_preference": food_preference,
    }


def has_real_dish_names(plan: dict[str, Any]) -> bool:
    days = plan.get("days")

    if not isinstance(days, list) or not days:
        return False

    for day in days:
        meals = day.get("meals", []) if isinstance(day, dict) else []

        if not isinstance(meals, list):
            return False

        for meal in meals:
            if not isinstance(meal, dict):
                return False

            name = str(meal.get("name", "")).strip().lower()
            meal_type = str(meal.get("type", "")).strip().lower()

            if not name or name in GENERIC_NAMES or name == meal_type:
                return False

    return True


def build_plan_response(
    saved_plan: AIDietPlan,
    already_active: bool,
    consumed: dict[str, float] | None = None,
) -> dict[str, Any]:
    today = get_local_today()
    targets = {
        "calories": saved_plan.daily_calorie_target,
        "protein": saved_plan.daily_protein_target,
        "carbs": saved_plan.daily_carbs_target,
        "fats": saved_plan.daily_fats_target,
    }

    consumed = consumed or {
        "calories": 0.0,
        "protein": 0.0,
        "carbs": 0.0,
        "fats": 0.0,
    }

    return {
        "success": True,
        "already_active": already_active,
        # A generated plan remains a draft until the user saves its meals
        # to the Diet Tracker. The seven-day dates alone do not lock it.
        "locked": bool(saved_plan.plan_data.get("is_committed", False)),
        "start_date": saved_plan.start_date.isoformat(),
        "end_date": saved_plan.end_date.isoformat(),
        "next_generation_date": (
            saved_plan.end_date + timedelta(days=1)
        ).isoformat(),
        "daily_targets": targets,
        "consumed_today": consumed,
        "remaining_today": calculate_remaining(targets, consumed),
        "profile_used": saved_plan.profile_snapshot,
        "food_preference": saved_plan.profile_snapshot.get(
            "food_preference", "vegetarian"
        ),
        "plan": saved_plan.plan_data,
    }


@router.get("/diet-recommendations")
def get_personalized_recipe_recommendations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Recommend recipes using the authenticated user's profile and recent meal log.
    Recipe nutrition values are estimates; YouTube links are dish-specific searches.
    """
    profile = (
        db.query(Profile)
        .filter(Profile.user_id == current_user.id)
        .first()
    )
    if not profile:
        raise HTTPException(
            status_code=404,
            detail="Please complete your profile before requesting recipe recommendations.",
        )

    today = get_local_today()
    history_start = today - timedelta(days=30)
    recent_meals = (
        db.query(Meal)
        .filter(
            Meal.user_id == current_user.id,
            Meal.meal_date >= history_start,
            Meal.meal_date <= today,
        )
        .order_by(Meal.meal_date.desc(), Meal.created_at.desc())
        .limit(60)
        .all()
    )

    active_plan = (
        db.query(AIDietPlan)
        .filter(
            AIDietPlan.user_id == current_user.id,
            AIDietPlan.start_date <= today,
            AIDietPlan.end_date >= today,
        )
        .first()
    )
    food_preference = (
        active_plan.profile_snapshot.get("food_preference", "vegetarian")
        if active_plan and isinstance(active_plan.profile_snapshot, dict)
        else "vegetarian"
    )
    if food_preference not in {"vegetarian", "non_vegetarian"}:
        food_preference = "vegetarian"

    history = [
        {
            "name": meal.name,
            "type": meal.type,
            "calories": round(float(meal.calories or 0), 1),
            "protein": round(float(meal.protein or 0), 1),
            "carbs": round(float(meal.carbs or 0), 1),
            "fats": round(float(meal.fats or 0), 1),
            "date": meal.meal_date.isoformat(),
        }
        for meal in recent_meals
    ]

    profile_data = {
        "age": profile.age,
        "gender": profile.gender,
        "height_cm": profile.height,
        "weight_kg": profile.weight,
        "fitness_goal": profile.fitness_goal,
        "fitness_level": profile.fitness_level,
        "activity_type": profile.activity_type,
        "diabetes": profile.diabetes or "Not provided",
        "hypertension": profile.hypertension or "Not provided",
    }

    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="Groq API key is not configured.",
        )

    prompt = f"""
Create exactly 3 personalized recipe recommendations for this user.
Use the profile and actual recent meal log to personalize choices.
Avoid recommending dishes that duplicate the recent meal log when practical.
Offer variety in ingredients and meal types.

USER PROFILE:
{json.dumps(profile_data, ensure_ascii=False)}

FOOD PREFERENCE:
{food_preference}

RECENT MEAL HISTORY (last 30 days):
{json.dumps(history, ensure_ascii=False)}

Rules:
- If preference is vegetarian, all recipes must be vegetarian and contain no meat,
  poultry, fish, seafood or eggs. Set dietary_type to "vegetarian".
- If preference is non_vegetarian, a mix of vegetarian and non_vegetarian recipes
  is allowed. Set dietary_type accurately.
- Consider the user's fitness goal and activity level.
- For diabetes, favour balanced carbohydrate portions and fibre-rich ingredients.
- For hypertension, favour lower-sodium ingredients and cooking methods.
- Do not provide disease-treatment or medication advice.
- Provide realistic estimated calories, protein, carbs and fats per serving.
- Include a concise preparation description.
- Return JSON only, in this format:
{{
  "recommendations": [
    {{
      "name": "Specific recipe name",
      "type": "Breakfast",
      "dietary_type": "vegetarian",
      "description": "Short preparation and personalization note",
      "calories": 350,
      "protein": 18,
      "carbs": 42,
      "fats": 11
    }}
  ]
}}
"""

    try:
        client = OpenAI(
            api_key=api_key,
            base_url="https://api.groq.com/openai/v1",
        )
        system_message = (
            "You are a responsible recipe recommendation assistant. "
            "Return exactly one syntactically valid JSON object and no markdown. "
            "Use double quotes for every key and string value. Do not add trailing commas. "
            "Follow the food preference exactly."
        )

        # Some model responses occasionally contain malformed JSON. Retry once
        # with stricter formatting instructions instead of failing the endpoint.
        result = None
        last_parse_error = None
        for attempt in range(2):
            retry_prompt = prompt
            if attempt == 1:
                retry_prompt += "\nIMPORTANT: Your previous output was invalid JSON. " \
                    "Regenerate the complete response carefully. Return one valid JSON object, " \
                    "with double-quoted keys and strings, no comments, and no trailing commas."

            try:
                response = client.chat.completions.create(
                    model="openai/gpt-oss-20b",
                    messages=[
                        {"role": "system", "content": system_message},
                        {"role": "user", "content": retry_prompt},
                    ],
                    temperature=0.2 if attempt == 1 else 0.4,
                    max_completion_tokens=1400,
                )
            except RateLimitError as rate_error:
                logger.warning(
                    "Groq rate limit reached for recipe suggestions; "
                    "using curated fallback recipes: %s",
                    rate_error,
                )
                result = {"recommendations": []}
                break

            content = response.choices[0].message.content
            if not content:
                last_parse_error = ValueError(
                    "AI returned an empty recommendation response."
                )
                continue

            try:
                result = parse_json_response(content)
                break
            except (json.JSONDecodeError, ValueError) as parse_error:
                last_parse_error = parse_error
                logger.warning(
                    "AI recipe response was not valid JSON (attempt %s/2): %s",
                    attempt + 1,
                    parse_error,
                )

        if result is None:
            raise ValueError(
                "AI could not produce valid recipe JSON after two attempts. "
                "Please retry in a moment."
            ) from last_parse_error
        raw_recipes = result.get("recommendations")
        if not isinstance(raw_recipes, list):
            raw_recipes = []

        recommendations = []

        def normalize_dietary_type(value: Any, recipe_text: str) -> str:
            label = str(value or "").strip().lower().replace("-", "_").replace(" ", "_")
            if label in {"vegetarian", "veg", "vegan", "plant_based"}:
                return "vegetarian"
            if label in {"non_vegetarian", "nonveg", "non_veg", "nonvegetarian"}:
                return "non_vegetarian"
            # Infer from ingredients when the model uses an unexpected label.
            return (
                "non_vegetarian"
                if contains_non_vegetarian_ingredient(recipe_text)
                else "vegetarian"
            )

        for recipe in raw_recipes:
            if not isinstance(recipe, dict):
                continue
            name = str(recipe.get("name", "")).strip()
            description = str(recipe.get("description", "")).strip()
            if not name:
                continue

            recipe_text = f"{name} {description}"
            dietary_type = normalize_dietary_type(
                recipe.get("dietary_type"), recipe_text
            )

            # Enforce vegetarian preference using ingredient checks, even if
            # the model incorrectly labels a meat/fish/egg dish as vegetarian.
            has_animal_ingredient = contains_non_vegetarian_ingredient(recipe_text)
            if food_preference == "vegetarian" and has_animal_ingredient:
                continue
            if has_animal_ingredient:
                dietary_type = "non_vegetarian"
            elif dietary_type != "vegetarian":
                # Avoid misclassifying a recipe as non-vegetarian when its
                # name/description contains no identifiable animal ingredient.
                dietary_type = "vegetarian"

            try:
                nutrition = {
                    "calories": valid_number(recipe.get("calories"), "calories"),
                    "protein": valid_number(recipe.get("protein"), "protein"),
                    "carbs": valid_number(recipe.get("carbs"), "carbs"),
                    "fats": valid_number(recipe.get("fats"), "fats"),
                }
            except ValueError:
                logger.warning("Skipping recipe with invalid nutrition values: %s", name)
                continue

            recommendations.append({
                "name": name,
                "type": str(recipe.get("type", "Meal")).strip() or "Meal",
                "dietary_type": dietary_type,
                "description": description or "A balanced recipe selected for your profile.",
                **nutrition,
                "youtube_url": make_youtube_recipe_url(name),
            })

        # Keep the recipe section usable even when Groq returns fewer than
        # three valid recipes or uses inconsistent dietary labels. These
        # curated fallbacks are used only to fill missing recommendations.
        vegetarian_fallbacks = [
            {
                "name": "Moong Dal Chilla with Mint Chutney",
                "type": "Breakfast",
                "dietary_type": "vegetarian",
                "description": "Prepare protein-rich moong dal pancakes with spinach and mint chutney; use minimal oil.",
                "calories": 290, "protein": 18, "carbs": 38, "fats": 7,
            },
            {
                "name": "Paneer and Vegetable Millet Bowl",
                "type": "Lunch",
                "dietary_type": "vegetarian",
                "description": "Combine grilled paneer, mixed vegetables and cooked millet for a filling balanced meal.",
                "calories": 420, "protein": 24, "carbs": 48, "fats": 14,
            },
            {
                "name": "Chickpea Sundal Salad",
                "type": "Snack",
                "dietary_type": "vegetarian",
                "description": "Toss boiled chickpeas with cucumber, tomato, lemon and a light tempering.",
                "calories": 230, "protein": 11, "carbs": 34, "fats": 6,
            },
            {
                "name": "Tofu and Broccoli Stir-Fry",
                "type": "Dinner",
                "dietary_type": "vegetarian",
                "description": "Stir-fry tofu, broccoli and bell peppers with ginger, garlic and a modest amount of oil.",
                "calories": 360, "protein": 25, "carbs": 25, "fats": 16,
            },
            {
                "name": "Curd and Oats Savoury Bowl",
                "type": "Breakfast",
                "dietary_type": "vegetarian",
                "description": "Mix plain curd with oats, cucumber and roasted seeds for a quick savoury bowl.",
                "calories": 310, "protein": 16, "carbs": 39, "fats": 10,
            },
        ]
        non_vegetarian_fallbacks = [
            {
                "name": "Grilled Chicken with Brown Rice",
                "type": "Lunch",
                "dietary_type": "non_vegetarian",
                "description": "Serve grilled chicken breast with brown rice and steamed vegetables.",
                "calories": 460, "protein": 38, "carbs": 48, "fats": 11,
            },
            {
                "name": "Baked Fish with Vegetable Stir-Fry",
                "type": "Dinner",
                "dietary_type": "non_vegetarian",
                "description": "Bake fish with lemon and herbs, then serve with lightly cooked mixed vegetables.",
                "calories": 390, "protein": 34, "carbs": 22, "fats": 16,
            },
        ]

        fallback_pool = list(vegetarian_fallbacks)
        if food_preference == "non_vegetarian":
            fallback_pool = (
                vegetarian_fallbacks[:3] + non_vegetarian_fallbacks
            )

        existing_names = {item["name"].casefold() for item in recommendations}
        for fallback in fallback_pool:
            if len(recommendations) >= 3:
                break
            if fallback["name"].casefold() in existing_names:
                continue
            fallback = {
                **fallback,
                "youtube_url": make_youtube_recipe_url(fallback["name"]),
            }
            recommendations.append(fallback)
            existing_names.add(fallback["name"].casefold())

        recommendations = recommendations[:3]

        return {
            "success": True,
            "food_preference": food_preference,
            "based_on": {
                "profile": True,
                "meal_history_count": len(history),
                "meal_history_days": 30,
            },
            "recommendations": recommendations,
        }

    except HTTPException:
        raise
    except Exception:
        logger.exception("Personalized recipe recommendation failed")
        raise HTTPException(
            status_code=502,
            detail="Unable to generate personalized recipes. Please try again.",
        )



@router.post("/diet-plan/confirm")
def confirm_diet_plan(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lock the active seven-day plan after its meals are saved to the tracker."""
    today = get_local_today()

    saved_plan = (
        db.query(AIDietPlan)
        .filter(
            AIDietPlan.user_id == current_user.id,
            AIDietPlan.start_date <= today,
            AIDietPlan.end_date >= today,
        )
        .first()
    )

    if not saved_plan:
        raise HTTPException(
            status_code=404,
            detail="There is no active diet plan to confirm.",
        )

    plan_data = dict(saved_plan.plan_data or {})
    plan_data["is_committed"] = True
    saved_plan.plan_data = plan_data
    db.commit()
    db.refresh(saved_plan)

    consumed = get_consumed_nutrition(db, current_user.id, today)
    response = build_plan_response(
        saved_plan,
        already_active=True,
        consumed=consumed,
    )
    response["has_active_plan"] = True
    return response


@router.get("/diet-plan/current")
def get_current_diet_plan(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    today = get_local_today()

    saved_plan = (
        db.query(AIDietPlan)
        .filter(
            AIDietPlan.user_id == current_user.id,
            AIDietPlan.start_date <= today,
            AIDietPlan.end_date >= today,
        )
        .first()
    )

    if not saved_plan:
        return {
            "success": True,
            "has_active_plan": False,
            "locked": False,
            "plan": None,
        }

    consumed = get_consumed_nutrition(db, current_user.id, today)

    response = build_plan_response(
        saved_plan,
        already_active=True,
        consumed=consumed,
    )
    response["has_active_plan"] = True

    return response


@router.post("/diet-plan")
def generate_diet_plan(
    request: DietPlanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    today = get_local_today()

    # Lock the user's database row to prevent simultaneous plan generation.
    db.query(User).filter(
        User.id == current_user.id
    ).with_for_update().first()

    # Return the existing plan while its seven-day period is active.
    saved_plan = (
        db.query(AIDietPlan)
        .filter(
            AIDietPlan.user_id == current_user.id,
            AIDietPlan.start_date <= today,
            AIDietPlan.end_date >= today,
        )
        .first()
    )

    if saved_plan and bool(saved_plan.plan_data.get("is_committed", False)):
        consumed = get_consumed_nutrition(db, current_user.id, today)

        response = build_plan_response(
            saved_plan,
            already_active=True,
            consumed=consumed,
        )

        db.commit()
        return response

    # If a draft already exists with the same preference, reuse it.
    # If the user changed the preference, continue below and regenerate it.
    if saved_plan and (
        saved_plan.profile_snapshot.get("food_preference", "vegetarian")
        == request.food_preference
    ):
        consumed = get_consumed_nutrition(db, current_user.id, today)

        response = build_plan_response(
            saved_plan,
            already_active=True,
            consumed=consumed,
        )
        response["locked"] = False
        db.commit()
        return response

    profile = (
        db.query(Profile)
        .filter(Profile.user_id == current_user.id)
        .first()
    )

    if not profile:
        db.rollback()
        raise HTTPException(
            status_code=404,
            detail="Please complete your profile first.",
        )

    targets = calculate_daily_targets(profile)
    bmi, bmi_category = get_bmi(profile)
    food_preference = request.food_preference

    consumed = get_consumed_nutrition(db, current_user.id, today)
    remaining = calculate_remaining(targets, consumed)

    profile_data = {
        "age": profile.age,
        "gender": profile.gender,
        "height_cm": profile.height,
        "weight_kg": profile.weight,
        "bmi": bmi,
        "bmi_category": bmi_category,
        "fitness_goal": profile.fitness_goal,
        "fitness_level": profile.fitness_level,
        "activity_type": profile.activity_type,
        "diabetes": profile.diabetes or "Not provided",
        "hypertension": profile.hypertension or "Not provided",
        "food_preference": food_preference,
    }

    api_key = os.getenv("GROQ_API_KEY")

    if not api_key:
        db.rollback()
        raise HTTPException(
            status_code=503,
            detail="Groq API key is not configured.",
        )

    prompt = f"""
Create a personalized seven-day meal plan.

STRICT FOOD PREFERENCE:
{food_preference}

If preference is vegetarian:
- Every meal must be vegetarian. Do not use meat, poultry, fish, seafood or eggs.
- Use dal, beans, chickpeas, paneer, tofu, curd, milk, nuts or seeds.
- Set dietary_type to "vegetarian" for every meal.

If preference is non_vegetarian:
- Meals may be vegetarian OR non-vegetarian.
- Include a sensible mix of vegetarian and non-vegetarian meals.
- Set dietary_type to "vegetarian" or "non_vegetarian" accurately.
- Never label a meal vegetarian if it contains meat, fish, seafood or eggs.

USER PROFILE:
{json.dumps(profile_data, ensure_ascii=False)}

DAILY NUTRITION TARGETS:
{json.dumps(targets)}

TODAY'S ACTUAL MEAL CONSUMPTION:
{json.dumps(consumed)}

TODAY'S REMAINING NUTRITION:
{json.dumps(remaining)}

IMPORTANT:
- Create exactly seven days.
- Each day must contain exactly four meals:
  Breakfast, Lunch, Dinner and Snack.
- Each day's four meals together must total approximately
  {targets["calories"]} calories, within 5 percent.
- The backend will reject a day outside an 8 percent calorie tolerance.
- Daily protein target: {targets["protein"]} grams.
- Daily carbohydrate target: {targets["carbs"]} grams.
- Daily fat target: {targets["fats"]} grams.
- Keep daily macro totals reasonably close to these targets.
- Provide realistic portions and plausible nutrition estimates.
- Use specific Indian dishes where appropriate.
- Avoid repeating dish names throughout the seven days.
- Do not use generic meal category names as food names.
- Use the user's fitness goal and activity level.
- For diabetes, suggest balanced carbohydrate portions and fibre-rich foods.
- For hypertension, suggest lower-sodium food choices.
- Do not provide medication or disease-treatment advice.
- Today's recommendations must account for the food already consumed
  and the remaining nutrition shown above.
- Do not suggest that the user eat more than the remaining daily target.
- Food values are estimates, not medical prescriptions.

Return only valid JSON in this format:
{{
  "days": [
    {{
      "day": 1,
      "meals": [
        {{
          "name": "Vegetable poha with curd",
          "type": "Breakfast",
          "calories": 400,
          "protein": 15,
          "carbs": 55,
          "fats": 12,
          "description": "A concise description with a practical portion",
          "dietary_type": "vegetarian"
        }},
        {{
          "name": "Brown rice with dal and vegetables",
          "type": "Lunch",
          "calories": 650,
          "protein": 25,
          "carbs": 85,
          "fats": 18,
          "description": "A concise description with a practical portion",
          "dietary_type": "vegetarian"
        }},
        {{
          "name": "Chapati with paneer bhurji",
          "type": "Dinner",
          "calories": 600,
          "protein": 30,
          "carbs": 65,
          "fats": 20,
          "description": "A concise description with a practical portion",
          "dietary_type": "vegetarian"
        }},
        {{
          "name": "Roasted chana and fruit",
          "type": "Snack",
          "calories": 350,
          "protein": 15,
          "carbs": 45,
          "fats": 10,
          "description": "A concise description with a practical portion",
          "dietary_type": "vegetarian"
        }}
      ]
    }}
  ],
  "recommendations": ["Useful nutrition recommendation"],
  "health_notes": ["Relevant safety note"]
}}

Return exactly seven days, each with all four meal types.
Use realistic food names and nutrition values.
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
                        "You are a responsible nutrition planning assistant. "
                        "Return complete valid JSON only. Follow all daily "
                        "nutrition targets and meal requirements."
                    ),
                },
                {"role": "user", "content": prompt},
            ],
            temperature=0.3,
            max_completion_tokens=12000,
        )

        choice = response.choices[0]
        content = choice.message.content

        if not content:
            raise ValueError("AI returned an empty response.")

        if choice.finish_reason == "length":
            raise ValueError("AI response was cut off.")

        result = parse_json_response(content)

        if not has_real_dish_names(result):
            raise ValueError("AI returned generic or invalid food names.")

        validated_plan = validate_and_normalize_plan(
            result, targets, food_preference
        )

        # Store all seven days in one database record.
        end_date = today + timedelta(days=PLAN_DAYS - 1)

        profile_snapshot = {
            **profile_data,
            "daily_targets": targets,
        }
        # The plan is editable until its meals are added to the tracker.
        validated_plan["is_committed"] = False

        # Reuse the user's previous expired plan record, if one exists.
        existing_record = (
            db.query(AIDietPlan)
            .filter(AIDietPlan.user_id == current_user.id)
            .first()
        )

        if existing_record:
            existing_record.start_date = today
            existing_record.end_date = end_date
            existing_record.plan_data = validated_plan
            existing_record.profile_snapshot = profile_snapshot
            existing_record.daily_calorie_target = targets["calories"]
            existing_record.daily_protein_target = targets["protein"]
            existing_record.daily_carbs_target = targets["carbs"]
            existing_record.daily_fats_target = targets["fats"]
            saved_plan = existing_record
        else:
            saved_plan = AIDietPlan(
                user_id=current_user.id,
                start_date=today,
                end_date=end_date,
                plan_data=validated_plan,
                profile_snapshot=profile_snapshot,
                daily_calorie_target=targets["calories"],
                daily_protein_target=targets["protein"],
                daily_carbs_target=targets["carbs"],
                daily_fats_target=targets["fats"],
            )
            db.add(saved_plan)

        db.commit()
        db.refresh(saved_plan)

        return build_plan_response(
            saved_plan,
            already_active=False,
            consumed=consumed,
        )

    except HTTPException:
        db.rollback()
        raise

    except (ValueError, json.JSONDecodeError) as error:
        db.rollback()
        logger.warning("AI diet plan validation failed: %s", error)

        raise HTTPException(
            status_code=502,
            detail=(
                "The AI returned an incomplete or invalid seven-day plan. "
                "Please try again."
            ),
        )

    except Exception:
        db.rollback()
        logger.exception("AI diet plan generation failed")

        raise HTTPException(
            status_code=502,
            detail="AI diet plan generation failed. Please try again.",
        )
