const PAGE_SIZE = 24;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function toSlug(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-|-$/g, "");
}

function pokemonSpriteUrls(mon) {
  if (!mon || typeof mon === "string") {
    const slug = toSlug(mon);
    return slug
      ? [`https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`]
      : [];
  }

  const candidates = [
    toSlug(mon.slug),
    toSlug(mon.species),
    toSlug(mon.raw),
  ].filter(Boolean);

  const unique = [...new Set(candidates)];
  return unique.map(
    (slug) => `https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`
  );
}

const ITEM_SLUG_OVERRIDES = {
  // aggiungi qui eventuali alias se ti accorgi di nomi diversi
};

function itemSpriteUrls(itemName) {
  const cleaned = String(itemName ?? "").trim().toLowerCase();
  if (!cleaned || cleaned === "no item") return [];

  const slug =
    ITEM_SLUG_OVERRIDES[cleaned] ||
    cleaned.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug) return [];

  return [
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/${slug}.png`,
    `https://play.pokemonshowdown.com/sprites/itemicons/${slug}.png`,
  ];
}

async function copyText(text, buttonEl) {
  try {
    await navigator.clipboard.writeText(text);
    const prev = buttonEl.textContent;
    buttonEl.textContent = "Copied";
    setTimeout(() => {
      buttonEl.textContent = prev;
    }, 1200);
  } catch {
    buttonEl.textContent = "Copy failed";
  }
}

function bindSpriteFallbacks(container) {
  container.querySelectorAll("img[data-fallbacks]").forEach((img) => {
    img.addEventListener("error", () => {
      let fallbacks = [];
      try {
        fallbacks = JSON.parse(img.dataset.fallbacks || "[]");
      } catch {
        fallbacks = [];
      }
      const next = fallbacks.shift();
      if (next) {
        img.dataset.fallbacks = JSON.stringify(fallbacks);
        img.src = next;
      } else {
        img.style.display = "none";
      }
    });
  });
}

function ensurePagerEl(gridEl) {
  let pager = gridEl.nextElementSibling;
  if (!pager || !pager.classList.contains("pager-bar")) {
    pager = document.createElement("div");
    pager.className = "pager-bar";
    gridEl.insertAdjacentElement("afterend", pager);
  }
  return pager;
}

