window.RouteWiseMap = (() => {
  const ACCRA_CENTER = [5.6037, -0.187];
  const locations = {
    circle: { label: "Circle", coordinates: [5.5702, -0.2206] },
    "kwamenkrumahcircle": { label: "Circle", coordinates: [5.5702, -0.2206] },
    "universityofghana": { label: "Legon", coordinates: [5.6501, -0.1967] },
    legon: { label: "Legon", coordinates: [5.6501, -0.1967] },
    kaneshie: { label: "Kaneshie", coordinates: [5.5685, -0.2372] },
    osu: { label: "Osu", coordinates: [5.5564, -0.1825] },
    madina: { label: "Madina", coordinates: [5.6828, -0.1637] },
    "tema": { label: "Tema", coordinates: [5.6698, -0.0166] }
  };
  const routeColors = {
    "tro-tro": "#148779",
    "shared taxi": "#bd7b20",
    bus: "#176b87"
  };

  let map = null;
  let corridors = null;
  let tileLayer = null;
  let routeLayers = new Map();
  let tileErrorShown = false;

  function normalizeArea(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[character]));
  }

  function getLocation(value) {
    return locations[normalizeArea(value)] || null;
  }

  function getColor(mode) {
    return routeColors[String(mode || "").toLowerCase()] || "#526b78";
  }

  function setStatus(message) {
    const status = document.getElementById("mapStatus");
    if (status) status.textContent = message;
  }

  function removeMap() {
    if (map) map.remove();
    map = null;
    corridors = null;
    tileLayer = null;
    routeLayers = new Map();
    tileErrorShown = false;
  }

  function renderRouteList(routes) {
    const list = document.getElementById("mapRouteList");
    if (!list) return;

    if (!routes.length) {
      list.innerHTML = `<p class="map-empty">No mapped corridors match this search.</p>`;
      return;
    }

    list.innerHTML = routes.map(route => {
      const key = String(route.key);
      const fare = Number(route.fare);
      const details = [
        route.mode,
        Number.isFinite(fare) ? `GH₵ ${fare.toFixed(2)}` : "",
        route.travelTime ? `${route.travelTime} min` : ""
      ].filter(Boolean).join(" · ");

      return `
        <button class="map-route-button" type="button" data-map-route="${escapeHtml(key)}">
          <span class="map-route-swatch" style="--route-color:${route.color}"></span>
          <span><strong>${escapeHtml(route.origin.label)} to ${escapeHtml(route.destination.label)}</strong><small>${escapeHtml(details)}</small></span>
        </button>`;
    }).join("");

    list.querySelectorAll("[data-map-route]").forEach(button => {
      button.addEventListener("click", () => {
        const route = routeLayers.get(button.dataset.mapRoute);
        const searchForm = document.getElementById("searchForm");
        const searchInput = document.getElementById("routeQuery");
        if (!route || !map || !searchForm || !searchInput) return;

        searchForm.reset();
        searchInput.value = route.searchQuery;
        document.getElementById("searchSuggestions").hidden = true;
        searchForm.requestSubmit();

        const selectedRoute = routeLayers.get(button.dataset.mapRoute);
        if (!selectedRoute || !map) return;
        map.fitBounds(selectedRoute.bounds, { padding: [36, 36], maxZoom: 13 });
        selectedRoute.line.openPopup();
      });
    });
  }

  function update(routes = []) {
    const mapElement = document.getElementById("routeMap");
    const list = document.getElementById("mapRouteList");
    if (!mapElement || !list) {
      removeMap();
      return;
    }

    const mappedRoutes = routes.map((route, index) => {
      const origin = getLocation(route.origin);
      const destination = getLocation(route.destination);
      if (!origin || !destination) return null;

      return {
        key: route.id === undefined || route.id === null
          ? `${normalizeArea(route.origin)}-${normalizeArea(route.destination)}-${index}`
          : String(route.id),
        origin,
        destination,
        searchQuery: `${route.origin} to ${route.destination}`,
        mode: route.transit_mode || route.mode || "Transit",
        fare: route.fare,
        travelTime: route.travel_time,
        color: getColor(route.transit_mode || route.mode)
      };
    }).filter(Boolean);

    renderRouteList(mappedRoutes);

    if (!window.L) {
      mapElement.innerHTML = `<p class="map-fallback">The interactive map library could not load. Check your connection and reload the page.</p>`;
      setStatus("Map unavailable. Route details remain available below.");
      return;
    }

    if (!map || map.getContainer() !== mapElement) {
      removeMap();
      map = L.map(mapElement, { scrollWheelZoom: false }).setView(ACCRA_CENTER, 10);
      tileLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(map);
      tileLayer.on("tileerror", () => {
        if (tileErrorShown) return;
        tileErrorShown = true;
        setStatus("Map tiles could not load. Check your connection; route details remain available below.");
      });
      corridors = L.layerGroup().addTo(map);
    }

    corridors.clearLayers();
    routeLayers = new Map();
    const bounds = [];

    mappedRoutes.forEach(route => {
      const originPoint = route.origin.coordinates;
      const destinationPoint = route.destination.coordinates;
      const line = L.polyline([originPoint, destinationPoint], {
        color: route.color,
        weight: 4,
        opacity: 0.8,
        dashArray: "7 8"
      }).bindPopup(`<strong>${escapeHtml(route.origin.label)} to ${escapeHtml(route.destination.label)}</strong><br>${escapeHtml(route.mode)} corridor`).addTo(corridors);

      L.circleMarker(originPoint, {
        radius: 7,
        color: route.color,
        weight: 3,
        fillColor: "#fff",
        fillOpacity: 1
      }).bindTooltip(escapeHtml(route.origin.label)).addTo(corridors);

      L.circleMarker(destinationPoint, {
        radius: 7,
        color: route.color,
        weight: 3,
        fillColor: "#fff",
        fillOpacity: 1
      }).bindTooltip(escapeHtml(route.destination.label)).addTo(corridors);

      const routeBounds = L.latLngBounds([originPoint, destinationPoint]);
      routeLayers.set(route.key, { line, bounds: routeBounds, searchQuery: route.searchQuery });
      bounds.push(originPoint, destinationPoint);
    });

    if (bounds.length) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 11 });
    else map.setView(ACCRA_CENTER, 10);

    const unmappedCount = routes.length - mappedRoutes.length;
    setStatus(unmappedCount
      ? `${mappedRoutes.length} mapped corridor${mappedRoutes.length === 1 ? "" : "s"} shown. ${unmappedCount} route${unmappedCount === 1 ? " has" : "s have"} no mapped stop coordinates. Vehicle locations require a GPS feed.`
      : "Corridor lines are approximate. Live vehicle positions require a GPS feed.");

    requestAnimationFrame(() => map?.invalidateSize());
  }

  return { render: update, update };
})();
