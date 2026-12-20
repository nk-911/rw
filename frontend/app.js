const isLocalHost = ["localhost", "127.0.0.1"].includes(location.hostname);
const configuredApi = localStorage.getItem("routewise_api");
const configuredApiIsLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configuredApi || "");
const API = configuredApi && (isLocalHost || !configuredApiIsLocal)
  ? configuredApi
  : isLocalHost
    ? "http://localhost:3000"
    : "https://routewise-api.vercel.app";
const state = {
  view: "home",
  token: localStorage.getItem("routewise_token"),
  user: JSON.parse(localStorage.getItem("routewise_user") || "null"),
  routes: [],
  allRoutes: [],
  guides: [],
  analytics: null,
  analyticsLoading: false,
  analyticsError: null
};

const seedRoutes = [
  { id: 1, origin: "Circle", destination: "Legon", transit_mode: "Tro-tro", fare: "5.50", travel_time: 48, peak_note: "Heavy queues before 8:00 AM", status: "approved" },
  { id: 2, origin: "Kaneshie", destination: "Osu", transit_mode: "Shared Taxi", fare: "18.00", travel_time: 35, peak_note: "Delays around Korle Bu", status: "approved" },
  { id: 3, origin: "Madina", destination: "Tema", transit_mode: "Bus", fare: "12.00", travel_time: 75, peak_note: "Accra-Tema motorway congestion", status: "approved" }
];
const seedGuides = [
  { id: 1, title: "Board safely", category: "Safety", content: "Wait in a well-lit area, allow passengers to alight, and keep your exit clear." },
  { id: 2, title: "Protect belongings", category: "Safety", content: "Keep bags closed and within sight. Avoid displaying valuables near open windows." },
  { id: 3, title: "Know your fare", category: "Etiquette", content: "Confirm the fare before boarding and keep small change ready when possible." },
  { id: 4, title: "First-time rider guide", category: "Tips", content: "Ask the driver or mate to confirm the stop and watch for common landmarks." }
];

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const response = await fetch(`${API}/api${path}`, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Request failed");
  }
  return response.status === 204 ? null : response.json();
}

function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function nav() {
  return window.RouteWiseNavigation.render(state.view, state.user);
}

function routeCard(route) {
  return `
    <article class="card route-card">
      <div class="route-top">
        <div><h3>${escapeHtml(route.origin)} <span aria-hidden="true">→</span> ${escapeHtml(route.destination)}</h3></div>
        <span class="badge">${escapeHtml(route.transit_mode)}</span>
      </div>
      <div class="route-meta">
        <div class="stat"><small>Typical fare</small><strong>GH₵ ${Number(route.fare).toFixed(2)}</strong></div>
        <div class="stat"><small>Travel time</small><strong>${route.travel_time || "--"} min</strong></div>
      </div>
      <div class="notice">${escapeHtml(route.peak_note || "No peak-hour note submitted.")}</div>
      <div class="card-actions" style="margin-top:14px">
        <button class="mini" data-save="${route.id}">Save</button>
        <button class="mini" data-details="${route.id}">Route details</button>
        <button class="mini filled" data-delay="${route.id}">Delay</button>
      </div>
    </article>`;
}

function normalizeText(value) {
  return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

function editDistance(left, right) {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return previous[right.length];
}

function closeMatch(left, right) {
  if (editDistance(left, right) <= 1) return true;
  if (left.length !== right.length) return false;
  let firstMismatch = -1;
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) {
      if (firstMismatch === -1) firstMismatch = index;
      else if (index === firstMismatch + 1 &&
        left[firstMismatch] === right[index] && left[index] === right[firstMismatch] &&
        left.slice(index + 1) === right.slice(index + 1)) return true;
      else return false;
    }
  }
  return false;
}

function areaMatches(actual, wanted) {
  const area = normalizeText(actual);
  const query = normalizeText(wanted);
  if (!query || area.includes(query) || query.includes(area)) return true;
  return query.length >= 5 && closeMatch(area, query);
}

