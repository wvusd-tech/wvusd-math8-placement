# WVUSD 8th-to-High-School Math Placement Portal

A role-based math placement portal for Walnut Valley Unified School District (`@wvusd.org`), consisting of:
- **Backend**: Google Apps Script (`gas/`) managed via `@google/clasp`, connected to the placement Google Sheet (`1IlRtwFUj-zFj6n8Xkb2k6FsbHSSEUb5juG74s4QFau4`).
- **Frontend**: Vite + React + TypeScript + Tailwind CSS (`src/`), configured for GitHub Pages deployment under `wvusd-tech` (`/wvusd-math8-placement/`).

## Setup

### 1. Google Apps Script Backend (`gas/`)
1. Push the Apps Script code using clasp:
   ```bash
   cd gas
   clasp login   # if not already logged in
   clasp push
   ```
2. Open the Apps Script project (`clasp open`) and go to **Project Settings > Script Properties**:
   - `APP_SECRET_TOKEN`: A strong random shared secret matching `VITE_APP_SECRET_TOKEN`.
   - `GOOGLE_CLIENT_ID` *(optional)*: Your Google OAuth 2.0 Web Client ID for strict `aud` verification.
3. Deploy as a **Web App**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone` (authentication is enforced on every request via `APP_SECRET_TOKEN` + verified `@wvusd.org` Google Sign-In ID token + `Sites` tab lookup).
4. Copy the Web App `/exec` URL.

### 2. Frontend (`src/`)
1. Copy `.env.example` to `.env` and fill in:
   - `VITE_GAS_WEBAPP_URL`
   - `VITE_APP_SECRET_TOKEN`
   - `VITE_GOOGLE_CLIENT_ID`
2. Run locally:
   ```bash
   npm install
   npm run dev
   ```
3. Build for production:
   ```bash
   npm run build
   ```

### 3. GitHub Pages Deployment (`wvusd-tech`)
Add the three `VITE_*` values as repository secrets (`Settings > Secrets and variables > Actions`), then push to `main`. The included `.github/workflows/deploy.yml` workflow will build and deploy to GitHub Pages.
