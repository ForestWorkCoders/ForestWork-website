#!/usr/bin/env node
/**
 * Plazma League (PB2) season import.
 *
 *   node scripts/pb2-import.mjs --source <dir> [--target local|prod] [--dry-run | --apply]
 *                               [--confirm-production]
 *
 * --source <dir>   Folder with one JSON file per season (season-*.json, any *.json that has a
 *                  "season" field) and, optionally, aliases.json and maps.json.
 * --target local   (default) The local Supabase stack (pnpm db:start). The service key is read
 *                  from the Kong container's kong.yml, because `supabase status` prints none.
 * --target prod    Refuses unless --confirm-production is given AND the caller has set
 *                  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. This script never loads .env.
 * --dry-run        (default) Reads the target, prints the plan, writes nothing.
 * --apply          Runs every check first; if one fails nothing is written. Then writes.
 *                  Safe to repeat: a second run reports 0 changes.
 *
 * SEASON FILE (season-N.json). Rows may be arrays (zipped with the *_columns list, as in the
 * saved Toornament extracts) or plain objects with the same keys.
 *   season          integer. Title defaults to "Plazma League Season <season>".
 *   tournament      optional overrides: { title, tier, region, organizer, starts, ends }
 *                   Defaults: tier S, region Americas, organizer "Plazma League Staffs".
 *                   Dates: first/last match date; else toornament.listed_dates "YYYY-MM-DD to YYYY-MM-DD".
 *   teams_columns   default [name, display_name, short_sign, leader, hex, logo, players]
 *   teams           name         name in the match rows (Toornament spelling)
 *                   display_name stored as teams.name (defaults to name)
 *                   short_sign   unique per season
 *                   leader       nickname, becomes role manager (added if not on the roster)
 *                   hex          "#rrggbb" (a missing "#" is added)
 *                   logo         path in the source; NOT uploaded, only listed
 *                   players      array of nicknames
 *   matches_columns default [no, stage, round, bracket_slot, team_1, team_2, series_1, series_2,
 *                   scheduled_utc, forfeit, notes, games[map_id, score_1, score_2], toornament_match_id]
 *   matches         no            "#stage.group.round.match" (bracket order for playoffs)
 *                   stage         "league" | "playoffs"
 *                   round         league: used as phase_tag ("Week 3"). Playoffs: Quarter-final(s),
 *                                 Semi-final(s), Grand final / Final -> Quarter-Finals, Semi-Finals, Finals
 *                   bracket_slot  playoffs: a slot matching /3rd|third/ is the third-place match
 *                   team_1/team_2 teams[].name. team_1 = red, team_2 = blue.
 *                   series_1/2    numbers, or "W"/"F" for a walkover (forfeit = 1)
 *                   scheduled_utc ISO time or null. Stored as scheduled_at and completed_at.
 *                   games         [[map_id|null, score_1, score_2, awarded?], ...] or objects
 *                                 { map_id, score_1, score_2, awarded }. awarded = 1 | 2 gives the game to that
 *                                 side (rules breach) whatever the recorded score; the score is stored as is.
 *   walkovers       optional { columns: [round, team_1, team_2, winner], rows: [...] }: league
 *                   walkovers that Toornament does not list. The legacy key
 *                   inferred_walkovers_NOT_in_toornament is read too.
 *
 * aliases.json     { "source spelling": "existing nickname" }, case-insensitive on the key.
 * maps.json        { "<source map id>": "<existing maps.pb2_map_id>" } or
 *                  { "<source map id>": { pb2_map_id, name, thumbnail_url, category } } to create it.
 *                  Without an entry a source map id is looked up in maps.pb2_map_id as is.
 *
 * Rules: players are matched on the trimmed nickname, case-insensitively, keeping the existing
 * spelling; new players get discord_id null. Series format comes from the winner's game wins
 * (1 BO1, 2 BO3, 3 BO5, 4 BO7). A 0-0 series is a check error (not played). A drawn league series (1-1) is stored as status Draw, its format
 * is the smallest that fits the games played (no games: the series total). Odd games (tie or no score) are stored as recorded (empty ones are skipped);
 * the series score stands and they may only account for wins the other games do not. matches.next_match_id is set in a second pass. plazmaburst.match_games.map_id
 * is NOT NULL, so a game with no map, or a map that is not in `maps`, is skipped and listed until the
 * map exists. Existing rows are never overwritten.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const TEAM_COLS = ['name', 'display_name', 'short_sign', 'leader', 'hex', 'logo', 'players']
const MATCH_COLS = ['no', 'stage', 'round', 'bracket_slot', 'team_1', 'team_2', 'series_1', 'series_2', 'scheduled_utc', 'forfeit', 'notes', 'games', 'toornament_match_id']
const WALKOVER_COLS = ['round', 'team_1', 'team_2', 'winner']
const MAP_CATEGORIES = ['arena', 'rails', 'snipers', 'rockets', 'rays', 'snd'] // plazmaburst.map_category
const FORMATS = { 1: 'BO1', 2: 'BO3', 3: 'BO5', 4: 'BO7' }
const KONG = 'supabase_kong_forestwork'
const LOCAL_URL = 'http://127.0.0.1:54421'

export const ci = s => String(s ?? '').trim().toLowerCase()
const isCount = v => Number.isInteger(v) && v >= 0 && v <= 32767
const toInt = v => (typeof v === 'number' ? v : /^\d+$/.test(String(v ?? '').trim()) ? Number(v) : NaN)
const zip = (cols, row) => (Array.isArray(row) ? Object.fromEntries(cols.map((c, i) => [c.replace(/\[.*$/, '').trim(), row[i]])) : row)

export function roundTitle(round) {
  const r = ci(round)
  if (r.startsWith('quarter')) return 'Quarter-Finals'
  if (r.startsWith('semi')) return 'Semi-Finals'
  if (r.startsWith('grand') || /^finals?$/.test(r)) return 'Finals'
  return String(round).trim()
}

export const formatFor = winnerScore => FORMATS[winnerScore] ?? null

// A drawn series has no winner: the smallest format that fits the games played.
export const formatForPlayed = n => (n <= 1 ? 'BO1' : n <= 3 ? 'BO3' : n <= 5 ? 'BO5' : n <= 7 ? 'BO7' : null)

/** Bracket layout for one season's playoff matches: position and links, by index into `matches`. */
export function bracketLayout(matches) {
  const errors = []
  const parsed = matches.map((m, i) => {
    const p = /^#(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(String(m.no ?? '').trim())
    if (!p) errors.push(`${m.no}: bracket number does not parse (want #stage.group.round.match)`)
    return { i, m, round: p ? Number(p[3]) : 0, n: p ? Number(p[4]) : 0 }
  })
  const rounds = [...new Set(parsed.map(p => p.round))].sort((a, b) => a - b)
  const R = rounds.length
  const isThird = p => /3rd|third/i.test(String(p.m.bracket_slot ?? ''))
  const out = matches.map(() => ({ pos: null, next: null, nextLoser: null }))
  const byRound = rounds.map((r, ri) => {
    const all = parsed.filter(p => p.round === r).sort((a, b) => a.n - b.n)
    const main = ri === R - 1 ? all.filter(p => !isThird(p)) : all
    const third = ri === R - 1 ? all.filter(isThird) : []
    const ordered = [...main, ...third]
    ordered.forEach((p, k) => {
      out[p.i].pos = `UB_R${ri + 1}_M${k + 1}`
    })
    return { main, third }
  })
  byRound.forEach(({ main }, ri) => {
    const nxt = byRound[ri + 1]
    if (!nxt) return
    const ratio = main.length / nxt.main.length
    if (ratio !== 1 && ratio !== 2) {
      errors.push(`bracket round ${ri + 1} has ${main.length} matches but round ${ri + 2} has ${nxt.main.length}: links cannot be derived`)
      return
    }
    main.forEach((p, k) => {
      out[p.i].next = nxt.main[ratio === 1 ? k : Math.floor(k / 2)].i
      if (ri + 1 === R - 1 && nxt.third.length) out[p.i].nextLoser = nxt.third[0].i
    })
  })
  return { layout: out, errors }
}