function parseSearchIntent(query) {
  let text = normalizeText(query)
    .replace(/^(find|show|get|search for)\s+(me\s+)?(a\s+)?(route|routes|trip|trips)?\s*/i, "")
    .replace(/^(how do i get|route)\s+from\s+/i, "");
  const intent = { origin: "", destination: "", mode: "", maxFare: null, sort: "" };
  const fareMatch = text.match(/(?:under|below|less than|max(?:imum)?|up to)\s*(?:gh₵|ghc|₵)?\s*(\d+(?:\.\d+)?)/i);
  if (fareMatch) {
    intent.maxFare = Number(fareMatch[1]);
    text = text.replace(fareMatch[0], " ");
  }
  const modeMatch = text.match(/\b(tro[\s-]?tro|trotro|shared taxi|taxi|bus)\b/i);
  if (modeMatch) {
    const mode = modeMatch[1].replace(/[\s-]/g, "");
    intent.mode = mode === "taxi" ? "Shared Taxi" : mode === "bus" ? "Bus" : "Tro-tro";
    text = text.replace(modeMatch[0], " ");
  }
  if (/\b(cheap|cheapest|cheaper|affordable|lowest fare|low cost)\b/i.test(text)) intent.sort = "cheapest";
  if (/\b(fastest|quickest|shortest|least time)\b/i.test(text)) intent.sort = "fastest";
  text = text.replace(/\b(cheap|cheapest|cheaper|affordable|lowest fare|low cost|fastest|quickest|shortest|least time|route|routes|trip|trips|please|cedis|cedi)\b/gi, " ").replace(/\s+/g, " ").trim();
  const between = text.match(/^(?:from\s+)?(.+?)\s+(?:to|->)\s+(.+)$/i);
  if (between) {
    intent.origin = between[1].trim();
    intent.destination = between[2].trim();
    text = "";
  } else {
    const destinationOnly = text.match(/^to\s+(.+)$/i);
    const originOnly = text.match(/^from\s+(.+)$/i);
    if (destinationOnly) {
      intent.destination = destinationOnly[1].trim();
      text = "";
    } else if (originOnly) {
      intent.origin = originOnly[1].trim();
      text = "";
    }
  }
  intent.keywords = text.split(/\s+/).filter(Boolean);
  return intent;
}

