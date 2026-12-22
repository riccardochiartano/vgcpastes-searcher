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

function pokemonSpriteUrls(mon, pokeapiIds = activePokeApiIds) {
  const candidates = [];

  if (typeof mon === "string") {
    const rawSlug = toSlug(mon);
    if (rawSlug) {
      candidates.push(rawSlug);
      const baseSlug = rawSlug.replace(/-(?:mega(?:-[xy])?|gmax|totem)$/i, "");
      if (baseSlug && baseSlug !== rawSlug) candidates.push(baseSlug);
    }
  } else if (mon && typeof mon === "object") {
    for (const k of [mon.slug, mon.raw, mon.species]) {
      const s = toSlug(k);
      if (s && !candidates.includes(s)) candidates.push(s);
    }
  }

  const urls = [];
  for (const slug of candidates) {
    const id = pokeapiIds?.[slug];
    if (id) {
      urls.push(
        `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`
      );
    }
    urls.push(`https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`);
  }

  return [...new Set(urls)];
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

let activePokeApiIds = {};

export function setPokeApiIds(ids) {
  activePokeApiIds = ids && typeof ids === "object" ? ids : {};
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

function normalizeSets(rawSets) {
  if (!Array.isArray(rawSets)) return [];

  const merged = [];
  let pending = null;

  for (const s of rawSets) {
    if (!s || typeof s !== "object") continue;
    const name = String(s.pokemon || "").trim();
    const isLevelRow = /^level\s*:/i.test(name);

    if (isLevelRow) {
      if (pending) {
        pending.nature = s.nature || pending.nature || "";
        pending.evs = s.evs || pending.evs || "";
        pending.ivs = s.ivs || pending.ivs || "";
        if (Array.isArray(s.moves) && s.moves.length) {
          pending.moves = s.moves;
        }
      }
      continue;
    }

    pending = { ...s };
    merged.push(pending);
  }

  return merged;
}

function findSetForMon(normalizedSets, monObj, index) {
  if (!Array.isArray(normalizedSets) || !normalizedSets.length) return null;

  const targets = [toSlug(monObj?.species), toSlug(monObj?.raw)].filter(Boolean);
  if (targets.length) {
    const matched = normalizedSets.find((s) => {
      const sSlug = toSlug(s?.pokemon);
      return sSlug && targets.includes(sSlug);
    });
    if (matched) return matched;
  }

  return normalizedSets[index] || null;
}

let activePopoverEl = null;
let activeAnchorEl = null;
let popoverListenersBound = false;

function ensureMonPopover() {
  if (activePopoverEl) return activePopoverEl;

  const el = document.createElement("div");
  el.className = "mon-popover";
  el.setAttribute("role", "tooltip");
  el.hidden = true;
  document.body.appendChild(el);

  if (!popoverListenersBound) {
    popoverListenersBound = true;

    document.addEventListener("pointerdown", (ev) => {
      if (!activePopoverEl || activePopoverEl.hidden) return;
      const target = ev.target;
      if (
        activePopoverEl.contains(target) ||
        (activeAnchorEl && activeAnchorEl.contains(target))
      ) {
        return;
      }
      hideMonPopover();
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") hideMonPopover();
    });

    window.addEventListener("scroll", () => hideMonPopover(), { passive: true });
    window.addEventListener("resize", () => hideMonPopover(), { passive: true });
  }

  activePopoverEl = el;
  return el;
}

function hideMonPopover() {
  if (!activePopoverEl) return;
  activePopoverEl.hidden = true;
  if (activeAnchorEl) {
    activeAnchorEl.classList.remove("is-popover-open");
    activeAnchorEl = null;
  }
}

function positionMonPopover(popover, anchorEl) {
  const rect = anchorEl.getBoundingClientRect();
  const pad = 10;

  popover.hidden = false;
  popover.style.left = "0px";
  popover.style.top = "0px";

  const popRect = popover.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - popRect.width / 2;
  left = Math.max(pad, Math.min(left, window.innerWidth - popRect.width - pad));

  let top = rect.top - popRect.height - 10;
  let placement = "top";
  if (top < pad) {
    top = rect.bottom + 10;
    placement = "bottom";
  }
  if (top + popRect.height > window.innerHeight - pad) {
    top = Math.max(pad, window.innerHeight - popRect.height - pad);
  }

  popover.dataset.placement = placement;
  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
}

function showMonPopover(anchorEl, payload, spriteIds) {
  const popover = ensureMonPopover();

  if (activeAnchorEl === anchorEl && !popover.hidden) {
    hideMonPopover();
    return;
  }

  hideMonPopover();
  activeAnchorEl = anchorEl;
  anchorEl.classList.add("is-popover-open");

  const { monObj, itemName, setData, pasteOk } = payload;
  const monName = setData?.pokemon || monObj?.raw || "Pokémon";
  const effectiveItem = setData?.item || itemName || "No item";
  const nature = setData?.nature || "";
  const tera = setData?.tera_type || "";
  const ability = setData?.ability || "";
  const moves = Array.isArray(setData?.moves) ? setData.moves.filter(Boolean) : [];

  const monCandidates = pokemonSpriteUrls(monObj || monName, spriteIds);
  const firstMon = monCandidates[0] || "";
  const restMon = JSON.stringify(monCandidates.slice(1));
  const monImg = firstMon
    ? `<img class="set-poke-sprite" src="${escapeHtml(firstMon)}" data-fallbacks="${escapeHtml(restMon)}" alt="${escapeHtml(monName)}" width="64" height="64" loading="eager" decoding="async" />`
    : "";

  const itemCandidates = itemSpriteUrls(effectiveItem);
  const firstItem = itemCandidates[0] || "";
  const restItem = JSON.stringify(itemCandidates.slice(1));
  const itemImg = firstItem
    ? `<img class="set-item-sprite" src="${escapeHtml(firstItem)}" data-fallbacks="${escapeHtml(restItem)}" alt="${escapeHtml(effectiveItem)}" title="${escapeHtml(effectiveItem)}" width="22" height="22" loading="eager" decoding="async" />`
    : "";

  const metaChips = [
    nature ? `Nature: ${nature}` : "",
    tera ? `Tera: ${tera}` : "",
    ability ? `${ability}` : "",
  ]
    .filter(Boolean)
    .map((txt) => `<span class="mon-popover-chip">${escapeHtml(txt)}</span>`)
    .join("");

  const movesHtml = moves.length
    ? `<ul class="mon-popover-moves">${moves.map((m) => `<li>${escapeHtml(m)}</li>`).join("")}</ul>`
    : `<p class="muted mon-popover-empty">${
        pasteOk ? "Moves unavailable" : "PokéPaste unavailable"
      }</p>`;

  popover.innerHTML = `
    <div class="mon-popover-header">
      <strong>${escapeHtml(monName)}</strong>
      <span class="muted">${escapeHtml(effectiveItem)}</span>
    </div>
    <div class="mon-popover-grid">
      <div class="mon-popover-sprites">
        ${monImg}
        ${itemImg}
      </div>
      <div class="mon-popover-details">
        ${metaChips ? `<div class="mon-popover-meta">${metaChips}</div>` : ""}
        ${movesHtml}
      </div>
    </div>
  `;

  bindSpriteFallbacks(popover);
  positionMonPopover(popover, anchorEl);
}

export function renderTeams(gridEl, teams, onOpenDetail, options = {}) {
  const limit = Number.isFinite(options.limit) ? options.limit : PAGE_SIZE;
  const onLoadMore = options.onLoadMore;
  const onShowAll = options.onShowAll;
  if (options.pokeapiIds) {
    activePokeApiIds = options.pokeapiIds;
  }
  const spriteIds = options.pokeapiIds || activePokeApiIds;

  hideMonPopover();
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
    const normalizedSets = pasteOk ? normalizeSets(team.sets) : [];
    const slotPayloads = [];

    const monItemsHtml = Array.from({ length: 6 }, (_, i) => {
      const monObj = mons[i];
      const monName = monObj?.raw || "—";
      const itemName = items[i] || "No item";
      const setData = findSetForMon(normalizedSets, monObj, i);
      slotPayloads.push({ monObj, itemName, setData, pasteOk });

      const spriteCandidates = pokemonSpriteUrls(monObj, spriteIds);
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
        <li class="mon-item" data-slot-index="${i}" tabindex="0">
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

    card.querySelectorAll(".mon-item").forEach((li) => {
      const idx = Number(li.dataset.slotIndex);
      const payload = slotPayloads[idx];
      if (!payload) return;

      li.addEventListener("pointerenter", (ev) => {
        if (ev.pointerType === "mouse") {
          showMonPopover(li, payload, spriteIds);
        }
      });

      li.addEventListener("pointerleave", (ev) => {
        if (ev.pointerType === "mouse") {
          hideMonPopover();
        }
      });

      li.addEventListener("click", (ev) => {
        ev.stopPropagation();
        showMonPopover(li, payload, spriteIds);
      });
    });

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

export function renderTeamModal(dialogEl, titleEl, subtitleEl, bodyEl, team, pokeapiIds=activePokeApiIds) {
  const spriteIds = pokeapiIds || activePokeApiIds;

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

  const normalizedSets = team.paste_status === "ok" ? normalizeSets(team.sets) : [];

  let setsHtml = "";
  if (normalizedSets.length) {
    setsHtml = normalizedSets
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

        const matchedMon = (team.pokemon || []).find(
          (m) =>
            toSlug(m?.species) === toSlug(s.pokemon) ||
            toSlug(m?.raw) === toSlug(s.pokemon)
        );
        const monSpriteCandidates = pokemonSpriteUrls(matchedMon || s.pokemon, spriteIds);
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

        const spritesBlock =
          monImg || itemImg
            ? `<div class="set-sprites">${monImg}${itemImg}</div>`
            : "";

        const movesBlock =
          moves || spritesBlock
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