/** Parse and check one season file. Pure: no database. Returns { season, errors, ... }. */
export function parseSeason(raw, file = 'season') {
  const errors = []
  const err = m => errors.push(`${file}: ${m}`)
  const teamCols = raw.teams_columns ?? TEAM_COLS
  const matchCols = raw.matches_columns ?? MATCH_COLS
  if (!Number.isInteger(raw.season)) err('"season" must be an integer')

  const teams = (raw.teams ?? []).map(t => zip(teamCols, t)).map((t) => {
    const hex = String(t.hex ?? '').trim()
    return {
      name: String(t.name ?? '').trim(),
      display: String(t.display_name ?? t.name ?? '').trim(),
      short: String(t.short_sign ?? '').trim(),
      leader: t.leader ? String(t.leader).trim() : null,
      colour: /^#?[0-9a-f]{6}$/i.test(hex) ? `#${hex.replace('#', '').toLowerCase()}` : null,
      hex,
      logo: t.logo ?? null,
      players: (t.players ?? []).map(p => String(p).trim())
    }
  })
  if (!teams.length) err('no teams')
  const byName = new Map()
  const shorts = new Set()
  for (const t of teams) {
    if (!t.name || !t.short) err(`team "${t.name}": name and short_sign are required`)
    if (!t.colour) err(`team "${t.name}": colour "${t.hex}" is not #rrggbb`)
    if (byName.has(t.name)) err(`duplicate team name "${t.name}"`)
    if (shorts.has(t.short)) err(`duplicate short_sign "${t.short}"`)
    if (t.players.some(p => !p)) err(`team "${t.name}": empty player nickname`)
    byName.set(t.name, t)
    shorts.add(t.short)
  }

  const matches = (raw.matches ?? []).map(m => zip(matchCols, m)).map((m) => {
    const games = (m.games ?? []).map(g => (Array.isArray(g)
      ? { map: g[0] ?? null, a: g[1] ?? null, b: g[2] ?? null, awarded: g[3] ?? null }
      : { map: g.map_id ?? g.map ?? null, a: g.score_1 ?? null, b: g.score_2 ?? null, awarded: g.awarded ?? null }))
    return { ...m, games, t1: m.team_1, t2: m.team_2, forfeit: Number(m.forfeit) === 1 }
  })
  const extra = raw.walkovers ?? raw.inferred_walkovers_NOT_in_toornament
  const walkovers = (extra?.rows ?? []).map(r => zip(extra.columns ?? WALKOVER_COLS, r))

  const rows = [] // normalised match list: league + walkovers + playoffs, each with a source label
  for (const m of matches) {
    const label = m.no ?? '(no number)'
    if (!['league', 'playoffs'].includes(m.stage)) err(`${label}: stage "${m.stage}" is not league or playoffs`)
    if (!byName.has(m.t1) || !byName.has(m.t2)) err(`${label}: team "${!byName.has(m.t1) ? m.t1 : m.t2}" is not in teams`)
    else if (m.t1 === m.t2) err(`${label}: a team cannot play itself`)
    if (!m.round) err(`${label}: no round`)
    let status = 'Completed'
    let s1 = toInt(m.series_1)
    let s2 = toInt(m.series_2)
    if (m.forfeit) {
      const [a, b] = [String(m.series_1).toUpperCase(), String(m.series_2).toUpperCase()]
      if (a === 'W' && b === 'F') status = 'Walkover_Red'
      else if (a === 'F' && b === 'W') status = 'Walkover_Blue'
      else err(`${label}: forfeit needs series W/F or F/W, got ${m.series_1}/${m.series_2}`)
      s1 = null
      s2 = null
    } else if (!isCount(s1) || !isCount(s2)) err(`${label}: series scores must be numbers, got ${m.series_1}/${m.series_2}`)
    let format = 'BO3'
    if (status === 'Completed' && isCount(s1) && isCount(s2)) {
      if (s1 === 0 && s2 === 0) err(`${label}: a 0-0 series means not played; remove it, or enter W/F for a walkover`)
      if (s1 === s2 && m.stage === 'league') {
        status = 'Draw'
        format = formatForPlayed(m.games.length || s1 + s2)
      } else format = formatFor(Math.max(s1, s2))
      if (!format) err(`${label}: series ${s1}-${s2} is not a BO1/3/5/7 result`)
      if (m.stage === 'playoffs' && s1 === s2) err(`${label}: a playoff match cannot end ${s1}-${s2}`)
      if (m.games.length && format) checkGames(m, s1, s2, err)
    } else if (m.stage === 'playoffs') format = 'BO5'
    if (m.scheduled_utc && Number.isNaN(Date.parse(m.scheduled_utc))) err(`${label}: scheduled_utc "${m.scheduled_utc}" is not a date`)
    rows.push({ src: label, stage: m.stage, round: m.round, slot: m.bracket_slot, no: m.no, t1: m.t1, t2: m.t2, s1, s2, status, format, date: m.scheduled_utc ? new Date(m.scheduled_utc).toISOString() : null, games: m.games, notes: m.notes ?? null, walkover: status.startsWith('Walkover'), added: false })
  }
  for (const w of walkovers) {
    const label = `walkover ${w.round} ${w.team_1} v ${w.team_2}`
    if (!byName.has(w.team_1) || !byName.has(w.team_2)) {
      err(`${label}: team is not in teams`)
      continue
    }
    if (w.winner !== w.team_1 && w.winner !== w.team_2) {
      err(`${label}: winner "${w.winner}" is neither team`)
      continue
    }
    rows.push({ src: label, stage: 'league', round: w.round, slot: null, no: null, t1: w.team_1, t2: w.team_2, s1: null, s2: null, status: w.winner === w.team_1 ? 'Walkover_Red' : 'Walkover_Blue', format: 'BO3', date: null, games: [], notes: null, walkover: true, added: true })
  }

  const playoffs = rows.filter(r => r.stage === 'playoffs')
  const { layout, errors: be } = bracketLayout(playoffs)
  errors.push(...be.map(e => `${file}: ${e}`))
  playoffs.forEach((r, i) => {
    r.pos = layout[i].pos
    r.nextRow = layout[i].next === null ? null : playoffs[layout[i].next]
    r.nextLoserRow = layout[i].nextLoser === null ? null : playoffs[layout[i].nextLoser]
  })
  for (const r of rows) r.phase = r.stage === 'playoffs' ? roundTitle(r.round) : String(r.round).trim()
  const seen = new Set()
  for (const r of rows) {
    const k = `${r.phase}|${r.t1}|${r.t2}`
    if (seen.has(k)) err(`${r.src}: same pairing twice in "${r.phase}"`)
    seen.add(k)
  }

  const t = raw.tournament ?? {}
  const dates = rows.map(r => r.date).filter(Boolean).sort()
  const listed = /(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})/.exec(raw.toornament?.listed_dates ?? '')
  const starts = t.starts ?? dates[0] ?? (listed && `${listed[1]}T00:00:00Z`)
  const ends = t.ends ?? dates.at(-1) ?? (listed && `${listed[2]}T00:00:00Z`)
  if (!starts || !ends || Number.isNaN(Date.parse(starts)) || Number.isNaN(Date.parse(ends))) err('no usable start/end dates (match dates, tournament.starts/ends or toornament.listed_dates)')
  return {
    season: raw.season,
    errors,
    teams,
    rows,
    tournament: {
      title: t.title ?? `Plazma League Season ${raw.season}`,
      tier: t.tier ?? 'S',
      region: t.region ?? 'Americas',
      organizer: t.organizer ?? 'Plazma League Staffs',
      created_at: starts ? new Date(starts).toISOString() : null,
      updates_at: ends ? new Date(ends).toISOString() : null
    }
  }
}

