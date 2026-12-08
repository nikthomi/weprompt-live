import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, makeSession, svc, type Db } from './harness'

let db: Db
beforeEach(async () => { db = await createDb() })

const state = async (id: string) => (await svc(db, `select live_public_state($1) as r`, [id]))[0].r as { noJoin: boolean }

describe('Sessions ohne Teilnahme (noJoin)', () => {
  it('gilt nur, wenn alle Fragen von der Kursleitung gefüllt werden', async () => {
    expect((await state((await makeSession(db, [{ type: 'board' }])).id)).noJoin).toBe(true)
    expect((await state((await makeSession(db, [{ type: 'board' }, { type: 'wordcloud', config: { teacherOnly: true } }])).id)).noJoin).toBe(true)
    expect((await state((await makeSession(db, [{ type: 'board' }, { type: 'yesno' }])).id)).noJoin).toBe(false)
    expect((await state((await makeSession(db, [{ type: 'wordcloud' }])).id)).noJoin).toBe(false)
    expect((await state((await makeSession(db, [])).id)).noJoin).toBe(false)
  })
})
