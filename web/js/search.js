function normalizeQuery(value) {
  return value
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function wildcardToRegex(pattern) {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i");
}

export function matchesPokemonPattern(mon, rawPattern) {
  const pattern = rawPattern.trim().toLowerCase();
  if (!pattern) return true;

  const raw = (mon.raw || "").toLowerCase();
  const slug = (mon.slug || "").toLowerCase();
  const species = (mon.species || "").toLowerCase();

  if (pattern.includes("*")) {
    const rx = wildcardToRegex(pattern);
    return rx.test(slug) || rx.test(raw);
  }

  if (pattern.includes("-")) {
    return slug.includes(pattern) || raw.includes(pattern);
  }

  // Species-level match includes base + mega/regional/variant forms
  return species === pattern || slug.startsWith(`${pattern}-`) || raw.includes(pattern);
}

function matchesList(values, queries, mode) {
  if (!queries.length) return null;
  const hay = (values || []).map((v) => String(v).toLowerCase());
  if (mode === "ALL") {
    return queries.every((q) => hay.some((item) => item.includes(q)));
  }
  return queries.some((q) => hay.some((item) => item.includes(q)));
}

export function filterTeams(teams, filters) {
  const pokemonQueries = normalizeQuery(filters.pokemon || "");
  const itemQueries = normalizeQuery(filters.items || "");
  const moveQueries = normalizeQuery(filters.moves || "");
  const textQuery = (filters.text || "").trim().toLowerCase();
  const logic = filters.logic === "OR" ? "OR" : "AND";

  return teams.filter((team) => {
    if (filters.replicaOnly && !team.has_replica) return false;
    if (filters.pasteOkOnly && team.paste_status !== "ok") return false;

    const checks = [];

    if (pokemonQueries.length) {
      const mons = team.pokemon || [];
      const ok =
        logic === "AND"
          ? pokemonQueries.every((q) => mons.some((m) => matchesPokemonPattern(m, q)))
          : pokemonQueries.some((q) => mons.some((m) => matchesPokemonPattern(m, q)));
      checks.push(ok);
    }

    if (itemQueries.length) {
      checks.push(matchesList(team.items, itemQueries, logic === "AND" ? "ALL" : "ANY"));
    }

    if (moveQueries.length) {
      checks.push(matchesList(team.moves, moveQueries, logic === "AND" ? "ALL" : "ANY"));
    }

    if (textQuery) {
      const blob = [
        team.id,
        team.creator,
        team.full_name,
        team.description,
        team.tournament,
        team.rank,
        team.replica_code,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      checks.push(blob.includes(textQuery));
    }

    if (!checks.length) return true;
    return logic === "AND" ? checks.every(Boolean) : checks.some(Boolean);
  });
}