// Game scores must agree with the series. A game awarded to a side counts for that side whatever the
// recorded score (kept as recorded). An odd game (tie or no score) decides nothing by itself: the
// series score stands (PO ruling), so odd games may only account for the wins the decisive games do not.
function checkGames(m, s1, s2, err) {
  let w1 = 0
  let w2 = 0
  let odd = 0
  m.games.forEach((g, i) => {
    if (g.awarded !== null && g.awarded !== 1 && g.awarded !== 2) return err(`${m.no} game ${i + 1}: awarded must be 1 or 2, got ${g.awarded}`)
    if (g.awarded) {
      if (g.awarded === 1) w1++
      else w2++
      return
    }
    const has = g.a !== null || g.b !== null
    if (has && (!isCount(g.a) || !isCount(g.b))) return err(`${m.no} game ${i + 1}: scores must be numbers, got ${g.a}/${g.b}`)
    if (!has || g.a === g.b) odd++
    else if (g.a > g.b) w1++
    else w2++
  })
  if (w1 > s1 || w2 > s2 || s1 - w1 + (s2 - w2) !== odd) err(`${m.no}: games give ${w1}-${w2} with ${odd} odd game(s) but the series is ${s1}-${s2}`)
}

/** Parse every season file in `dir`, plus aliases.json and maps.json. Throws on unreadable JSON. */
export function loadSource(dir) {
  const read = f => JSON.parse(readFileSync(join(dir, f), 'utf8'))
  const seasons = []
  for (const f of readdirSync(dir).filter(f => f.endsWith('.json') && !['aliases.json', 'maps.json'].includes(f)).sort()) {
    const raw = read(f)
    if (raw && 'season' in raw) seasons.push({ file: f, raw })
  }
  const opt = f => (existsSync(join(dir, f)) ? read(f) : {})
  return { seasons, aliases: opt('aliases.json'), maps: opt('maps.json') }
}

