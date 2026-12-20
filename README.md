# RouteWise Commute

**Student:** Adjei Nana Kwesi
**Roll number:** 10022300198

Getting around Accra shouldn't be a guessing game. RouteWise is a shared-transit route and fare guide for Accra commuters. You can make an account, save your favorite routes, browse routes and fares with filters, and report delays as they happen. There are commuter guides you can bookmark. Admins verify the data and see the analytics, and only admins.

## Repositories

- Frontend source: `frontend/`
- Backend source: `backend/`
- GitHub repository: https://github.com/nk-911/rw
- Both live in the same repository.

## Deployment

The frontend and the API are separate Vercel projects. PostgreSQL is hosted on Render.

Why Vercel and not GitHub Pages? I ran into issues with GitHub Pages, so I hosted on Vercel instead.

- Frontend: `https://rw-frontend-two.vercel.app`
- API: `https://routewise-api.vercel.app`
- On localhost, the frontend talks to the local API at `http://localhost:3000`. Anywhere else, it uses the deployed API. A `routewise_api` value in local storage can override this, but the override is ignored on deployed hosts.
- In the Vercel API project, set `DATABASE_URL` to Render's external database URL. Also set `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
- Set `FRONTEND_URL` in the Vercel API project to the frontend's exact origin: `https://rw-frontend-two.vercel.app`. For multiple origins, separate them with commas. Add `http://localhost:5500` only if you need local frontend development to reach the production API.
- After changing any API environment variable, redeploy the API. It won't pick up the change otherwise.

## Admin login

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the backend environment before starting the server. Use a unique password of at least 16 characters. The configured password is applied to the admin account every time the backend starts.

This is a class project with no real user data, so the credentials stay here for review:

```
ADMIN_EMAIL=admin@routewise.com
ADMIN_PASSWORD=70426a1d03567e760e12eb245255fa1d73339b40411aeb91
```

I wouldn't do this on anything real.

## Feature checklist

- [x] Registration and login
- [x] Home/work area profile and profile editing
- [x] Route browsing and fare/time information
- [x] Smart route search: area suggestions, typo tolerance, natural-language origin and destination, mode filters, and minimum/maximum fare filters
- [x] Sort routes by recommended balance, lowest fare, or fastest travel time
- [x] Interactive Accra map with approximate route corridors and stops (vehicle tracking needs a GPS feed)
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
3. Set `DATABASE_URL`, `JWT_SECRET`, and `ADMIN_PASSWORD` to your own values. `JWT_SECRET` needs at least 32 characters. `ADMIN_PASSWORD` needs at least 16.
4. Run:
   ```bash
   cd backend
   npm install
   npm start
   ```

The API runs at `http://localhost:3000`.

### Frontend

Any static server works:

```bash
cd frontend
npx serve .
```

Open the address it shows you. By default, the frontend expects the API at `http://localhost:3000`.

The map uses Leaflet and OpenStreetMap tiles, so the browser needs an internet connection to load it.

## AI accountability & attribution

| AI tool | How it was used | What I changed or verified |
| --- | --- | --- |
| GitHub Copilot in VS Code | Helped scaffold the HTML, CSS, JavaScript, Express, and PostgreSQL structure. Helped refine route search and the map, build the admin interfaces and API endpoints, and debug reported UI issues. | I found and fixed issues with the search bar filter and with mobile responsiveness. I tested the map, found that it failed, and fixed it after learning from YouTube tutorials. |

### Personal reflection (Adjei Nana Kwesi, 10022300198)

To be honest, the truth about this project is more complicated than "AI built it." Copilot gave me the scaffolding: the Express routes, the PostgreSQL structure, the first pass at the interface. What it couldn't give me was judgment. I found two problems myself and fixed them. The search bar filter wasn't behaving the way it should, and the site didn't hold up on mobile screens. Then I tested the map, and it failed. I didn't have the answer, so I went and learned it. I watched YouTube tutorials until I understood what was wrong, and then I fixed it. I don't claim I wrote every line. I claim I tested it, found what broke, and made it work.