function updateSuggestions(query) {
  const suggestions = document.getElementById("searchSuggestions");
  if (!suggestions) return;
  const value = normalizeText(query);
  const routes = state.allRoutes.length ? state.allRoutes : state.routes;
  const choices = new Set();
  routes.forEach(route => {
    choices.add(`${route.origin} to ${route.destination}`);
    choices.add(route.origin);
    choices.add(route.destination);
  });
  const matches = [...choices]
    .filter(choice => {
      const normalizedChoice = normalizeText(choice);
      return !value || normalizedChoice.includes(value) || value.includes(normalizedChoice) ||
        (value.length >= 4 && normalizedChoice.split(/\s+/).some(word => closeMatch(word, value)));
    })
    .slice(0, 6);
  if (!matches.length) {
    suggestions.hidden = true;
    suggestions.innerHTML = "";
    return;
  }
  suggestions.innerHTML = matches.map(choice => `<button type="button" data-suggestion="${escapeHtml(choice)}">${escapeHtml(choice)}<span>Search route</span></button>`).join("");
  suggestions.hidden = false;
  suggestions.querySelectorAll("[data-suggestion]").forEach(button => {
    button.addEventListener("mousedown", event => event.preventDefault());
    button.addEventListener("click", () => {
      const input = document.getElementById("routeQuery");
      input.value = button.dataset.suggestion;
      suggestions.hidden = true;
      applyRouteSearch();
      document.getElementById("routeMap")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });
}

function applyRouteSearch() {
  const form = document.getElementById("searchForm");
  if (!form) return;
  const data = Object.fromEntries(new FormData(form));
  const intent = parseSearchIntent(data.query);
  const requestedMode = data.mode || intent.mode;
  const minFare = data.minFare ? Number(data.minFare) : null;
  const maxFare = data.maxFare ? Number(data.maxFare) : intent.maxFare;
  const minFareInput = form.querySelector('[name="minFare"]');
  minFareInput.setCustomValidity("");
  if (minFare !== null && maxFare !== null && minFare > maxFare) {
    minFareInput.setCustomValidity("Minimum fare must not exceed maximum fare.");
    minFareInput.reportValidity();
    return;
  }
  let results = (state.allRoutes.length ? state.allRoutes : state.routes).filter(route => {
    const origin = route.origin || "";
    const destination = route.destination || "";
    const mode = route.transit_mode || route.mode || "";
    if (intent.origin && !areaMatches(origin, intent.origin)) return false;
    if (intent.destination && !areaMatches(destination, intent.destination)) return false;
    if (requestedMode && normalizeText(mode) !== normalizeText(requestedMode)) return false;
    if (minFare !== null && Number(route.fare) < minFare) return false;
    if (maxFare !== null && Number(route.fare) > maxFare) return false;
    if (intent.keywords.length) {
      const searchable = normalizeText(`${origin} ${destination} ${mode} ${route.peak_note || ""}`);
      if (!intent.keywords.every(word => searchable.includes(word))) return false;
    }
    return true;
  });
  const sort = data.sort === "recommended" ? (intent.sort || data.sort) : data.sort;
  if (sort === "cheapest") results.sort((a, b) => Number(a.fare) - Number(b.fare));
  else if (sort === "fastest") results.sort((a, b) => Number(a.travel_time || Infinity) - Number(b.travel_time || Infinity));
  else results.sort((a, b) => {
    const score = route => Number(route.fare || 0) * 0.65 + Number(route.travel_time || 0) * 0.35;
    return score(a) - score(b);
  });
  state.routes = results;
  const grid = document.getElementById("routesGrid");
  const count = document.getElementById("routeResultCount");
  if (grid) grid.innerHTML = results.length ? results.map(routeCard).join("") : `<div class="notice no-results">No matching routes. Try a nearby area or remove a filter.</div>`;
  window.RouteWiseMap.update(results);
  const matchedRoute = results.length === 1 ? `${results[0].origin} → ${results[0].destination}` : [intent.origin, intent.destination].filter(Boolean).join(" → ");
  if (count) count.textContent = `${results.length} ${results.length === 1 ? "route" : "routes"} found${matchedRoute ? ` for ${matchedRoute}` : ""}.`;
  bindRouteCardEvents();
}

async function showRouteDetails(routeId) {
  const route = [...state.allRoutes, ...state.routes].find(item => String(item.id) === String(routeId));
  if (!route) return toast("Route details are unavailable");
  modal("Journey details", `<div class="route-details">
    <h3>${escapeHtml(route.origin)} <span aria-hidden="true">→</span> ${escapeHtml(route.destination)}</h3>
    <div class="route-detail-stats"><div><small>Mode</small><strong>${escapeHtml(route.transit_mode || route.mode)}</strong></div><div><small>Fare estimate</small><strong>GH₵ ${Number(route.fare).toFixed(2)}</strong></div><div><small>Travel time</small><strong>${Number(route.travel_time || 0)} min</strong></div></div>
    <p class="notice">${escapeHtml(route.peak_note || "No peak-hour note has been added.")}</p>
    <h4>Recent commuter updates</h4><div id="routeUpdates" class="route-updates">Loading recent updates…</div>
    <div class="modal-actions"><button type="button" class="primary" id="closeModal">Done</button></div>
  </div>`);
  document.getElementById("closeModal").onclick = () => document.getElementById("modalBackdrop").remove();
  try {
    const result = await api(`/routes/${encodeURIComponent(routeId)}/delay`);
    const updates = document.getElementById("routeUpdates");
    if (!updates) return;
    updates.innerHTML = result.reports.length ? result.reports.map(report => `<div class="update-item"><strong>${escapeHtml(report.status)}</strong><span>${escapeHtml(report.note || "No additional details")}</span><small>${new Date(report.created_at).toLocaleString()}</small></div>`).join("") : `<p>No commuter updates have been posted for this route yet.</p>`;
  } catch {
    const updates = document.getElementById("routeUpdates");
    if (updates) updates.innerHTML = `<p>Live updates are unavailable while the API is offline.</p>`;
  }
}

function homeView() {
  return `
    <main class="shell">
      ${nav()}
      <section class="hero">
        <div class="hero-copy">
          <div class="eyebrow">Accra • Shared transit</div>
          <h1>Know the route.<br>Plan the journey.</h1>
          <p>Find fares, travel times and live delay updates from commuters across the city.</p>
        </div>
        <div class="hero-card"><div><strong>${state.allRoutes.length || state.routes.length}</strong><span>verified corridors</span></div></div>
      </section>
      <div class="container">
        <form id="searchForm" class="search-panel">
          <div class="field smart-query-field">
            <label for="routeQuery">Smart route search</label>
            <div class="search-input-wrap">
              <button class="search-icon" type="submit" aria-label="Search routes">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" stroke-width="1.7" />
                  <path d="m16 16 4 4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
                </svg>
              </button>
              <input id="routeQuery" name="query" autocomplete="off" placeholder="Try “Circle to Legon” or “cheapest bus under 10”">
              <button type="button" class="clear-search" id="clearSearch" aria-label="Clear search">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                </svg>
              </button>
            </div>
            <div class="suggestions" id="searchSuggestions" hidden></div>
          </div>
          <div class="field"><label>Transit mode</label><select name="mode"><option value="">All modes</option><option>Tro-tro</option><option>Shared Taxi</option><option>Bus</option></select></div>
          <div class="field"><label for="minFare">Minimum fare (GH₵)</label><input id="minFare" name="minFare" type="number" min="0" step="0.5" placeholder="Any"></div>
          <div class="field"><label for="maxFare">Maximum fare (GH₵)</label><input id="maxFare" name="maxFare" type="number" min="0" step="0.5" placeholder="Any"></div>
          <div class="field"><label>Sort results</label><select name="sort"><option value="recommended">Recommended</option><option value="cheapest">Lowest fare</option><option value="fastest">Fastest</option></select></div>
          <button class="primary search-submit" type="submit">Find routes</button>
        </form>
        <section class="route-map-section" aria-labelledby="routeMapHeading">
          <div class="section-head map-section-head">
            <div>
              <h2 id="routeMapHeading">Live route map</h2>
              <p>Explore reported transit corridors and stops around Accra.</p>
            </div>
            <span class="map-status-badge">Vehicle GPS not connected</span>
          </div>
          <div class="map-layout">
            <div id="routeMap" role="application" aria-label="Interactive map of Accra transit corridors"></div>
            <aside class="map-routes-panel" aria-label="Mapped routes">
              <h3>Mapped corridors</h3>
              <div id="mapRouteList" class="map-route-list" aria-live="polite"></div>
            </aside>
          </div>
          <p class="map-disclaimer" id="mapStatus" role="status">Corridor lines are approximate. Live vehicle positions require a GPS feed.</p>
        </section>
        <div class="section-head"><div><h2>Routes for your journey</h2><p id="routeResultCount">Community-reported fares, travel times and commuter insights</p></div><button id="contribute" class="outline-btn">+ Contribute route</button></div>
        <div id="routesGrid" class="grid">${state.routes.map(routeCard).join("")}</div>
      </div>
    </main>`;
}

function guidesView() {
  return `
    <main class="shell">${nav()}<div class="container">
      <div class="section-head"><div><h2>Commuter safety & etiquette</h2><p>Practical guidance for safer everyday travel</p></div></div>
      <form id="guideSearch" class="search-panel guide-search">
        <div class="field"><label>Search guides</label><input name="search" placeholder="Safety, fare, belongings..."></div>
        <div class="field"><label>Category</label><select name="category"><option value="">All topics</option><option>Safety</option><option>Etiquette</option><option>Tips</option></select></div>
        <button class="primary" type="submit">Filter</button>
      </form>
      <div id="guidesGrid" class="guide-grid" style="margin-top:18px">${state.guides.map(g => `
        <article class="card guide-card"><span class="badge">${escapeHtml(g.category)}</span><h3>${escapeHtml(g.title)}</h3><p>${escapeHtml(g.content)}</p><button class="mini" data-bookmark="${g.id}">Bookmark</button></article>
      `).join("")}</div>
    </div></main>`;
}

function savedView() {
  return `<main class="shell">${nav()}<div class="container"><div class="section-head"><div><h2>Saved routes</h2><p>Your quick-access journey list</p></div></div><div id="savedGrid" class="grid"></div></div></main>`;
}

function profileView() {
  const user = state.user || {};
  return `<main class="shell">${nav()}<div class="container"><div class="section-head"><div><h2>My profile</h2><p>Keep your commuter details up to date</p></div></div>
    <div class="profile-layout"><aside class="card profile-side"><div class="avatar">${escapeHtml((user.name || "C")[0].toUpper? (user.name || "C")[0].toUpperCase() : "C")}</div><strong>${escapeHtml(user.name || "")}</strong><p>${escapeHtml(user.email || "")}</p></aside>
    <form id="profileForm" class="card modal-form">
      <div class="field"><label>Full name</label><input name="name" value="${escapeHtml(user.name || "")}" required></div>
      <div class="field"><label>Home / campus area</label><input name="homeArea" value="${escapeHtml(user.homeArea || user.home_area || "")}" placeholder="e.g. Madina"></div>
      <div class="field"><label>Work area</label><input name="workArea" value="${escapeHtml(user.workArea || user.work_area || "")}" placeholder="e.g. Osu"></div>
      <button class="primary" type="submit">Save profile</button>
    </form></div></div></main>`;
}

function adminView() {
  const metrics = state.analytics?.metrics || { routes: 0, delayUpdates: 0, activeCommuters: 0 };
  const routes = state.analytics?.routes || [];
  const guides = state.analytics?.guides || [];
  const dashboard = state.analyticsError
    ? `<div class="notice admin-error">Admin data could not be loaded: ${escapeHtml(state.analyticsError)} <button id="retryAdminLoad" type="button">Retry</button></div>`
    : `${state.analyticsLoading ? `<div class="notice">Loading admin data...</div>` : ""}
      <div class="metrics"><div class="metric"><strong>${metrics.routes}</strong><span>Total routes</span></div><div class="metric"><strong>${metrics.delayUpdates}</strong><span>Delay updates</span></div><div class="metric"><strong>${metrics.activeCommuters}</strong><span>Active commuters</span></div></div>
      <div class="section-head"><div><h2>Route verification</h2><p>Approve, edit, flag, or remove route and fare entries</p></div></div>
      <div class="table-wrap"><table><thead><tr><th>Route</th><th>Mode</th><th>Fare</th><th>Travel time</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        ${routes.length ? routes.map(route => `<tr>
          <td>${escapeHtml(route.origin)} → ${escapeHtml(route.destination)}${route.is_flagged ? `<br><strong class="flag-label">Flagged as inaccurate</strong>` : ""}</td>
          <td>${escapeHtml(route.transit_mode)}</td>
          <td>GH₵ ${Number(route.fare).toFixed(2)}</td>
          <td>${Number(route.travel_time || 0)} min</td>
          <td><span class="badge">${escapeHtml(route.status)}</span></td>
          <td class="admin-actions">
            ${route.status === "pending" ? `<button class="approved" data-admin-status="${route.id}" data-status="approved">Approve</button>` : ""}
            <button data-admin-edit-route="${route.id}">Edit</button>
            <button data-admin-flag="${route.id}" data-flagged="${route.is_flagged ? "true" : "false"}">${route.is_flagged ? "Clear flag" : "Flag inaccurate"}</button>
            <button class="delete" data-admin-delete="${route.id}">Remove</button>
          </td>
        </tr>`).join("") : `<tr><td colspan="6">No routes have been submitted.</td></tr>`}
      </tbody></table></div>
      <div class="section-head"><div><h2>Commuter guides</h2><p>Add or update safety and etiquette guidance</p></div><button id="adminAddGuide" class="primary">Add guide</button></div>
      <div class="admin-guide-list">${guides.length ? guides.map(guide => `<article class="card admin-guide">
        <div><span class="badge">${escapeHtml(guide.category)}</span><h3>${escapeHtml(guide.title)}</h3><p>${escapeHtml(guide.content)}</p></div>
        <div class="admin-actions"><button data-admin-edit-guide="${guide.id}">Edit</button><button class="delete" data-admin-delete-guide="${guide.id}">Remove</button></div>
      </article>`).join("") : `<div class="notice">No commuter guides are available.</div>`}</div>`;
  return `<main class="shell">${nav()}<div class="container">
    <div class="section-head"><div><h2>Admin dashboard</h2><p>Verification and platform insights</p></div></div>
    ${dashboard}
  </div></main>`;
}

function render() {
  const app = document.getElementById("app");
  if (state.view === "guides") app.innerHTML = guidesView();
  else if (state.view === "saved") app.innerHTML = savedView();
  else if (state.view === "profile") app.innerHTML = profileView();
  else if (state.view === "admin") app.innerHTML = adminView();
  else app.innerHTML = homeView();
  window.RouteWiseMap.render(state.view === "home" ? state.routes : []);
  bindViewEvents();
  if (state.view === "saved") loadSaved();
  if (state.view === "admin" && !state.analytics && !state.analyticsLoading && !state.analyticsError) loadAnalytics();
}

function modal(title, formHtml) {
  document.getElementById("app").insertAdjacentHTML("beforeend", `<div class="modal-backdrop" id="modalBackdrop"><div class="modal"><h2>${title}</h2>${formHtml}</div></div>`);
}

function authModal(type) {
  const register = type === "register";
  modal(register ? "Create your account" : "Welcome back", `
    <form id="authForm" class="modal-form">
      ${register ? `<div class="field"><label>Full name</label><input name="name" required></div>` : ""}
      <div class="field"><label>Email</label><input name="email" type="email" required></div>
      <div class="field"><label>Password</label><input name="password" type="password" required minlength="6"></div>
      ${register ? `<div class="field"><label>Home / campus area</label><input name="homeArea"></div><div class="field"><label>Work area</label><input name="workArea"></div>` : ""}
      <div class="modal-actions"><button type="button" class="outline-btn" id="closeModal">Cancel</button><button type="submit" class="primary">${register ? "Sign up" : "Log in"}</button></div>
    </form>`);
  document.getElementById("closeModal").onclick = () => document.getElementById("modalBackdrop").remove();
  document.getElementById("authForm").onsubmit = async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api(`/auth/${register ? "register" : "login"}`, { method: "POST", body: JSON.stringify(data) });
      state.token = result.token; state.user = result.user;
      localStorage.setItem("routewise_token", state.token);
      localStorage.setItem("routewise_user", JSON.stringify(state.user));
      document.getElementById("modalBackdrop").remove();
      toast(register ? "Account created" : "Welcome back");
      render();
    } catch (error) { toast(error.message); }
  };
}

