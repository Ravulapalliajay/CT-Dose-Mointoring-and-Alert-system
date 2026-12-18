# CT-DOSE-BACKEND (Centralized Django REST API & Database)

Centralized backend for the **CT Dose Monitoring and Alert System**, serving both the TypeScript React Web Application and the Expo React Native Mobile Application through a unified REST API and PostgreSQL database.

## Independent Execution

```powershell
cd "c:\Users\hemas\CT Dose\CT-DOSE-BACKEND"
.\.venv\Scripts\Activate.ps1
python manage.py migrate
python manage.py seed_demo_data
python manage.py runserver 0.0.0.0:8000
```

> Binding to `0.0.0.0:8000` allows both the local Web App (`http://127.0.0.1:8000/api/`) and physical Mobile devices on the same Wi-Fi LAN (`http://<YOUR_COMPUTER_LAN_IP>:8000/api/`) to communicate with the same backend.

## PostgreSQL Configuration (`CT-DOSE-BACKEND/.env`)

For PostgreSQL in local or production environments:

```env
USE_SQLITE=False
DB_NAME=ct_dose_db
DB_USER=ct_dose_user
DB_PASSWORD=your-strong-password
DB_HOST=localhost
DB_PORT=5432
```

For quick offline/local demonstration without a running PostgreSQL server, `USE_SQLITE=True` is supported in `.env`.

## API Documentation & Health Check

- **Health Check**: `GET http://127.0.0.1:8000/api/health/`
- **Swagger UI**: `http://127.0.0.1:8000/api/docs/`
- **ReDoc**: `http://127.0.0.1:8000/api/redoc/`

## Automated Tests

```powershell
.\.venv\Scripts\python.exe manage.py test --verbosity=2
```

## Development Demo Accounts

- **Admin (Dev Only)**: `admin@citygeneral.org` / `Admin@CTDose2026!` *(change via `python manage.py changepassword admin@citygeneral.org` before deployment)*
- **Doctor**: `dr.marcus@citygeneral.org` / `Doctor@CT2026!`
- **Radiology Technician**: `tech.alex@citygeneral.org` / `Tech@CT2026!`
- **Viewer**: `viewer@citygeneral.org` / `Viewer@CT2026!`

