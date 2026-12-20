# RouteWise Commute

RouteWise is a shared-transit route and fare guide for Accra commuters. It supports accounts and profiles, favorite routes, route and fare browsing with filters, live delay reports, commuter education guides with bookmarks, and role-restricted admin verification and analytics.

## Repositories

- Frontend source: `frontend/`
- Backend source: `backend/`
- GitHub repository: https://github.com/nk-911/rw
- Frontend and backend are stored in this repository.

## Deployment

The frontend and API are deployed as separate Vercel projects, with PostgreSQL hosted by Render.

- Frontend: `https://rw-frontend-two.vercel.app`
- API: `https://routewise-api.vercel.app`
- The frontend uses the local API at `http://localhost:3000` on localhost and the deployed API elsewhere. A `routewise_api` value in local storage can override this; local API overrides are ignored on deployed hosts.
- Set `DATABASE_URL` to Render's external database URL in the Vercel API project's environment variables. Also set `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
- Set `FRONTEND_URL` in the Vercel API project to the frontend's exact origin, `https://rw-frontend-two.vercel.app`. Multiple allowed origins can be comma-separated; include `http://localhost:5500` only if local frontend development needs access to the production API.
- Redeploy the API after changing its environment variables.

## Admin login

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the backend environment before starting the server. Use a unique admin password with at least 16 characters. The configured password is applied to the admin account when the backend starts.
ADMIN_EMAIL=admin@routewise.com
ADMIN_PASSWORD=70426a1d03567e760e12eb245255fa1d73339b40411aeb91
## Feature checklist

- [x] Registration and login
- [x] Home/work area profile and profile editing
- [x] Route browsing and fare/time information
- [x] Smart route search with area suggestions, typo tolerance, natural-language origin/destination, mode and minimum/maximum fare filters
- [x] Sort routes by recommended balance, lowest fare, or fastest travel time
- [x] Interactive Accra map with approximate route corridors and stops; vehicle tracking requires a GPS feed
- [x] Route detail view with recent commuter delay updates
- [x] Refreshable RouteWise logo and animated, keyboard-accessible mobile navigation
- [x] Saved favorite routes
- [x] Live delay reports
- [x] Safety and etiquette guides
- [x] Guide search, filtering, and bookmarks
- [x] Admin route approval, editing, inaccurate-entry flagging, and removal
- [x] Admin commuter guide creation, editing, and removal
- [x] Platform analytics

## Run locally

### Backend

1. Install PostgreSQL and create a database named `routewise`.
2. Copy `backend/.env.example` to `backend/.env`.
3. Set `DATABASE_URL`, `JWT_SECRET`, and `ADMIN_PASSWORD` to your own values. `JWT_SECRET` must have at least 32 characters and `ADMIN_PASSWORD` at least 16 characters.
4. Run:
   ```bash
   cd backend
   npm install
   npm start
   ```

The API runs at `http://localhost:3000`.

### Frontend

Use any static server:

```bash
cd frontend
npx serve .
```

Open the displayed local address. The frontend expects the API at `http://localhost:3000` by default.
The map uses Leaflet and OpenStreetMap tiles, so the browser needs an internet connection to load it.

## AI accountability & attribution

| AI tool | How it was used | What I changed or verified |
| --- | --- | --- |
| GitHub Copilot in VS Code | Helped scaffold the HTML, CSS, JavaScript, Express, and PostgreSQL structure; refine route search and the map; implement admin interfaces and API endpoints; and debug reported UI issues. | The student should list the code they personally changed and the checks they personally ran before submission. |

### Personal reflection (complete before submission)

Replace this prompt with 2–3 sentences in your own words: describe a bug or design choice you personally resolved, what you changed, and how you verified the result. Do not claim checks you did not run.
