# Installation, Configuration & Deployment Guide

## 1. Prerequisites

- **Python**: 3.11+ (verified on Python 3.14)
- **Node.js**: 20+ & npm 10+
- **PostgreSQL**: 15+ (for production / full PostgreSQL local deployment; SQLite dev mode is available via `USE_SQLITE=True` in `.env`)
- **Expo CLI / EAS CLI** (for mobile builds): `npm install -g eas-cli`

---

## 2. Backend Setup (Django + PostgreSQL)

```bash
cd ct-dose-monitoring-system/backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

### PostgreSQL Configuration (`backend/.env`)

For PostgreSQL, set:

```env
USE_SQLITE=False
DB_NAME=ct_dose_db
DB_USER=ct_dose_user
DB_PASSWORD=your-strong-db-password
DB_HOST=localhost
DB_PORT=5432
```

Run migrations and seed demo data:

```bash
python manage.py migrate
python manage.py seed_demo_data
python manage.py runserver 0.0.0.0:8000
```

> Or start PostgreSQL + Backend + Web together using Docker Compose from `ct-dose-monitoring-system/`:
> `docker compose up --build`

---

## 3. Web Application Setup (React + Vite)

```bash
cd ct-dose-monitoring-system/web-app
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`.

### Production Web Build

```bash
npm run build
```

Serve `web-app/dist/` behind Nginx or CDN over HTTPS, routing unknown paths to `index.html` and proxying `/api/` to Gunicorn.

---

## 4. Mobile Application Setup (React Native + Expo)

```bash
cd ct-dose-monitoring-system/mobile-app
cp .env.example .env
npm install
```

Set `EXPO_PUBLIC_API_URL` in `mobile-app/.env` to your machine's LAN IP (never `localhost` for physical devices or production):

```env
EXPO_PUBLIC_API_URL=http://192.168.1.100:8000/api
```

Start Expo:

```bash
npx expo start
```

### Android & iOS Production Builds (Expo EAS)

1. Configure production API URL in `mobile-app/eas.json` (`https://your-domain.com/api`).
2. Authenticate with Expo: `eas login`.
3. Build Android APK/AAB: `eas build --platform android --profile production`.
4. Build iOS IPA: `eas build --platform ios --profile production`.
5. For Expo Push Notifications in production, set `EXPO_PUSH_ACCESS_TOKEN` in `backend/.env` and `EXPO_PUBLIC_EAS_PROJECT_ID` in `mobile-app/.env`.

---

## 5. Production Security, HTTPS & Backup Strategy

- Set `DEBUG=False`, a high-entropy `SECRET_KEY`, strict `ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS` in `backend/.env`.
- Terminate TLS/HTTPS at Nginx/Caddy/Cloud Load Balancer (`SECURE_SSL_REDIRECT=True`, HSTS enabled automatically when `DEBUG=False`).
- **Database Backups**: Schedule daily `pg_dump` backups encrypted at rest:
  ```bash
  pg_dump -U ct_dose_user -h localhost -F c -f backup_$(date +%F).dump ct_dose_db
  ```
- Test restore periodically via `pg_restore -d ct_dose_db backup_YYYY-MM-DD.dump`.

