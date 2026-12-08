'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { reorderSessions } from './actions'

export type SessionItem = { id: string; title: string; content: ReactNode }

/** Sortierbare Liste der aktuellen Sessions: Nummer, Griff, sofort gespeichert. */
export function SessionList({ items }: { items: SessionItem[] }) {
  const [order, setOrder] = useState(items)
  const [, start] = useTransition()
  // Neue Daten vom Server übernehmen (nach Anlegen, Archivieren, Löschen).
  const [synced, setSynced] = useState(items)
  if (synced !== items) {
    setSynced(items)
    setOrder(items)
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return
    const from = order.findIndex(s => s.id === e.active.id)
    const to = order.findIndex(s => s.id === e.over!.id)
    move(from, to)
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= order.length) return
    const next = arrayMove(order, from, to)
    setOrder(next)
    start(() => reorderSessions(next.map(s => s.id)))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={order.map(s => s.id)} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-3">
          {order.map((s, i) => (
            <SortableSession key={s.id} item={s} number={i + 1} first={i === 0} last={i === order.length - 1}
              onUp={() => move(i, i - 1)} onDown={() => move(i, i + 1)} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}

function SortableSession({ item, number, first, last, onUp, onDown }: {
  item: SessionItem
  number: number
  first: boolean
  last: boolean
  onUp: () => void
  onDown: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex items-center gap-2 rounded-[var(--radius-card)] bg-white py-3 pl-2 pr-5 md:gap-3 md:pr-6 ${isDragging ? 'relative z-10 ring-2 ring-black' : ''}`}
    >
      <div className="flex shrink-0 flex-col items-center">
        <button type="button" onClick={onUp} disabled={first} aria-label={`«${item.title}» nach oben`}
          className="flex h-7 w-9 items-center justify-center rounded-lg text-gray hover:bg-mist hover:text-black disabled:invisible">
          <svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M1 7l5-5 5 5" /></svg>
        </button>
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="flex h-10 w-9 cursor-grab touch-none items-center justify-center rounded-lg hover:bg-mist active:cursor-grabbing"
          aria-label={`Session «${item.title}» verschieben`}
          {...attributes}
          {...listeners}
        >
          <svg width="12" height="20" viewBox="0 0 12 20" fill="currentColor" aria-hidden><circle cx="3" cy="4" r="1.8" /><circle cx="9" cy="4" r="1.8" /><circle cx="3" cy="10" r="1.8" /><circle cx="9" cy="10" r="1.8" /><circle cx="3" cy="16" r="1.8" /><circle cx="9" cy="16" r="1.8" /></svg>
        </button>
        <button type="button" onClick={onDown} disabled={last} aria-label={`«${item.title}» nach unten`}
          className="flex h-7 w-9 items-center justify-center rounded-lg text-gray hover:bg-mist hover:text-black disabled:invisible">
          <svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M1 1l5 5 5-5" /></svg>
        </button>
      </div>
      <span className="w-8 shrink-0 text-center font-[family-name:var(--font-brand)] text-[28px] font-semibold tabular-nums text-violett md:w-10" aria-label={`Nummer ${number}`}>{number}</span>
      <div className="min-w-0 flex-1">{item.content}</div>
    </li>
  )
}