export function renderTeams(gridEl, teams, onOpenDetail, options = {}) {
  const limit = Number.isFinite(options.limit) ? options.limit : PAGE_SIZE;
  const onLoadMore = options.onLoadMore;
  const onShowAll = options.onShowAll;

  gridEl.innerHTML = "";
  const pagerEl = ensurePagerEl(gridEl);
  pagerEl.innerHTML = "";

  if (!teams.length) {
    gridEl.innerHTML = `<p class="muted">No teams match the current filters.</p>`;
    return;
  }

  const visibleTeams = teams.slice(0, limit);
  const fragment = document.createDocumentFragment();

  for (const team of visibleTeams) {
    const card = document.createElement("article");
    card.className = "team-card";

    const pasteOk = team.paste_status === "ok";
    const pasteBadge = pasteOk
      ? `<span class="badge badge-ok">PokéPaste OK</span>`
      : `<span class="badge badge-warn">PokéPaste unavailable</span>`;

    const mons = team.pokemon || [];
    const items = team.items || [];

    const monItemsHtml = Array.from({ length: 6 }, (_, i) => {
      const monObj = mons[i];
      const monName = monObj?.raw || "—";
      const itemName = items[i] || "No item";

      const spriteCandidates = pokemonSpriteUrls(monObj);
      const firstSprite = spriteCandidates[0] || "";
      const restSprites = JSON.stringify(spriteCandidates.slice(1));

      const pokeImgHtml = firstSprite
        ? `<img class="poke-sprite" src="${escapeHtml(firstSprite)}" data-fallbacks="${escapeHtml(restSprites)}" alt="${escapeHtml(monName)}" width="36" height="36" loading="lazy" decoding="async" />`
        : `<span class="poke-sprite-placeholder" aria-hidden="true"></span>`;

      const itemCandidates = itemSpriteUrls(itemName);
      const firstItemSprite = itemCandidates[0] || "";
      const restItemSprites = JSON.stringify(itemCandidates.slice(1));
      const itemImgHtml = firstItemSprite
        ? `<img class="item-sprite" src="${escapeHtml(firstItemSprite)}" data-fallbacks="${escapeHtml(restItemSprites)}" alt="" width="16" height="16" loading="lazy" decoding="async" />`
        : "";

      return `
        <li class="mon-item">
          ${pokeImgHtml}
          <div class="mon-meta">
            <strong class="mon-name">${escapeHtml(monName)}</strong>
            <span class="mon-item-row">${itemImgHtml}<span>${escapeHtml(itemName)}</span></span>
          </div>
        </li>
      `;
    }).join("");

    const metaParts = [
      team.creator ? `by ${team.creator}` : "",
      team.tournament || "",
      team.rank ? `Rank: ${team.rank}` : "",
    ].filter(Boolean);

    const replicaHtml = team.replica_code
      ? `
        <div class="replica-box">
          <span>Replica: <code>${escapeHtml(team.replica_code)}</code></span>
          <button class="btn btn-secondary copy-replica" type="button" data-code="${escapeHtml(team.replica_code)}">Copy</button>
        </div>
      `
      : `<div class="replica-box"><span class="muted">No replica code</span></div>`;

    const pasteLinkHtml = team.pokepaste
      ? `<a href="${escapeHtml(team.pokepaste)}" target="_blank" rel="noopener noreferrer">PokéPaste</a>`
      : `<span class="muted">PokéPaste unavailable</span>`;

    card.innerHTML = `
      <div class="team-header">
        <div>
          <button class="team-id team-id-btn open-detail" type="button">${escapeHtml(team.description || team.id)}</button>
          <div class="subtitle">${escapeHtml(metaParts.join(" · ") || "Spreadsheet entry")}</div>
        </div>
        ${pasteBadge}
      </div>
      <ul class="mon-list">${monItemsHtml}</ul>
      ${replicaHtml}
      <div class="team-footer">
        <div class="topbar-actions">
          ${pasteLinkHtml}
          ${team.source ? `<a href="${escapeHtml(team.source)}" target="_blank" rel="noopener noreferrer">Source</a>` : ""}
        </div>
        <button class="btn btn-primary open-detail" type="button">Details</button>
      </div>
    `;

    card.querySelectorAll(".copy-replica").forEach((btn) => {
      btn.addEventListener("click", () => copyText(btn.dataset.code || "", btn));
    });
    card.querySelectorAll(".open-detail").forEach((el) => {
      el.addEventListener("click", () => onOpenDetail(team));
    });

    fragment.appendChild(card);
  }

  bindSpriteFallbacks(fragment);
  gridEl.appendChild(fragment);

  const remaining = teams.length - visibleTeams.length;
  if (remaining > 0) {
    const step = Math.min(PAGE_SIZE, remaining);
    pagerEl.innerHTML = `
      <span class="muted">Showing ${visibleTeams.length} of ${teams.length} teams</span>
      <div class="toolbar-group">
        <button id="pager-more" class="btn btn-secondary" type="button">Show ${step} more</button>
        <button id="pager-all" class="btn btn-ghost" type="button">Show all (${teams.length})</button>
      </div>
    `;
    pagerEl.querySelector("#pager-more")?.addEventListener("click", () => {
      onLoadMore?.(visibleTeams.length + PAGE_SIZE);
    });
    pagerEl.querySelector("#pager-all")?.addEventListener("click", () => {
      onShowAll?.(teams.length);
    });
  }
}

