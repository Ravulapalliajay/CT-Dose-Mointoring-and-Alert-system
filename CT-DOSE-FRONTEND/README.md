# CT-DOSE-FRONTEND (Web & Mobile Applications)

Independent frontend project containing the TypeScript React Web Application (`WEB-APP/`) and TypeScript React Native Expo Mobile Application (`MOBILE-APP/`). Both applications connect to the centralized `CT-DOSE-BACKEND` REST API via Axios and JWT authentication without duplicating business logic or database access.

---

## A. Web Application (`WEB-APP/`)

- **Stack**: React 18, Vite, **TypeScript**, Tailwind CSS, Recharts, Axios
- **API Configuration**: `WEB-APP/.env` (`VITE_API_BASE_URL=http://127.0.0.1:8000/api`)

### Independent Execution (Web)

```powershell
cd "c:\Users\hemas\CT Dose\CT-DOSE-FRONTEND\WEB-APP"
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

### Web Tests & Production Build

```powershell
npm test
npm run build
```

---

## B. Mobile Application (`MOBILE-APP/`)

- **Stack**: React Native, Expo, **TypeScript**, React Navigation, Axios, Expo Notifications, Expo SecureStore
- **API Configuration**: `MOBILE-APP/.env` (`EXPO_PUBLIC_API_URL=http://<YOUR_COMPUTER_LAN_IP>:8000/api`)
  - Do **not** use `localhost` for physical devices or production EAS builds (`eas.json`).

### Independent Execution (Mobile)

```powershell
cd "c:\Users\hemas\CT Dose\CT-DOSE-FRONTEND\MOBILE-APP"
npm install
npx expo start
```

### Mobile TypeScript Check

```powershell
npm run typecheck
```

