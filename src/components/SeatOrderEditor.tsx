// โหมดนั่งต่อหน้ากัน: Host ลากเรียงลำดับคนถามตามที่นั่งรอบวง (คนอื่นเห็นอย่างเดียว)
import { useEffect, useState } from 'react';
import { GripVertical } from 'lucide-react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useI18n } from '@/lib/i18n';

interface Props {
  order: string[];                       // uid ตามลำดับที่นั่ง (effectiveSeatOrder)
  nameOf: (uid: string) => string;
  editable: boolean;                     // Host เท่านั้น
  onChange: (order: string[]) => unknown;
}

function Row({ uid, index, name, editable }: { uid: string; index: number; name: string; editable: boolean }) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: uid,
    disabled: !editable,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex min-h-12 items-center gap-3 rounded-2xl border bg-card px-3 ${
        isDragging ? 'z-10 border-primary shadow-lg' : 'border-border'
      }`}
    >
      <span className="w-6 text-center font-mono text-sm text-primary">{index + 1}</span>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {editable && (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t('seats.drag', { name })}
          className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-xl text-muted-foreground active:cursor-grabbing"
        >
          <GripVertical aria-hidden className="size-5" />
        </button>
      )}
    </li>
  );
}

export function SeatOrderEditor({ order, nameOf, editable, onChange }: Props) {
  const { t } = useI18n();
  const [local, setLocal] = useState(order);
  // ตามค่าจาก server เมื่อมีคนเข้า/ออก หรือ Host เครื่องอื่นเรียงใหม่
  const key = order.join(',');
  useEffect(() => setLocal(order), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const next = arrayMove(local, local.indexOf(String(active.id)), local.indexOf(String(over.id)));
    setLocal(next);
    void onChange(next);
  };

  return (
    <section className="space-y-2">
      <div>
        <h2 className="font-semibold">{t('seats.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('seats.hint')}</p>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={local} strategy={verticalListSortingStrategy}>
          <ol className="space-y-2">
            {local.map((uid, i) => (
              <Row key={uid} uid={uid} index={i} name={nameOf(uid)} editable={editable} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </section>
  );
}
