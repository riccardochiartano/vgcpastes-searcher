import { filterTeams } from "./search.js";
import { renderTeamModal, renderTeams, setPokeApiIds } from "./render.js";

const DATA_URL = "./data/teams_md.json";
const POKEAPI_IDS_URL = "./data/pokeapi_ids.json";

const PAGE_SIZE = 24;

const state = {
  teams: [],
  visibleLimit: PAGE_SIZE,
  filters: {
    pokemon: "",
    items: "",
    moves: "",
    text: "",
    logic: "AND",
    replicaOnly: false,
    pasteOkOnly: false,
    pokeapiIds: {},
  },
};

const els = {
  statusPill: document.getElementById("status-pill"),
  themeToggle: document.getElementById("theme-toggle"),
  pokemon: document.getElementById("filter-pokemon"),
  items: document.getElementById("filter-items"),
  moves: document.getElementById("filter-moves"),
  text: document.getElementById("filter-text"),
  logicAnd: document.getElementById("logic-and"),
  logicOr: document.getElementById("logic-or"),
  replicaOnly: document.getElementById("filter-replica"),
  pasteOkOnly: document.getElementById("filter-paste-ok"),
  shareUrl: document.getElementById("share-url"),
  clearFilters: document.getElementById("clear-filters"),
  resultsCount: document.getElementById("results-count"),
  grid: document.getElementById("teams-grid"),
  modal: document.getElementById("team-modal"),
  modalTitle: document.getElementById("modal-title"),
  modalSubtitle: document.getElementById("modal-subtitle"),
  modalBody: document.getElementById("modal-body"),
  modalClose: document.getElementById("modal-close"),
};

function initTheme() {
  const saved = localStorage.getItem("vgc_theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("vgc_theme", theme);
  els.themeToggle.textContent = theme === "dark" ? "Light mode" : "Dark mode";
}

function loadFiltersFromUrl() {
  const params = new URLSearchParams(window.location.search);
  state.filters.pokemon = params.get("pokemon") || "";
  state.filters.items = params.get("items") || "";
  state.filters.moves = params.get("moves") || "";
  state.filters.text = params.get("q") || "";
  state.filters.logic = params.get("logic") === "OR" ? "OR" : "AND";
  state.filters.replicaOnly = params.get("replica") === "1";
  state.filters.pasteOkOnly = params.get("paste") === "1";

  els.pokemon.value = state.filters.pokemon;
  els.items.value = state.filters.items;
  els.moves.value = state.filters.moves;
  els.text.value = state.filters.text;
  els.replicaOnly.checked = state.filters.replicaOnly;
  els.pasteOkOnly.checked = state.filters.pasteOkOnly;
  syncLogicButtons();
}

function syncLogicButtons() {
  const isOr = state.filters.logic === "OR";
  els.logicAnd.classList.toggle("active", !isOr);
  els.logicOr.classList.toggle("active", isOr);
}

function update(resetLimit = false) {
  if (resetLimit) state.visibleLimit = PAGE_SIZE;
  const filtered = filterTeams(state.teams, state.filters);
  els.resultsCount.textContent = `${filtered.length} of ${state.teams.length} teams`;
  renderTeams(
    els.grid,
    filtered,
    (team) => {
      renderTeamModal(
        els.modal,
        els.modalTitle,
        els.modalSubtitle,
        els.modalBody,
        team,
        state.pokeapiIds
      );
    },
    {
      limit: state.visibleLimit,
      pokeapiIds: state.pokeapiIds,
      onLoadMore: (nextLimit) => {
        state.visibleLimit = nextLimit;
        update(false);
      },
      onShowAll: (allLimit) => {
        state.visibleLimit = allLimit;
        update(false);
      },
    }
  );
}

function bindEvents() {
  els.themeToggle.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  const onInput = () => {
    state.filters.pokemon = els.pokemon.value;
    state.filters.items = els.items.value;
    state.filters.moves = els.moves.value;
    state.filters.text = els.text.value;
    state.filters.replicaOnly = els.replicaOnly.checked;
    state.filters.pasteOkOnly = els.pasteOkOnly.checked;
    update(true);
  };

  [els.pokemon, els.items, els.moves, els.text].forEach((input) =>
    input.addEventListener("input", onInput)
  );
  [els.replicaOnly, els.pasteOkOnly].forEach((cb) => cb.addEventListener("change", onInput));

  els.logicAnd.addEventListener("click", () => {
    state.filters.logic = "AND";
    syncLogicButtons();
    update(true);
  });

  els.logicOr.addEventListener("click", () => {
    state.filters.logic = "OR";
    syncLogicButtons();
    update(true);
  });

  els.clearFilters.addEventListener("click", () => {
    state.filters = {
      pokemon: "",
      items: "",
      moves: "",
      text: "",
      logic: "AND",
      replicaOnly: false,
      pasteOkOnly: false,
    };
    loadFiltersFromUrl();
    els.pokemon.value = "";
    els.items.value = "";
    els.moves.value = "";
    els.text.value = "";
    els.replicaOnly.checked = false;
    els.pasteOkOnly.checked = false;
    syncLogicButtons();
    history.replaceState(null, "", window.location.pathname);
    update(true);
  });

  els.shareUrl.addEventListener("click", async () => {
    const params = new URLSearchParams();
    if (state.filters.pokemon) params.set("pokemon", state.filters.pokemon);
    if (state.filters.items) params.set("items", state.filters.items);
    if (state.filters.moves) params.set("moves", state.filters.moves);
    if (state.filters.text) params.set("q", state.filters.text);
    if (state.filters.logic === "OR") params.set("logic", "OR");
    if (state.filters.replicaOnly) params.set("replica", "1");
    if (state.filters.pasteOkOnly) params.set("paste", "1");

    const qs = params.toString();
    const url = qs ? `${window.location.origin}${window.location.pathname}?${qs}` : window.location.href;
    history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
    try {
      await navigator.clipboard.writeText(url);
      els.shareUrl.textContent = "Link copied";
      setTimeout(() => (els.shareUrl.textContent = "Copy share link"), 1200);
    } catch {
      els.shareUrl.textContent = "URL updated";
    }
  });

  els.modalClose.addEventListener("click", () => els.modal.close());
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) els.modal.close();
  });
}

async function init() {
  initTheme();
  loadFiltersFromUrl();
  bindEvents();

  try {
    const [teamsRes, idsRes] = await Promise.all([
      fetch(DATA_URL, { cache: "no-store" }),
      fetch(POKEAPI_IDS_URL, { cache: "no-store" }).catch(() => null),
    ]);
    if (!teamsRes.ok) throw new Error(`HTTP ${teamsRes.status}`);
    const doc = await teamsRes.json();
    state.teams = Array.isArray(doc.teams) ? doc.teams : [];

    if (idsRes && idsRes.ok) {
      const idsDoc = await idsRes.json().catch(() => ({}));
      state.pokeapiIds = idsDoc && typeof idsDoc === "object" ? idsDoc : {};
      setPokeApiIds(state.pokeapiIds);
    }

    els.statusPill.textContent = `${state.teams.length} M-D teams`;
    update(true);
  } catch (err) {
    els.statusPill.textContent = "Data error";
    els.grid.innerHTML = `<p class="muted">Failed to load <code>${DATA_URL}</code>: ${err.message}</p>`;
  }
}

init();