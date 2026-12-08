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
    const next = arrayMove(order, from, to)
    setOrder(next)
    start(() => reorderSessions(next.map(s => s.id)))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={order.map(s => s.id)} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-3">
          {order.map((s, i) => (
            <SortableSession key={s.id} item={s} number={i + 1} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}

function SortableSession({ item, number }: { item: SessionItem; number: number }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex items-center gap-3 rounded-[var(--radius-card)] bg-white p-4 pr-5 md:gap-4 md:pr-6 ${isDragging ? 'relative z-10 ring-2 ring-black' : ''}`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="flex h-10 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg hover:bg-mist active:cursor-grabbing"
        aria-label={`Session «${item.title}» verschieben`}
        {...attributes}
        {...listeners}
      >
        <svg width="12" height="20" viewBox="0 0 12 20" fill="currentColor" aria-hidden><circle cx="3" cy="4" r="1.8" /><circle cx="9" cy="4" r="1.8" /><circle cx="3" cy="10" r="1.8" /><circle cx="9" cy="10" r="1.8" /><circle cx="3" cy="16" r="1.8" /><circle cx="9" cy="16" r="1.8" /></svg>
      </button>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber font-[family-name:var(--font-brand)] text-[17px] font-bold">{number}</span>
      <div className="min-w-0 flex-1">{item.content}</div>
    </li>
  )
}
