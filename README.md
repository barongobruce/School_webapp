# School Web App

A school management platform made up of four separately deployed services: a student and guardian web app, an admin portal, a Node.js API, and a Python AI tutor.

## Project structure

| Folder | Service | Purpose | Main technology |
| --- | --- | --- | --- |
| `client/` | Client | Student and guardian web app | React, Vite |
| `admin/` | Admin | School administration portal | React, Vite |
| `api/` | School_webapp (API) | REST API, authentication, database access, and school features | Node.js, Express, MongoDB |
| `ai-service/` | AI-Tutor | AI learning and study tools used by the API | Python, FastAPI |

The repository root is not a runnable app; install dependencies and run commands from the relevant service folder.

## Requirements

- Node.js and npm for the client, admin portal, and API
- Python 3.10 or later for the AI-Tutor service
- A MongoDB database for the API
- An OpenRouter API key for AI-Tutor features

## Run locally

### 1. Start the API

In PowerShell:

```powershell
cd "api"
npm ci
```

Create `api/.env` and configure the values the API needs. At minimum, set `PORT`, `MONGO_URI`, `NODE_ENV`, `FRONTEND_URL`, `ADMIN_URL`, and `JWT_SECRET`. Configure the credentials for any enabled integrations, such as Cloudinary, Mailtrap, and Stripe. For AI-Tutor integration, set `AI_TUTOR_SERVICE_URL` and `AI_TUTOR_SERVICE_TOKEN`; the token must match the one configured on the AI-Tutor service.

Start the API:

```powershell
npm start
```

The local frontends expect the API at `http://localhost:5000` by default. The API health endpoint is `http://localhost:5000/api/health`.

### 2. Start the AI-Tutor service

In a second PowerShell window:

```powershell
cd "ai-service"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Set `OPENROUTER_API_KEY` and `AI_TUTOR_SERVICE_TOKEN` in `ai-service/.env`. Use the same `AI_TUTOR_SERVICE_TOKEN` in `api/.env`. The API's `AI_TUTOR_SERVICE_URL` should point to the local tutor service, typically `http://127.0.0.1:8502`.

Start the tutor:

```powershell
uvicorn api_service:app --reload --host 127.0.0.1 --port 8502
```

Its health endpoint is `http://127.0.0.1:8502/health`.

### 3. Start the web apps

In a separate PowerShell window for each app:

```powershell
cd "client"
npm ci
npm run dev
```

```powershell
cd "admin"
npm ci
npm run dev
```

Both apps use `VITE_API_URL` to find the API and default to `http://localhost:5000`. If needed, set `VITE_API_URL` in that app's `.env.local`. The client uses Vite's default development port; the admin app uses port `5174`.

## Build the web apps

From each frontend folder:

```powershell
npm ci
npm run build
```

The production build is written to that app's `dist/` folder.

## Railway production services

The production services are configured separately in the Railway project:

| Railway service | Repository root directory | Public URL |
| --- | --- | --- |
| Admin | `/admin` | [admin.barongoacademy.co.ke](https://admin.barongoacademy.co.ke) |
| Client | `/client` | [www.barongoacademy.co.ke](https://www.barongoacademy.co.ke) |
| School_webapp (API) | `/api` | [schoolwebapp-production.up.railway.app](https://schoolwebapp-production.up.railway.app) |
| AI-Tutor | `/ai-service` | Configured as the tutor backend for the API |

Each service builds from its own root directory. Keep these Railway root-directory settings when changing the project layout. The API needs `AI_TUTOR_SERVICE_URL` and `AI_TUTOR_SERVICE_TOKEN` configured in Railway; the tutor service needs the same token and an `OPENROUTER_API_KEY`. Configure secrets in Railway's service variables, never in committed files.

To upload the current local source from the repository root with the Railway CLI, link the project and explicitly select a service:

```powershell
railway link
railway up --service Admin --environment production
railway up --service Client --environment production
railway up --service School_webapp --environment production
railway up --service AI-Tutor --environment production
```

Review the selected project and environment before deploying. Use the repository root as the upload context so each service's saved Railway root directory selects the correct app.

## Configuration and secrets

- Do not commit `.env`, `.env.local`, API keys, database credentials, JWT secrets, or service tokens.
- The root `.gitignore` excludes environment files and common generated folders.
- The tracked `api/.env.example` documents the AI-Tutor connection settings. Add local secrets to ignored `.env` files and production secrets to Railway variables.
- Set `FRONTEND_URL` and `ADMIN_URL` to the deployed client and admin origins so the API's CORS policy accepts browser requests.