function routeModal() {
  modal("Contribute a route", `
    <form id="routeForm" class="modal-form">
      <div class="field"><label>Origin</label><input name="origin" required></div>
      <div class="field"><label>Destination</label><input name="destination" required></div>
      <div class="field"><label>Transit mode</label><select name="mode"><option>Tro-tro</option><option>Shared Taxi</option><option>Bus</option></select></div>
      <div class="field"><label>Typical fare (GH₵)</label><input name="fare" type="number" min="0" step="0.5" required></div>
      <div class="field"><label>Approximate travel time (minutes)</label><input name="travelTime" type="number" min="1" required></div>
      <div class="field"><label>Peak-hour note</label><textarea name="peakNote" rows="3"></textarea></div>
      <div class="modal-actions"><button type="button" class="outline-btn" id="closeModal">Cancel</button><button type="submit" class="primary">Submit for review</button></div>
    </form>`);
  document.getElementById("closeModal").onclick = () => document.getElementById("modalBackdrop").remove();
  document.getElementById("routeForm").onsubmit = async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api("/routes", { method: "POST", body: JSON.stringify(data) });
      document.getElementById("modalBackdrop").remove();
      toast("Route submitted for admin review");
    } catch (error) { toast(error.message); }
  };
}

function delayModal(routeId) {
  modal("Log a live delay", `
    <form id="delayForm" class="modal-form">
      <div class="field"><label>Status</label><select name="status"><option>Normal traffic</option><option>Minor delay</option><option>Heavy congestion</option><option>Route suspended</option></select></div>
      <div class="field"><label>Details</label><textarea name="note" rows="3" placeholder="Where is the delay and how long?"></textarea></div>
      <div class="modal-actions"><button type="button" class="outline-btn" id="closeModal">Cancel</button><button type="submit" class="primary">Post update</button></div>
    </form>`);
  document.getElementById("closeModal").onclick = () => document.getElementById("modalBackdrop").remove();
  document.getElementById("delayForm").onsubmit = async event => {
    event.preventDefault();
    try {
      await api(`/routes/${routeId}/delay`, { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
      document.getElementById("modalBackdrop").remove();
      toast("Delay update posted");
    } catch (error) { toast(error.message); }
  };
}

function editRouteModal(route) {
  modal("Edit route listing", `
    <form id="adminRouteForm" class="modal-form">
      <div class="field"><label for="adminOrigin">Origin</label><input id="adminOrigin" name="origin" value="${escapeHtml(route.origin)}" required></div>
      <div class="field"><label for="adminDestination">Destination</label><input id="adminDestination" name="destination" value="${escapeHtml(route.destination)}" required></div>
      <div class="field"><label for="adminTransitMode">Transit mode</label><select id="adminTransitMode" name="transitMode">
        ${["Tro-tro", "Shared Taxi", "Bus"].map(mode => `<option${route.transit_mode === mode ? " selected" : ""}>${mode}</option>`).join("")}
      </select></div>
      <div class="field"><label for="adminFare">Typical fare (GH₵)</label><input id="adminFare" name="fare" type="number" min="0" step="0.5" value="${Number(route.fare)}" required></div>
      <div class="field"><label for="adminTravelTime">Travel time (minutes)</label><input id="adminTravelTime" name="travelTime" type="number" min="1" value="${Number(route.travel_time)}" required></div>
      <div class="field"><label for="adminPeakNote">Peak-hour note</label><textarea id="adminPeakNote" name="peakNote" rows="3">${escapeHtml(route.peak_note || "")}</textarea></div>
      <div class="modal-actions"><button type="button" class="outline-btn" id="closeModal">Cancel</button><button type="submit" class="primary">Save changes</button></div>
    </form>`);

  document.getElementById("closeModal").onclick = () => document.getElementById("modalBackdrop").remove();
  document.getElementById("adminRouteForm").onsubmit = async event => {
    event.preventDefault();
    const formData = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api(`/admin/routes/${route.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          origin: formData.origin,
          destination: formData.destination,
          transitMode: formData.transitMode,
          fare: Number(formData.fare),
          travelTime: Number(formData.travelTime),
          peakNote: formData.peakNote
        })
      });
      document.getElementById("modalBackdrop").remove();
      toast("Route updated");
      loadAnalytics();
    } catch (error) { toast(error.message); }
  };
}

function editGuideModal(guide = null) {
  const editing = Boolean(guide);
  modal(editing ? "Edit commuter guide" : "Add commuter guide", `
    <form id="adminGuideForm" class="modal-form">
      <div class="field"><label for="adminGuideTitle">Title</label><input id="adminGuideTitle" name="title" value="${escapeHtml(guide?.title || "")}" maxlength="150" required></div>
      <div class="field"><label for="adminGuideCategory">Category</label><select id="adminGuideCategory" name="category" required>
        ${["Safety", "Etiquette", "Tips"].map(category => `<option${guide?.category === category ? " selected" : ""}>${category}</option>`).join("")}
      </select></div>
      <div class="field"><label for="adminGuideContent">Guide</label><textarea id="adminGuideContent" name="content" rows="5" required>${escapeHtml(guide?.content || "")}</textarea></div>
      <div class="modal-actions"><button type="button" class="outline-btn" id="closeModal">Cancel</button><button type="submit" class="primary">${editing ? "Save changes" : "Add guide"}</button></div>
    </form>`);

  document.getElementById("closeModal").onclick = () => document.getElementById("modalBackdrop").remove();
  document.getElementById("adminGuideForm").onsubmit = async event => {
    event.preventDefault();
    const formData = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api(editing ? `/admin/guides/${guide.id}` : "/admin/guides", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify(formData)
      });
      document.getElementById("modalBackdrop").remove();
      toast(editing ? "Guide updated" : "Guide added");
      loadAnalytics();
    } catch (error) { toast(error.message); }
  };
}

function bindRouteCardEvents() {
  document.querySelectorAll("[data-save]").forEach(button => button.onclick = async () => {
    if (!state.token) return authModal("login");
    try { await api(`/routes/${button.dataset.save}/save`, { method: "POST" }); toast("Route saved"); } catch (error) { toast(error.message); }
  });
  document.querySelectorAll("[data-delay]").forEach(button => button.onclick = () => state.token ? delayModal(button.dataset.delay) : authModal("login"));
  document.querySelectorAll("[data-details]").forEach(button => button.onclick = () => showRouteDetails(button.dataset.details));
}

function bindViewEvents() {
  window.RouteWiseNavigation.bind({
    onView: view => {
      state.view = view;
      render();
    },
    onLogout: () => {
      state.token = null;
      state.user = null;
      localStorage.removeItem("routewise_token");
      localStorage.removeItem("routewise_user");
      state.view = "home";
      toast("Logged out");
      render();
    }
  });
  document.getElementById("login")?.addEventListener("click", () => authModal("login"));
  document.getElementById("register")?.addEventListener("click", () => authModal("register"));
  document.getElementById("contribute")?.addEventListener("click", () => state.token ? routeModal() : authModal("login"));
  bindRouteCardEvents();
  const searchForm = document.getElementById("searchForm");
  const queryInput = document.getElementById("routeQuery");
  const suggestions = document.getElementById("searchSuggestions");
  searchForm?.querySelectorAll('[name="minFare"], [name="maxFare"]').forEach(input => {
    input.addEventListener("input", () => searchForm.querySelector('[name="minFare"]').setCustomValidity(""));
  });
  queryInput?.addEventListener("input", () => updateSuggestions(queryInput.value));
  queryInput?.addEventListener("focus", () => updateSuggestions(queryInput.value));
  queryInput?.addEventListener("keydown", event => {
    if (event.key === "Escape") suggestions.hidden = true;
  });
  queryInput?.addEventListener("blur", () => setTimeout(() => { if (suggestions) suggestions.hidden = true; }, 140));
  document.getElementById("clearSearch")?.addEventListener("click", () => {
    searchForm.reset();
    queryInput.focus();
    suggestions.hidden = true;
    applyRouteSearch();
  });
  searchForm?.addEventListener("submit", event => {
    event.preventDefault();
    suggestions.hidden = true;
    applyRouteSearch();
  });
  searchForm?.querySelector('[name="sort"]')?.addEventListener("change", applyRouteSearch);
  document.getElementById("guideSearch")?.addEventListener("submit", async event => {
    event.preventDefault();
    const params = new URLSearchParams(Object.fromEntries(new FormData(event.currentTarget)));
    try { const result = await api(`/guides?${params}`); state.guides = result.guides; render(); } catch { toast("Could not load guides"); }
  });
  document.querySelectorAll("[data-bookmark]").forEach(button => button.onclick = async () => {
    if (!state.token) return authModal("login");
    try { await api(`/guides/${button.dataset.bookmark}/bookmark`, { method: "POST" }); toast("Guide bookmarked"); } catch (error) { toast(error.message); }
  });
  document.getElementById("profileForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api("/profile", { method: "PUT", body: JSON.stringify({ name: data.name, homeArea: data.homeArea, workArea: data.workArea }) });
      state.user = { ...state.user, ...result.user, homeArea: result.user.home_area, workArea: result.user.work_area };
      localStorage.setItem("routewise_user", JSON.stringify(state.user));
      toast("Profile updated"); render();
    } catch (error) { toast(error.message); }
  });
  document.querySelectorAll("[data-admin-status]").forEach(button => button.onclick = async () => {
    try { await api(`/admin/routes/${button.dataset.adminStatus}`, { method: "PATCH", body: JSON.stringify({ status: button.dataset.status }) }); toast("Route approved"); loadAnalytics(); } catch (error) { toast(error.message); }
  });
  document.querySelectorAll("[data-admin-edit-route]").forEach(button => button.onclick = () => {
    const route = state.analytics?.routes.find(item => String(item.id) === button.dataset.adminEditRoute);
    if (route) editRouteModal(route);
  });
  document.querySelectorAll("[data-admin-flag]").forEach(button => button.onclick = async () => {
    const isFlagged = button.dataset.flagged !== "true";
    try {
      await api(`/admin/routes/${button.dataset.adminFlag}`, { method: "PATCH", body: JSON.stringify({ isFlagged }) });
      toast(isFlagged ? "Route flagged as inaccurate" : "Route flag cleared");
      loadAnalytics();
    } catch (error) { toast(error.message); }
  });
  document.querySelectorAll("[data-admin-delete]").forEach(button => button.onclick = async () => {
    try { await api(`/admin/routes/${button.dataset.adminDelete}`, { method: "DELETE" }); toast("Route removed"); loadAnalytics(); } catch (error) { toast(error.message); }
  });
  document.getElementById("adminAddGuide")?.addEventListener("click", () => editGuideModal());
  document.getElementById("retryAdminLoad")?.addEventListener("click", () => loadAnalytics());
  document.querySelectorAll("[data-admin-edit-guide]").forEach(button => button.onclick = () => {
    const guide = state.analytics?.guides.find(item => String(item.id) === button.dataset.adminEditGuide);
    if (guide) editGuideModal(guide);
  });
  document.querySelectorAll("[data-admin-delete-guide]").forEach(button => button.onclick = async () => {
    try {
      await api(`/admin/guides/${button.dataset.adminDeleteGuide}`, { method: "DELETE" });
      toast("Guide removed");
      loadAnalytics();
    } catch (error) { toast(error.message); }
  });
}

async function loadSaved() {
  try {
    const result = await api("/saved");
    document.getElementById("savedGrid").innerHTML = result.routes.length ? result.routes.map(routeCard).join("") : `<div class="notice">No saved routes yet. Browse routes and save the ones you use often.</div>`;
  } catch { document.getElementById("savedGrid").innerHTML = `<div class="notice">Log in to view saved routes.</div>`; }
  bindViewEvents();
}

async function loadAnalytics() {
  state.analyticsLoading = true;
  state.analyticsError = null;
  try {
    state.analytics = await api("/admin/analytics");
  } catch (error) {
    state.analytics = null;
    state.analyticsError = error.message;
    toast(`Unable to load admin dashboard: ${error.message}`);
  } finally {
    state.analyticsLoading = false;
  }
  if (state.view === "admin") render();
}

async function init() {
  try {
    const [routesResult, guidesResult] = await Promise.all([api("/routes"), api("/guides")]);
    state.routes = routesResult.routes;
    state.allRoutes = [...routesResult.routes];
    state.guides = guidesResult.guides;
  } catch {
    state.routes = seedRoutes;
    state.allRoutes = [...seedRoutes];
    state.guides = seedGuides;
  }
  render();
}

init();