/**
 * Turn a parsed season into a plan against the current database state.
 * ctx: { players:[{id,nickname}], maps:[{id,pb2_map_id}], aliases, mapSpecs,
 *        snap:{ tournament, teams, members, matches, games } }   (snap rows are raw table rows)
 */
export function buildPlan(s, ctx) {
  const errors = [...s.errors]
  const warnings = []
  const snap = ctx.snap ?? { tournament: null, teams: [], members: [], matches: [], games: [] }
  const aliasOf = new Map(Object.entries(ctx.aliases ?? {}).map(([k, v]) => [ci(k), String(v).trim()]))
  const usedAlias = new Set()
  const dbByCi = new Map(ctx.players.map(p => [ci(p.nickname), p]))
  const sourceCi = new Set(s.teams.flatMap(t => [...t.players, t.leader].filter(Boolean).map(ci)))
  const fresh = new Map() // ci -> spelling
  const matched = new Map() // source spelling -> existing nickname (any difference in spelling)
  const caseOnly = []
  const aliased = []

  const resolve = (raw) => {
    const name = raw.trim()
    let canon = name
    if (aliasOf.has(ci(name))) {
      usedAlias.add(ci(name))
      canon = aliasOf.get(ci(name))
      if (!dbByCi.has(ci(canon)) && !sourceCi.has(ci(canon))) errors.push(`alias "${name}" -> "${canon}": no such player in the database or the source`)
      aliased.push({ source: name, existing: canon })
    }
    const hit = dbByCi.get(ci(canon))
    if (hit) {
      if (hit.nickname !== name && ci(hit.nickname) === ci(name) && !aliasOf.has(ci(name)) && !caseOnly.some(c => c.source === name)) caseOnly.push({ source: name, existing: hit.nickname })
      matched.set(ci(canon), hit)
      return { key: ci(canon), nickname: hit.nickname, existingId: hit.id }
    }
    if (!fresh.has(ci(canon))) fresh.set(ci(canon), canon)
    else if (fresh.get(ci(canon)) !== canon) warnings.push(`case variants in the source for one new player: "${fresh.get(ci(canon))}" / "${canon}" (kept the first)`)
    return { key: ci(canon), nickname: fresh.get(ci(canon)), existingId: null }
  }

  const existingTeam = new Map(snap.teams.map(t => [t.short_sign, t]))
  const members = []
  const nickTeams = new Map()
  const teamPlans = s.teams.map((t) => {
    const roster = new Map()
    for (const p of t.players) {
      const r = resolve(p)
      roster.set(r.key, { ...r, role: 'player' })
    }
    if (t.leader) {
      const r = resolve(t.leader)
      if (!roster.has(r.key)) warnings.push(`${s.tournament.title} / ${t.display}: leader "${t.leader}" is not on the roster, added as manager only`)
      roster.set(r.key, { ...r, role: 'manager' })
    }
    for (const [k, r] of roster) {
      members.push({ team: t.short, ...r })
      nickTeams.set(k, [...(nickTeams.get(k) ?? []), t.display])
    }
    const ex = existingTeam.get(t.short)
    return { short: t.short, name: t.display, colour: t.colour, logo: t.logo, existingId: ex?.id ?? null }
  })
  for (const [k, ts] of nickTeams) if (ts.length > 1) warnings.push(`"${fresh.get(k) ?? matched.get(k)?.nickname ?? k}" is on ${ts.length} teams: ${ts.join(', ')}`)
  for (const k of aliasOf.keys()) if (!usedAlias.has(k)) warnings.push(`alias "${k}" is not used in ${s.tournament.title}`)

  const shortById = new Map(snap.teams.map(t => [t.id, t.short_sign]))
  const existingMatch = new Map(snap.matches.map(m => [`${m.phase_tag}|${shortById.get(m.red_team_id)}|${shortById.get(m.blue_team_id)}`, m]))
  const exMemberKeys = new Set(snap.members.map(m => `${m.team_id}:${m.player_id}`))
  const exGameKeys = new Set(snap.games.map(g => `${g.match_id}#${g.game_number}`))
  const shortOf = new Map(s.teams.map(t => [t.name, t.short]))
  const mapByPb2 = new Map(ctx.maps.map(m => [ci(m.pb2_map_id), m]))
  const mapSpecs = ctx.mapSpecs ?? {}
  const unmatchedMaps = new Set()
  const mapsToCreate = new Map()
  const skipped = []

  const resolveMap = (id) => {
    if (!id) return null
    const spec = mapSpecs[id]
    const pb2 = typeof spec === 'string' ? spec : spec?.pb2_map_id ?? id
    const hit = mapByPb2.get(ci(pb2))
    if (hit) return { id: hit.id, pb2 }
    if (spec && typeof spec === 'object') {
      for (const f of ['pb2_map_id', 'name', 'thumbnail_url', 'category']) if (!spec[f]) errors.push(`maps.json "${id}": ${f} is required to create a map`)
      if (spec.category && !MAP_CATEGORIES.includes(spec.category)) errors.push(`maps.json "${id}": category "${spec.category}" is not one of ${MAP_CATEGORIES.join(', ')}`)
      mapsToCreate.set(ci(spec.pb2_map_id), { pb2_map_id: spec.pb2_map_id, name: spec.name, thumbnail_url: spec.thumbnail_url, category: spec.category })
      return { id: null, pb2: spec.pb2_map_id }
    }
    return null
  }

  const matchKey = r => `${r.phase}|${shortOf.get(r.t1)}|${shortOf.get(r.t2)}`
  const matchPlans = s.rows.map((r) => {
    const key = matchKey(r)
    const ex = existingMatch.get(key)
    const games = []
    r.games.forEach((g, i) => {
      const n = i + 1
      if (g.a === null && g.b === null) return skipped.push(`${r.src} game ${n}: no score recorded`)
      if (!g.map) return skipped.push(`${r.src} game ${n}: no map in the source`)
      const map = resolveMap(g.map)
      if (!map) {
        unmatchedMaps.add(g.map)
        return skipped.push(`${r.src} game ${n}: map "${g.map}" not in maps`)
      }
      games.push({ n, map, red: g.a, blue: g.b, exists: !!ex && exGameKeys.has(`${ex.id}#${n}`) })
    })
    return {
      key, src: r.src, phase: r.phase, red: shortOf.get(r.t1), blue: shortOf.get(r.t2), pos: r.pos ?? null, status: r.status, walkover: r.walkover, added: r.added,
      row: { phase_tag: r.phase, red_team_score: r.s1, blue_team_score: r.s2, scheduled_at: r.date, completed_at: ['Completed', 'Draw'].includes(r.status) ? r.date : null, status: r.status, format: r.format, bracket_position: r.pos ?? null },
      nextKey: r.nextRow ? matchKey(r.nextRow) : null,
      nextLoserKey: r.nextLoserRow ? matchKey(r.nextLoserRow) : null,
      existing: ex ?? null,
      games
    }
  })

  const t = snap.tournament
  return {
    season: s.season,
    errors,
    warnings,
    tournament: { row: s.tournament, existing: t ?? null },
    teams: teamPlans,
    members: members.map(m => ({ ...m, exists: !!(existingTeam.get(m.team) && m.existingId && exMemberKeys.has(`${existingTeam.get(m.team).id}:${m.existingId}`)) })),
    newPlayers: [...fresh.values()],
    matchedPlayers: [...matched.values()].map(p => p.nickname),
    caseOnly,
    aliased,
    mapsToCreate: [...mapsToCreate.values()],
    matches: matchPlans,
    skipped,
    unmatchedMaps: [...unmatchedMaps],
    logos: s.teams.filter(x => x.logo).map(x => ({ short: x.short, source: x.logo }))
  }
}

