function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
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

export function renderTeams(gridEl, teams, onOpenDetail) {
  gridEl.innerHTML = "";

  if (!teams.length) {
    gridEl.innerHTML = `<p class="muted">No teams match the current filters.</p>`;
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const team of teams) {
    const card = document.createElement("article");
    card.className = "team-card";

    const pasteOk = team.paste_status === "ok";
    const pasteBadge = pasteOk
      ? `<span class="badge badge-ok">PokéPaste OK</span>`
      : `<span class="badge badge-warn">PokéPaste unavailable</span>`;

    const mons = team.pokemon || [];
    const items = team.items || [];
    const monItemsHtml = Array.from({ length: 6 }, (_, i) => {
      const mon = mons[i]?.raw || "—";
      const item = items[i] || "No item";
      return `
        <li class="mon-item">
          <strong>${escapeHtml(mon)}</strong>
          <span>${escapeHtml(item)}</span>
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
          <div class="team-id">${escapeHtml(team.id)}</div>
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
    card.querySelector(".open-detail")?.addEventListener("click", () => onOpenDetail(team));

    fragment.appendChild(card);
  }

  gridEl.appendChild(fragment);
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
        const moves = (s.moves || []).map((m) => `<li>${escapeHtml(m)}</li>`).join("");
        return `
          <div class="set-card">
            <strong>${escapeHtml(s.pokemon || "Pokémon")}</strong>
            <div class="subtitle">${escapeHtml(meta)}</div>
            ${moves ? `<ul>${moves}</ul>` : ""}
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

  if (typeof dialogEl.showModal === "function") {
    dialogEl.showModal();
  }
}