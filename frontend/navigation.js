window.RouteWiseNavigation = (() => {
  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[character]));
  }

  function render(view, user) {
    const firstName = user?.name?.split(" ")[0] || "Profile";
    return `
      <header class="topbar">
        <button class="brand" id="brandHome" type="button" aria-label="Refresh RouteWise home screen">
          <img class="brand-logo" src="assets/routewise-logo.png" alt="">
        </button>
        <nav class="nav" id="primaryNav" aria-label="Main navigation">
          <button data-view="home" class="${view === "home" ? "active" : ""}">Explore</button>
          <button data-view="guides" class="${view === "guides" ? "active" : ""}">Guides</button>
          ${user ? `<button data-view="saved" class="${view === "saved" ? "active" : ""}">Saved Routes</button>` : ""}
          ${user?.role === "admin" ? `<button data-view="admin" class="${view === "admin" ? "active" : ""}">Admin</button>` : ""}
          <div class="auth-actions">
            ${user
              ? `<button data-view="profile">${escapeHtml(firstName)}</button><button id="logout">Log out</button>`
              : `<button id="login">Sign in</button><button id="register" class="primary">Sign up</button>`}
          </div>
        </nav>
        <button
          class="hamburger"
          id="mobileMenuToggle"
          type="button"
          aria-label="Open navigation menu"
          aria-expanded="false"
          aria-controls="primaryNav">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path class="line line-top-bottom" d="M27 10 13 10C10.8 10 9 8.2 9 6 9 3.5 10.8 2 13 2 15.2 2 17 3.8 17 6L17 26C17 28.2 18.8 30 21 30 23.2 30 25 28.2 25 26 25 23.8 23.2 22 21 22L7 22" />
            <path class="line" d="M7 16 27 16" />
          </svg>
        </button>
      </header>`;
  }

  function bind({ onView, onLogout }) {
    const menuButton = document.getElementById("mobileMenuToggle");
    const menu = document.getElementById("primaryNav");
    const setMenuOpen = open => {
      menu.classList.toggle("is-open", open);
      menuButton.setAttribute("aria-expanded", String(open));
      menuButton.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
    };

    document.getElementById("brandHome").addEventListener("click", () => window.location.reload());
    menuButton.addEventListener("click", () => {
      setMenuOpen(menuButton.getAttribute("aria-expanded") !== "true");
    });
    menu.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButton.focus();
      }
    });
    menu.querySelectorAll("#login, #register, #logout").forEach(button => {
      button.addEventListener("click", () => setMenuOpen(false));
    });
    document.querySelectorAll("[data-view]").forEach(button => {
      button.addEventListener("click", () => {
        setMenuOpen(false);
        onView(button.dataset.view);
      });
    });
    document.getElementById("logout")?.addEventListener("click", onLogout);
  }

  return { render, bind };
})();
