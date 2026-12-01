# 🥗 NutriFit360 – AI-Powered Nutrition and Fitness Management Application

**NutriFit360** is an AI-powered mobile application designed to help users manage their nutrition and fitness activities in one place. It combines diet management, workout planning, calorie tracking, and AI-generated personalized recommendations to support a healthier lifestyle.

The application uses **Artificial Intelligence and cloud-based technologies** to make nutrition and fitness management more accessible, convenient, and personalized.

---

## 📌 Project Overview

Managing nutrition and fitness often requires using multiple applications for meal tracking, workout planning, and monitoring progress. NutriFit360 aims to bring these functionalities together into a single mobile platform.

Users can manage their daily meals, explore AI-generated diet plans, organize workouts, generate AI-based workout recommendations, and monitor their fitness progress.

## 🎯 Objectives

- Develop an integrated nutrition and fitness management mobile application.
- Provide AI-powered personalized diet recommendations.
- Generate workout plans based on user goals and activity targets.
- Help users manage their daily meals and calorie intake.
- Track workout activities and fitness progress.
- Provide a user-friendly and secure mobile experience.

## ✨ Features

### 🔐 1. User Authentication
- Secure user registration and login.
- JWT-based authentication.
- Secure token storage using Expo SecureStore.

### 🏠 2. Dashboard
- Displays an overview of nutrition and fitness information.
- Shows daily activity and workout summaries.
- Provides quick access to application modules.

### 🥗 3. Diet Management
- Manage daily meal information.
- Monitor calorie intake.
- View diet-related information.

### 🤖 4. AI-Based Diet Planning
- Generate personalized diet recommendations.
- Use Groq AI integration to generate diet plans.
- Support nutrition planning based on user information and goals.

### 💪 5. Workout Management
- Manage workout activities.
- View workout-related information.
- Monitor workout progress.

### 🧠 6. AI-Based Workout Planning
- Generate AI-assisted workout recommendations.
- Provide workout plans based on fitness goals.
- Support activity-based workout planning.

### 📊 7. Progress Tracking
- View fitness progress information.
- Maintain progress history.
- Monitor nutrition and workout-related activities.

### 👤 8. Profile Management
- Manage personal profile information.
- Maintain fitness-related user details.

---

## 🛠️ Technologies Used

| Category | Technology |
|---|---|
| Frontend | React Native |
| Mobile Framework | Expo |
| Programming Language | TypeScript |
| Backend | Python |
| Backend Framework | FastAPI |
| Database | PostgreSQL |
| Database Hosting | Neon |
| AI Integration | Groq API |
| Authentication | JSON Web Token (JWT) |
| Secure Storage | Expo SecureStore |
| API Communication | REST API, JSON |
| Backend Deployment | Render |
| Android Build | EAS Build |
| Version Control | Git and GitHub |
| Code Editor | Visual Studio Code |

---

## 🏗️ System Architecture

NutriFit360 follows a client-server architecture.

```text
          ┌─────────────────────────┐
          │       User              │
          └────────────┬────────────┘
                       │
                       ▼
          ┌─────────────────────────┐
          │   Mobile Application    │
          │ React Native + Expo     │
          │      TypeScript         │
          └────────────┬────────────┘
                       │
                 REST API / JSON
                       │
                       ▼
          ┌─────────────────────────┐
          │     FastAPI Backend     │
          │       (Render)          │
          │                         │
          │ Authentication          │
          │ Business Logic          │
          │ API Processing          │
          └──────┬──────────┬───────┘
                 │          │
                 ▼          ▼
       ┌──────────────┐  ┌──────────────┐
       │ PostgreSQL   │  │   Groq API   │
       │    Neon      │  │ AI Services  │
       └──────────────┘  └──────────────┘
```

### Architecture Components

- **Frontend:** Provides the mobile user interface using React Native, Expo, and TypeScript.
- **Backend:** FastAPI handles API requests, authentication, and application logic.
- **Database:** PostgreSQL stores application and user-related information.
- **AI Service:** Groq API supports AI-generated diet and workout recommendations.
- **Deployment:** The backend is deployed on Render, with the database hosted on Neon.

---

## 🚀 Getting Started

Follow these steps to run the project locally.

### Prerequisites

Install the following tools:

- Node.js and npm
- Python 3.10 or later
- Expo CLI / Expo tooling
- Android Studio (for Android emulator)
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/yathish107/NutriFit360.git
```

### 2. Navigate to the Project Directory

```bash
cd NutriFit360
```

### 3. Frontend Setup

Install the frontend dependencies:

```bash
npm install
```

Start the Expo development server:

```bash
npx expo start
```

To run the application on an Android emulator:

```bash
npx expo run:android
```

### 4. Backend Setup

Navigate to the backend directory:

```bash
cd backend
```

Create a Python virtual environment:

```bash
python -m venv venv
```

Activate the environment on Windows:

```bash
venv\Scripts\activate
```

Install the backend dependencies:

```bash
pip install -r requirements.txt
```

Configure the required environment variables before starting the backend.

Run the FastAPI development server using the project's application entry point. For example, if the entry point is `main.py`:

```bash
uvicorn main:app --reload
```

The local API documentation will be available at:

```text
http://127.0.0.1:8000/docs
```

**Note:** The backend entry-point module and configuration may differ depending on the project structure. Use the actual module name in the Uvicorn command.

---

## 🔑 Environment Configuration

Configure the required environment variables for the backend. Keep API keys, database credentials, and secret keys private.

Example configuration:

```env
DATABASE_URL=your_postgresql_connection_string
GROQ_API_KEY=your_groq_api_key
SECRET_KEY=your_jwt_secret_key
```

Use the actual variable names expected by the backend configuration. Do not commit your `.env` file or expose private credentials on GitHub.

---

## 🌐 Deployment

The NutriFit360 backend is deployed using Render.

**Backend URL:**

https://nutrifit360-backend.onrender.com

**API Documentation:**

https://nutrifit360-backend.onrender.com/docs

**Database:** PostgreSQL hosted on Neon.

---

## 📱 Application Modules

| Module | Description |
|---|---|
| Authentication | User registration and login |
| Dashboard | Overview of nutrition and fitness information |
| Diet | Daily meal and calorie management |
| AI Diet Plan | AI-generated diet recommendations |
| Workout | Workout activity management |
| AI Workout Plan | AI-generated workout recommendations |
| Progress | Fitness progress and history |
| Profile | User profile management |

---

## 🔮 Future Enhancements

The following improvements can be considered for future versions:

- Integration with wearable devices and health platforms.
- Real-time health and activity data synchronization.
- Advanced calorie and nutrition analysis.
- More detailed fitness progress analytics.
- Improved AI recommendations based on user history.
- Push notifications and personalized reminders.
- Additional language support.
- More advanced fitness and nutrition reports.

---

## ⚠️ Disclaimer

NutriFit360 is intended for general fitness and nutrition management. AI-generated recommendations are for informational purposes and should not replace professional medical or nutritional advice.

---

## 👨‍💻 Developer

**Project Name:** NutriFit360  
**Project Type:** AI-Powered Mobile Application  
**Domain:** Artificial Intelligence, Nutrition and Fitness Management  
**Frontend:** React Native + Expo + TypeScript  
**Backend:** Python + FastAPI  
**Database:** PostgreSQL (Neon)

**GitHub Repository:**  
https://github.com/yathish107/NutriFit360

---

## ⭐ Support

If you find this project interesting, consider giving the repository a ⭐ on GitHub!

**NutriFit360 – Your Nutrition. Your Fitness. Your Progress.**
