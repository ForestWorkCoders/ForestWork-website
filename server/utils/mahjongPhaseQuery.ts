// ?phase= of the three tournament stats endpoints: one group_tag, or a comma list of them (all tables of a phase).
// The RPCs split it with string_to_array(p_phase, ','). Tags are letters, digits, _ and -, up to 16 characters.
const TAG = '[A-Za-z0-9_-]{1,16}'
const PHASE_LIST = new RegExp(`^${TAG}(,${TAG}){0,15}$`)

export const isPhaseList = (v: unknown): v is string => typeof v === 'string' && PHASE_LIST.test(v)

// undefined when the query has no phase; 400 when it is not a tag list
export function phaseQuery(event: Parameters<typeof getQuery>[0]): string | undefined {
    const { phase } = getQuery(event)
    if (phase !== undefined && !isPhaseList(phase)) throw createError({ statusCode: 400, statusMessage: 'Invalid phase' })
    return phase
}
