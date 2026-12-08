import { beforeEach, describe, expect, it } from 'vitest'
import { as, createDb, makeAdmin, makeUser, sys, type Db } from './harness'

let db: Db
beforeEach(async () => { db = await createDb() })

const add = async (title: string) => (await sys(db, `insert into live_sessions (title) values ($1) returning id`, [title]))[0].id as string
const order = async () => (await sys(db, `select title from live_sessions where status <> 'archived' order by sort_order, created_at desc`)).map(r => r.title)

describe('Reihenfolge der Sessions', () => {
  it('hängt neue Sessions ans Ende', async () => {
    await add('A'); await add('B'); await add('C')
    expect(await order()).toEqual(['A', 'B', 'C'])
  })

  it('speichert die Reihenfolge für Admins', async () => {
    const admin = await makeAdmin(db, 'mod@weprompt.ch')
    const a = await add('A'), b = await add('B'), c = await add('C')
    await as(db, admin, `select live_reorder_sessions($1)`, [[c, a, b]])
    expect(await order()).toEqual(['C', 'A', 'B'])
  })

  it('ignoriert Personen ohne Admin-Rolle', async () => {
    const user = await makeUser(db, 'neu@weprompt.ch')
    const a = await add('A'), b = await add('B')
    await as(db, user, `select live_reorder_sessions($1)`, [[b, a]])
    expect(await order()).toEqual(['A', 'B'])
  })

  it('stellt wiederhergestellte Sessions ans Ende', async () => {
    const a = await add('A'); await add('B'); await add('C')
    await sys(db, `update live_sessions set status = 'archived' where id = $1`, [a])
    expect(await order()).toEqual(['B', 'C'])
    await sys(db, `update live_sessions set status = 'draft' where id = $1`, [a])
    expect(await order()).toEqual(['B', 'C', 'A'])
  })
})
