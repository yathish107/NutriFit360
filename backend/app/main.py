
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.database import Base, engine

# Import models so SQLAlchemy registers all database tables.
from app import models

from app.auth import router as auth_router
from app.profile import router as profile_router
from app.meals import router as meals_router
from app.workouts import router as workouts_router
from app.progress import router as progress_router
from app.ai_diet import router as ai_diet_router
from app.ai_workout import router as ai_workout_router
from app.ai_workout_saved import router as ai_workout_saved_router


# Create missing database tables without deleting existing data.
Base.metadata.create_all(bind=engine)


app = FastAPI(
    title="NutriFit360 API",
    description="Backend API for the NutriFit360 fitness application",
    version="1.0.0",
)


# Development CORS configuration.
# Restrict allowed origins before deploying publicly.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Register application routes.
app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(meals_router)
app.include_router(workouts_router)
app.include_router(progress_router)
app.include_router(ai_diet_router)
app.include_router(ai_workout_router)
app.include_router(ai_workout_saved_router)


@app.get("/")
def root():
    return {
        "message": "Welcome to NutriFit360 API",
        "status": "running",
    }


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "application": "NutriFit360",
    }


@app.get("/api/db-check")
def database_check():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))

        return {
            "status": "connected",
            "database": "nutrifit360",
            "message": "PostgreSQL connection successful",
        }

    except Exception as error:
        return {
            "status": "error",
            "message": str(error),
        }