/** Count what a plan would write. */
export function planCounts(p) {
  const created = {
    tournament: p.tournament.existing ? 0 : 1,
    teams: p.teams.filter(t => !t.existingId).length,
    players: p.newPlayers.length,
    members: p.members.filter(m => !m.exists).length,
    maps: p.mapsToCreate.length,
    matches: p.matches.filter(m => !m.existing).length,
    games: p.matches.flatMap(m => m.games).filter(g => !g.exists).length
  }
  return { created, total: Object.values(created).reduce((a, b) => a + b, 0) }
}

// ---------------------------------------------------------------------------- database

function makeApi(base, key) {
  const headers = (schema, extra = {}) => ({ 'apikey': key, 'Authorization': `Bearer ${key}`, 'Accept-Profile': schema, 'Content-Profile': schema, 'Content-Type': 'application/json', ...extra })
  const call = async (method, path, body, extra) => {
    const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: headers('plazmaburst', extra), body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} -> ${res.status} ${text.slice(0, 300)}`)
    return text ? JSON.parse(text) : []
  }
  return {
    async all(path) {
      const rows = []
      for (let from = 0; ; from += 1000) {
        const page = await call('GET', path, undefined, { 'Range-Unit': 'items', 'Range': `${from}-${from + 999}` })
        rows.push(...page)
        if (page.length < 1000) return rows
      }
    },
    insert: (table, rows) => (rows.length ? call('POST', table, rows, { Prefer: 'return=representation' }) : Promise.resolve([])),
    patch: (table, id, body) => call('PATCH', `${table}?id=eq.${id}`, body)
  }
}

function localKey() {
  const r = spawnSync('docker', ['exec', KONG, 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
  const key = (r.stdout ?? '').match(/sb_secret_[A-Za-z0-9_-]+/)?.[0]
  if (!key) throw new Error(`cannot read the local service key from ${KONG}:/home/kong/kong.yml (is the stack up? pnpm db:start)`)
  return key
}

async function snapshot(api, title) {
  const tournament = (await api.all(`tournaments?title=eq.${encodeURIComponent(title)}&select=*`))[0] ?? null
  const snap = { tournament, teams: [], members: [], matches: [], games: [] }
  if (!tournament) return snap
  snap.teams = await api.all(`teams?tournament_id=eq.${tournament.id}&select=*`)
  snap.matches = await api.all(`matches?tournament_id=eq.${tournament.id}&select=*`)
  if (snap.teams.length) snap.members = await api.all(`team_members?team_id=in.(${snap.teams.map(t => t.id).join(',')})&select=team_id,player_id,role`)
  if (snap.matches.length) snap.games = await api.all(`match_games?match_id=in.(${snap.matches.map(m => m.id).join(',')})&select=match_id,game_number`)
  return snap
}

async function apply(api, p) {
  const n = { tournament: 0, teams: 0, players: 0, members: 0, maps: 0, matches: 0, games: 0, links: 0 }
  let tid = p.tournament.existing?.id
  if (!tid) {
    tid = (await api.insert('tournaments', [p.tournament.row]))[0].id
    n.tournament = 1
  }

  const teamId = new Map(p.teams.filter(t => t.existingId).map(t => [t.short, t.existingId]))
  const newTeams = p.teams.filter(t => !t.existingId)
  const made = await api.insert('teams', newTeams.map(t => ({ tournament_id: tid, name: t.name, short_sign: t.short, colour: t.colour })))
  made.forEach(t => teamId.set(t.short_sign, t.id))
  n.teams = made.length

  const playerId = new Map(p.members.filter(m => m.existingId).map(m => [m.key, m.existingId]))
  const nickKey = new Map(p.members.map(m => [m.nickname, m.key]))
  const newPlayers = await api.insert('players', p.newPlayers.map(nickname => ({ nickname })))
  newPlayers.forEach(x => playerId.set(nickKey.get(x.nickname), x.id))
  n.players = newPlayers.length
  n.members = (await api.insert('team_members', p.members.filter(m => !m.exists).map(m => ({ team_id: teamId.get(m.team), player_id: playerId.get(m.key), role: m.role })))).length

  const mapId = new Map()
  for (const m of await api.insert('maps', p.mapsToCreate)) mapId.set(ci(m.pb2_map_id), m.id)
  n.maps = mapId.size

  const todo = p.matches.filter(m => !m.existing)
  const ids = new Map(p.matches.filter(m => m.existing).map(m => [m.key, m.existing.id]))
  const rows = await api.insert('matches', todo.map(m => ({ tournament_id: tid, red_team_id: teamId.get(m.red), blue_team_id: teamId.get(m.blue), ...m.row })))
  rows.forEach((r, i) => ids.set(todo[i].key, r.id))
  n.matches = rows.length

  const current = new Map(p.matches.filter(m => m.existing).map(m => [m.key, m.existing]))
  for (const m of p.matches) {
    const have = current.get(m.key) ?? { next_match_id: null, next_loser_match_id: null }
    const patch = {}
    if (m.nextKey && !have.next_match_id) patch.next_match_id = ids.get(m.nextKey)
    if (m.nextLoserKey && !have.next_loser_match_id) patch.next_loser_match_id = ids.get(m.nextLoserKey)
    if (Object.keys(patch).length) {
      await api.patch('matches', ids.get(m.key), patch)
      n.links++
    }
  }

  const games = p.matches.flatMap(m => m.games.filter(g => !g.exists).map(g => ({ match_id: ids.get(m.key), game_number: g.n, map_id: g.map.id ?? mapId.get(ci(g.map.pb2)), red_team_score: g.red, blue_team_score: g.blue })))
  n.games = (await api.insert('match_games', games)).length
  return n
}

// ---------------------------------------------------------------------------- CLI

const list = (title, items, max = 200) => {
  if (!items.length) return
  console.log(`  ${title} (${items.length}):`)
  for (const i of items.slice(0, max)) console.log(`    - ${i}`)
  if (items.length > max) console.log(`    ... ${items.length - max} more`)
}

function printPlan(p, verbose) {
  const { created } = planCounts(p)
  const sum = p.matches.length
  console.log(`\n== ${p.tournament.row.title} (${p.tournament.existing ? 'exists' : 'new'}), ${p.tournament.row.created_at.slice(0, 10)} to ${p.tournament.row.updates_at.slice(0, 10)}`)
  console.log(`  teams ${p.teams.length} (create ${created.teams}) | members ${p.members.length} (create ${created.members}, managers ${p.members.filter(m => m.role === 'manager').length})`)
  console.log(`  players: ${p.matchedPlayers.length} matched, ${p.newPlayers.length} new`)
  console.log(`  matches ${sum} (create ${created.matches}; walkovers ${p.matches.filter(m => m.walkover).length}, of which ${p.matches.filter(m => m.added).length} added from the walkovers list)`)
  console.log(`  games ${p.matches.reduce((a, m) => a + m.games.length, 0)} loadable (create ${created.games}), skipped ${p.skipped.length}`)
  if (p.mapsToCreate.length) list('maps to create', p.mapsToCreate.map(m => m.pb2_map_id))
  list('new players', p.newPlayers)
  list('case-only matches (source -> existing spelling)', p.caseOnly.map(c => `${c.source} -> ${c.existing}`))
  list('aliases applied', p.aliased.map(c => `${c.source} -> ${c.existing}`))
  list('unmatched map ids (supply in maps.json)', p.unmatchedMaps)
  list('skipped games', p.skipped, verbose ? 1000 : 25)
  list('logos to upload by hand, teams.logo stays null', p.logos.map(l => `${l.short}: ${l.source}`))
  list('warnings', p.warnings)
  if (verbose) list('matches', p.matches.map(m => `${m.phase} ${m.red} v ${m.blue} ${m.status}${m.pos ? ` ${m.pos}` : ''}${m.existing ? ' (exists)' : ''}`), 1000)
}

export async function main(argv) {
  const opt = { target: 'local' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--source') opt.source = argv[++i]
    else if (a === '--target') opt.target = argv[++i]
    else if (a === '--apply') opt.apply = true
    else if (a === '--dry-run') opt.dry = true
    else if (a === '--confirm-production') opt.confirm = true
    else if (a === '--verbose') opt.verbose = true
    else throw new Error(`unknown argument ${a}`)
  }
  if (!opt.source) throw new Error('usage: pb2-import.mjs --source <dir> [--target local|prod] [--dry-run|--apply] [--confirm-production] [--verbose]')
  if (opt.apply && opt.dry) throw new Error('--apply and --dry-run exclude each other')
  if (!['local', 'prod'].includes(opt.target)) throw new Error('--target must be local or prod')

  let url = LOCAL_URL
  let key
  if (opt.target === 'prod') {
    if (!opt.confirm) throw new Error('--target prod needs --confirm-production')
    url = process.env.SUPABASE_URL
    key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) throw new Error('--target prod needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment (.env is never read)')
  }

  const src = loadSource(opt.source)
  if (!src.seasons.length) throw new Error(`no season files in ${opt.source}`)
  const parsed = src.seasons.map(s => parseSeason(s.raw, s.file))
  if (opt.target === 'local') key = localKey()
  const api = makeApi(url, key)
  console.log(`target ${opt.target} (${url}), ${opt.apply ? 'APPLY' : 'dry run'}, ${parsed.length} season file(s)`)

  const maps = await api.all('maps?select=id,pb2_map_id')
  const players = await api.all('players?select=id,nickname')
  const plans = []
  // Plan pass: all seasons, nothing written. Players new in an earlier season count as existing in the next.
  for (const s of parsed) {
    const snap = await snapshot(api, s.tournament.title)
    const plan = buildPlan(s, { players, maps, aliases: src.aliases, mapSpecs: src.maps, snap })
    plan.newPlayers.forEach(nickname => players.push({ id: null, nickname }))
    plans.push(plan)
    printPlan(plan, opt.verbose)
  }
  const errors = plans.flatMap(p => p.errors)
  if (errors.length) {
    console.error(`\nCHECKS FAILED (${errors.length}), nothing written:`)
    for (const e of errors) console.error(`  - ${e}`)
    return 1
  }
  console.log('\nchecks passed')
  if (!opt.apply) return (console.log('dry run: nothing written (use --apply)'), 0)

  // Write pass: re-read the database per season so the second season sees the first one's rows.
  let changes = 0
  for (const s of parsed) {
    const fresh = await api.all('players?select=id,nickname')
    const plan = buildPlan(s, { players: fresh, maps: await api.all('maps?select=id,pb2_map_id'), aliases: src.aliases, mapSpecs: src.maps, snap: await snapshot(api, s.tournament.title) })
    if (plan.errors.length) throw new Error(`checks failed on the rebuilt plan for ${s.tournament.title}: ${plan.errors.join('; ')}`)
    const n = await apply(api, plan)
    const total = Object.values(n).reduce((a, b) => a + b, 0)
    changes += total
    console.log(`${s.tournament.title}: ${JSON.stringify(n)} -> ${total} change(s)`)
  }
  console.log(`\ntotal changes: ${changes}`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((c) => {
    process.exitCode = c
  }, (e) => {
    console.error(`error: ${e.message}`)
    process.exitCode = 2
  })
}