export function renderTeamModal(dialogEl, titleEl, subtitleEl, bodyEl, team) {
  titleEl.textContent = `${team.id}${team.description ? ` — ${team.description}` : ""}`;
  subtitleEl.textContent = [
    team.creator ? `Creator: ${team.creator}` : "",
    team.date ? `Date: ${team.date}` : "",
    team.tournament ? `Event: ${team.tournament}` : "",
    team.rank ? `Rank: ${team.rank}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const links = [
    team.pokepaste
      ? `<a href="${escapeHtml(team.pokepaste)}" target="_blank" rel="noopener noreferrer">Open PokéPaste</a>`
      : `<span>PokéPaste unavailable</span>`,
    team.source
      ? `<a href="${escapeHtml(team.source)}" target="_blank" rel="noopener noreferrer">Source</a>`
      : "",
    team.report
      ? `<a href="${escapeHtml(team.report)}" target="_blank" rel="noopener noreferrer">Report / Video</a>`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");

  let setsHtml = "";
  if (team.paste_status === "ok" && Array.isArray(team.sets) && team.sets.length) {
    setsHtml = team.sets
      .map((s) => {
        const meta = [
          s.item ? `@ ${s.item}` : "",
          s.ability ? `Ability: ${s.ability}` : "",
          s.tera_type ? `Tera: ${s.tera_type}` : "",
          s.nature || "",
          s.evs ? `EVs: ${s.evs}` : "",
        ]
          .filter(Boolean)
          .join(" · ");

        const monSpriteCandidates = pokemonSpriteUrls(s.pokemon);
        const firstMonSprite = monSpriteCandidates[0] || "";
        const restMonSprites = JSON.stringify(monSpriteCandidates.slice(1));
        const monImg = firstMonSprite
          ? `<img class="set-poke-sprite" src="${escapeHtml(firstMonSprite)}" data-fallbacks="${escapeHtml(restMonSprites)}" alt="${escapeHtml(s.pokemon || "Pokémon")}" width="84" height="84" loading="eager" decoding="async" />`
          : "";

        const moves = (s.moves || []).map((m) => `<li>${escapeHtml(m)}</li>`).join("");
        const itemCandidates = itemSpriteUrls(s.item);
        const firstItemSprite = itemCandidates[0] || "";
        const restItemSprites = JSON.stringify(itemCandidates.slice(1));
        const itemImg = firstItemSprite
          ? `<img class="set-item-sprite" src="${escapeHtml(firstItemSprite)}" data-fallbacks="${escapeHtml(restItemSprites)}" alt="${escapeHtml(s.item || "")}" title="${escapeHtml(s.item || "")}" width="24" height="24" loading="eager" decoding="async" />`
          : "";

        const spritesBlock = monImg || itemImg
          ? `<div class="set-sprites">${monImg}${itemImg}</div>`
          : "";

        const movesBlock = moves || spritesBlock
          ? `
            <div class="set-moves-row">
              ${spritesBlock}
              ${moves ? `<ul class="set-moves-list">${moves}</ul>` : ""}
            </div>
          `
          : "";

        return `
          <div class="set-card">
            <strong>${escapeHtml(s.pokemon || "Pokémon")}</strong>
            <div class="subtitle">${escapeHtml(meta)}</div>
            ${movesBlock}
          </div>
        `;
      })
      .join("");
  } else {
    setsHtml = `<div class="set-card"><strong>PokéPaste unavailable</strong><p class="muted">Moves and EV/ability spreads are unavailable for this entry; spreadsheet metadata is still shown above.</p></div>`;
  }

  bodyEl.innerHTML = `
    <div><strong>Replica Code:</strong> ${team.replica_code ? `<code>${escapeHtml(team.replica_code)}</code>` : "<span class='muted'>None</span>"}</div>
    <div>${links}</div>
    <div class="modal-body">${setsHtml}</div>
  `;
  bindSpriteFallbacks(bodyEl);

  if (typeof dialogEl.showModal === "function") {
    dialogEl.showModal();
  }
}