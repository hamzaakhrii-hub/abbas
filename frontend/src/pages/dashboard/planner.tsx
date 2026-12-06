import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  LuCalendarDays, LuCalendarPlus, LuCheck, LuChevronLeft, LuChevronRight, LuCircleAlert, LuClock, LuEraser, LuFlag, LuListChecks,
  LuListTodo, LuMapPin, LuPencil, LuPlus, LuTrash2, LuSparkles, LuArrowRight,
} from 'react-icons/lu';
import { useApi, useForm } from '../../lib/hooks';
import { del, post, put } from '../../lib/api';
import { fmtDate, todayStr } from '../../lib/format';
import { Link } from '../../lib/router';
import { useAuth } from '../../lib/auth';
import { Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, IconButton, Input, LoadingBlock, Modal, PageHeader, Select, Tabs, Textarea, cx, useAction, useToast } from '../../components/ui';

// ---------------- date helpers (local calendar dates as YYYY-MM-DD) ----------------
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s: string, n: number) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a: string, b: string) => Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86400000);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function relDay(date: string, today: string) {
  const n = daysBetween(today, date);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return `In ${n} days`;
  if (n < -1) return `${-n} days ago`;
  return fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
}

// ======================================================================
// TO-DO LIST
// ======================================================================
interface Todo { id: number; title: string; notes: string; due_date: string | null; priority: 'low' | 'normal' | 'high'; is_done: number; done_at: string | null; created_at: string }
type TodoFilter = 'all' | 'today' | 'upcoming' | 'overdue' | 'done';

const PRIORITY: Record<Todo['priority'], { label: string; cls: string; dot: string }> = {
  high: { label: 'High', cls: 'text-red-600 bg-red-50 ring-red-200', dot: 'bg-red-500' },
  normal: { label: 'Normal', cls: 'text-sky-700 bg-sky-50 ring-sky-200', dot: 'bg-sky-500' },
  low: { label: 'Low', cls: 'text-slate-500 bg-slate-50 ring-slate-200', dot: 'bg-slate-400' },
};

export function TodoPage() {
  const { data, loading, reload, setData } = useApi<Todo[]>('/api/todos');
  const [filter, setFilter] = useState<TodoFilter>('all');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [priority, setPriority] = useState<Todo['priority']>('normal');
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<Todo | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const toast = useToast();
  const act = useAction();
  const inputRef = useRef<HTMLInputElement>(null);
  const today = todayStr();
  const role = useAuth().user?.role;

  const list = data ?? [];
  const open = list.filter((t) => !t.is_done);
  const counts = {
    all: open.length,
    today: open.filter((t) => t.due_date === today).length,
    upcoming: open.filter((t) => t.due_date && t.due_date > today).length,
    overdue: open.filter((t) => t.due_date && t.due_date < today).length,
    done: list.length - open.length,
  };
  const shown = list.filter((t) => filter === 'done' ? t.is_done : !t.is_done && (
    filter === 'all' || (filter === 'today' && t.due_date === today) || (filter === 'upcoming' && !!t.due_date && t.due_date > today) || (filter === 'overdue' && !!t.due_date && t.due_date < today)));
  const progress = list.length ? Math.round((counts.done / list.length) * 100) : 0;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { inputRef.current?.focus(); return; }
    setAdding(true);
    try {
      await post('/api/todos', { title, due_date: due || null, priority });
      setTitle(''); setDue(''); setPriority('normal'); reload(); inputRef.current?.focus();
    } catch (err: any) { toast(err.message, 'error'); } finally { setAdding(false); }
  };
  const toggle = async (t: Todo) => {
    setData((d) => d?.map((x) => (x.id === t.id ? { ...x, is_done: t.is_done ? 0 : 1 } : x)) ?? d);
    await act(() => put(`/api/todos/${t.id}`, { is_done: !t.is_done }));
    reload();
    if (!t.is_done) toast('Nice work — task completed');
  };
  const remove = async (t: Todo) => {
    setData((d) => d?.filter((x) => x.id !== t.id) ?? d);
    await act(() => del(`/api/todos/${t.id}`), 'Task deleted');
    reload();
  };

  return (
    <>
      <PageHeader title="To-do list" subtitle="Your personal tasks. Tasks with a date also show on your calendar." actions={counts.done > 0 && <Button variant="outline" icon={LuEraser} onClick={() => setConfirmClear(true)}>Clear completed</Button>} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-4">
          <form onSubmit={add} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sky-100 text-brand"><LuPlus /></span>
              <input ref={inputRef} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Add a task… e.g. Prepare Class 5 test paper"
                className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-navy outline-none placeholder:text-slate-400" aria-label="New task" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" className="input h-10 w-[150px] py-1 text-sm" />
              <select value={priority} onChange={(e) => setPriority(e.target.value as Todo['priority'])} aria-label="Priority" className="input select-input h-10 w-[110px] py-1 text-sm">
                <option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
              </select>
              <Button type="submit" loading={adding} icon={LuPlus}>Add</Button>
            </div>
          </form>

          <Tabs<TodoFilter> value={filter} onChange={setFilter} tabs={[
            { id: 'all', label: 'All open', count: counts.all }, { id: 'today', label: 'Today', count: counts.today },
            { id: 'upcoming', label: 'Upcoming', count: counts.upcoming }, { id: 'overdue', label: 'Overdue', count: counts.overdue }, { id: 'done', label: 'Completed', count: counts.done },
          ]} />

          {loading && !data ? <LoadingBlock /> : !shown.length ? (
            <Card><EmptyState icon={filter === 'done' ? LuListChecks : LuListTodo}
              title={filter === 'done' ? 'Nothing completed yet' : filter === 'overdue' ? 'Nothing overdue' : list.length ? 'All clear here' : 'Your list is empty'}
              message={filter === 'overdue' ? 'You are on top of things.' : list.length ? 'Try another tab.' : 'Add your first task above. Give it a date and it appears on your calendar too.'} /></Card>
          ) : (
            <ul className="space-y-2">
              {shown.map((t, i) => {
                const overdue = !t.is_done && t.due_date && t.due_date < today;
                const isToday = !t.is_done && t.due_date === today;
                return (
                  <li key={t.id} className={cx('group card page-enter flex items-start gap-3 p-4 transition', !!t.is_done && 'opacity-70')} style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }}>
                    <button onClick={() => toggle(t)} aria-label={t.is_done ? 'Mark as not done' : 'Mark as done'}
                      className={cx('todo-check mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition',
                        t.is_done ? 'border-emerald-500 bg-emerald-500 text-white' : t.priority === 'high' ? 'border-red-300 hover:border-red-500 hover:bg-red-50' : 'border-slate-300 hover:border-brand hover:bg-sky-50')}>
                      {!!t.is_done && <LuCheck className="text-sm" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={cx('break-words font-medium text-navy', !!t.is_done && 'text-slate-400 line-through')}>{t.title}</p>
                      {t.notes && <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{t.notes}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        {t.due_date && (
                          <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ring-1',
                            overdue ? 'bg-red-50 text-red-600 ring-red-200' : isToday ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-slate-50 text-slate-600 ring-slate-200')}>
                            {overdue ? <LuCircleAlert /> : <LuCalendarDays />} {overdue ? `Overdue · ${fmtDate(t.due_date, { day: 'numeric', month: 'short' })}` : relDay(t.due_date, today)}
                          </span>
                        )}
                        {t.priority !== 'normal' && <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ring-1', PRIORITY[t.priority].cls)}><LuFlag /> {PRIORITY[t.priority].label}</span>}
                        {!!t.is_done && t.done_at && <span className="text-slate-400">Done {fmtDate(t.done_at, { day: 'numeric', month: 'short' })}</span>}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                      <IconButton icon={LuPencil} label="Edit task" onClick={() => setEdit(t)} />
                      <IconButton icon={LuTrash2} label="Delete task" className="hover:text-danger" onClick={() => remove(t)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="space-y-4">
          <div className="card overflow-hidden p-0">
            <div className="bg-gradient-to-br from-sky-500 to-brand-dark p-5 text-white">
              <p className="text-sm text-sky-100">Progress</p>
              <p className="mt-1 font-display text-3xl font-bold">{progress}%</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/25"><div className="h-full rounded-full bg-white transition-all duration-700" style={{ width: `${progress}%` }} /></div>
              <p className="mt-2 text-xs text-sky-100">{counts.done} of {list.length} tasks done</p>
            </div>
            <div className="grid grid-cols-2 divide-x divide-slate-100 text-center">
              <div className="p-4"><p className="font-display text-2xl font-bold text-amber-600">{counts.today}</p><p className="text-xs text-slate-500">Due today</p></div>
              <div className="p-4"><p className="font-display text-2xl font-bold text-red-600">{counts.overdue}</p><p className="text-xs text-slate-500">Overdue</p></div>
            </div>
          </div>
          <Link to={`/${role}/calendar`} className="card flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-100 text-violet-600"><LuCalendarDays /></span>
            <span className="flex-1 text-sm"><strong className="block text-navy">Open calendar</strong><span className="text-slate-500">See tasks with school events</span></span>
            <LuArrowRight className="text-slate-400" />
          </Link>
        </aside>
      </div>

      <TodoModal todo={edit} onClose={() => setEdit(null)} onSaved={reload} />
      <ConfirmDialog open={confirmClear} onClose={() => setConfirmClear(false)} title="Clear completed tasks?" message={`${counts.done} completed task(s) will be deleted.`} confirmLabel="Clear" onConfirm={async () => { await act(() => post('/api/todos/clear-done'), 'Completed tasks cleared'); reload(); }} />
    </>
  );
}

/** Add or edit one task (also used from the calendar to add a task on a chosen day). */
export function TodoModal({ todo, defaultDate, onClose, onSaved }: { todo: Partial<Todo> | null; defaultDate?: string; onClose: () => void; onSaved: () => void }) {
  const f = useForm<Record<string, any>>({});
  const toast = useToast();
  useEffect(() => { if (todo) { f.setValues({ title: todo.title ?? '', notes: todo.notes ?? '', due_date: todo.due_date ?? defaultDate ?? '', priority: todo.priority ?? 'normal' }); f.setErrors({}); } }, [todo]); // eslint-disable-line
  const save = async () => {
    try {
      await f.submit((v) => (todo?.id ? put(`/api/todos/${todo.id}`, v) : post('/api/todos', v)));
      toast(todo?.id ? 'Task updated' : 'Task added'); onClose(); onSaved();
    } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <Modal open={!!todo} onClose={onClose} title={todo?.id ? 'Edit task' : 'New task'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={f.busy} icon={LuCheck} onClick={save}>{todo?.id ? 'Save' : 'Add task'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Task" required className="sm:col-span-2" maxLength={200} {...f.bind('title')} />
        <Input label="Due date" type="date" {...f.bind('due_date')} />
        <Select label="Priority" {...f.bind('priority')}><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></Select>
        <Textarea label="Notes (optional)" rows={3} className="sm:col-span-2" maxLength={1000} {...f.bind('notes')} />
      </div>
    </Modal>
  );
}

// ======================================================================
// CALENDAR
// ======================================================================
interface CalItem { id: string; kind: 'event' | 'holiday' | 'public_holiday' | 'exam' | 'homework' | 'fee' | 'notice' | 'todo'; title: string; start: string; end: string; time?: string | null; detail?: string; location?: string; audience?: string; link?: string; event_id?: number; todo_id?: number; done?: boolean; category?: string }
interface CalData { from: string; to: string; today: string; items: CalItem[]; can_edit: boolean }

const KINDS: Record<CalItem['kind'], { label: string; chip: string; dot: string; soft: string }> = {
  event: { label: 'School events', chip: 'bg-sky-100 text-sky-800 border-sky-200', dot: 'bg-sky-500', soft: 'bg-sky-50 text-sky-700' },
  holiday: { label: 'School holidays', chip: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500', soft: 'bg-emerald-50 text-emerald-700' },
  public_holiday: { label: 'Public holidays', chip: 'bg-teal-100 text-teal-800 border-teal-200', dot: 'bg-teal-500', soft: 'bg-teal-50 text-teal-700' },
  exam: { label: 'Exams', chip: 'bg-violet-100 text-violet-800 border-violet-200', dot: 'bg-violet-500', soft: 'bg-violet-50 text-violet-700' },
  homework: { label: 'Homework due', chip: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500', soft: 'bg-amber-50 text-amber-700' },
  fee: { label: 'Fee due dates', chip: 'bg-rose-100 text-rose-800 border-rose-200', dot: 'bg-rose-500', soft: 'bg-rose-50 text-rose-700' },
  notice: { label: 'Notices', chip: 'bg-indigo-100 text-indigo-800 border-indigo-200', dot: 'bg-indigo-500', soft: 'bg-indigo-50 text-indigo-700' },
  todo: { label: 'My tasks', chip: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-500', soft: 'bg-slate-100 text-slate-700' },
};
const EVENT_CATEGORIES = [['event', 'Event'], ['holiday', 'Holiday'], ['exam', 'Exam'], ['meeting', 'Meeting (e.g. PTM)'], ['sports', 'Sports'], ['trip', 'Trip / Excursion'], ['other', 'Other']] as const;

function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday first
  const start = new Date(year, month, 1 - offset);
  return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return ymd(d); });
}

export function CalendarPage() {
  const now = todayStr();
  const [cursor, setCursor] = useState({ y: Number(now.slice(0, 4)), m: Number(now.slice(5, 7)) - 1 });
  const [view, setView] = useState<'month' | 'agenda'>('month');
  const [selected, setSelected] = useState(now);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [editEvent, setEditEvent] = useState<any>(null);
  const [newTodo, setNewTodo] = useState<Partial<Todo> | null>(null);
  const [delEvent, setDelEvent] = useState<number | null>(null);
  const act = useAction();

  const days = useMemo(() => monthGrid(cursor.y, cursor.m), [cursor]);
  const range = view === 'month' ? { from: days[0], to: days[41] } : { from: `${cursor.y}-${pad(cursor.m + 1)}-01`, to: addDays(`${cursor.y}-${pad(cursor.m + 1)}-01`, 92) };
  const { data, loading, reload } = useApi<CalData>(`/api/calendar?from=${range.from}&to=${range.to}`);
  const today = data?.today ?? now;
  const items = (data?.items ?? []).filter((i) => !hidden.has(i.kind));

  const byDay = useMemo(() => {
    const map = new Map<string, CalItem[]>();
    for (const it of items) {
      const span = Math.min(daysBetween(it.start, it.end), 62);
      for (let k = 0; k <= span; k++) {
        const d = addDays(it.start, k);
        if (d < range.from || d > range.to) continue;
        (map.get(d) ?? map.set(d, []).get(d)!).push(it);
      }
    }
    return map;
  }, [items, range.from, range.to]);

  const go = (delta: number) => setCursor(({ y, m }) => { const d = new Date(y, m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const goToday = () => { setCursor({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }); setSelected(today); };
  const toggleKind = (k: string) => setHidden((h) => { const n = new Set(h); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const yearOptions = Array.from({ length: 8 }, (_, i) => Number(today.slice(0, 4)) - 1 + i);
  const selItems = byDay.get(selected) ?? [];
  const upcoming = items.filter((i) => i.end >= today).slice(0, 8);
  const presentKinds = new Set((data?.items ?? []).map((i) => i.kind));

  const toggleTodo = async (it: CalItem) => { await act(() => put(`/api/todos/${it.todo_id}`, { is_done: !it.done })); reload(); };

  return (
    <>
      <PageHeader title="Calendar" subtitle="Holidays, exams, events, homework and fee dates in one place. Move ahead to plan the months to come."
        actions={<>
          <Button variant="outline" icon={LuListTodo} onClick={() => setNewTodo({})}>Add task</Button>
          {data?.can_edit && <Button icon={LuCalendarPlus} onClick={() => setEditEvent({ start_date: selected })}>Add event</Button>}
        </>} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="card min-w-0 overflow-hidden p-0">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-gradient-to-r from-sky-50 via-white to-white px-4 py-3 sm:px-5">
            <div className="flex items-center gap-1">
              <IconButton icon={LuChevronLeft} label="Previous month" onClick={() => go(-1)} />
              <IconButton icon={LuChevronRight} label="Next month" onClick={() => go(1)} />
            </div>
            <h2 className="font-display text-xl font-bold text-navy sm:text-2xl">{MONTHS[cursor.m]} <span className="font-medium text-brand">{cursor.y}</span></h2>
            {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-sky-200 border-t-brand" aria-label="Loading" />}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <select aria-label="Month" value={cursor.m} onChange={(e) => setCursor((c) => ({ ...c, m: Number(e.target.value) }))} className="input select-input h-9 w-[124px] py-1 text-sm">
                {MONTHS.map((n, i) => <option key={n} value={i}>{n}</option>)}
              </select>
              <select aria-label="Year" value={cursor.y} onChange={(e) => setCursor((c) => ({ ...c, y: Number(e.target.value) }))} className="input select-input h-9 w-[92px] py-1 text-sm">
                {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <Button size="sm" variant="outline" onClick={goToday}>Today</Button>
              <div className="flex rounded-xl bg-slate-100 p-1 text-sm">
                {(['month', 'agenda'] as const).map((v) => (
                  <button key={v} onClick={() => setView(v)} className={cx('rounded-lg px-3 py-1 font-medium capitalize transition', view === v ? 'bg-white text-navy shadow-sm' : 'text-slate-500 hover:text-navy')}>{v === 'agenda' ? 'List' : 'Month'}</button>
                ))}
              </div>
            </div>
          </div>

          {view === 'month' ? (
            <div className="p-2 sm:p-3">
              <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                {WEEKDAYS.map((w, i) => <div key={w} className={cx('py-1.5', i === 6 && 'text-rose-400')}>{w}</div>)}
              </div>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {days.map((d) => {
                  const inMonth = Number(d.slice(5, 7)) - 1 === cursor.m;
                  const list = byDay.get(d) ?? [];
                  const isToday = d === today;
                  const isSel = d === selected;
                  const holiday = list.some((i) => i.kind === 'holiday' || i.kind === 'public_holiday');
                  const sunday = parseYmd(d).getDay() === 0;
                  return (
                    <button key={d} onClick={() => setSelected(d)} onDoubleClick={() => data?.can_edit && setEditEvent({ start_date: d })}
                      aria-label={`${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}${list.length ? `, ${list.length} item(s)` : ''}`} aria-pressed={isSel}
                      className={cx('cal-day group relative flex min-h-[64px] flex-col rounded-xl border p-1.5 text-left transition sm:min-h-[104px] sm:p-2',
                        isSel ? 'border-brand bg-sky-50/70 shadow-[0_0_0_3px_rgb(14_165_233/0.15)]' : 'border-slate-100 hover:border-sky-200 hover:bg-sky-50/40',
                        !inMonth && 'opacity-45', holiday && !isSel && 'bg-emerald-50/50', d < today && inMonth && !isSel && 'bg-slate-50/60')}>
                      <span className={cx('grid h-7 w-7 place-items-center rounded-full text-sm font-semibold transition',
                        isToday ? 'bg-brand text-white shadow-md shadow-sky-500/30' : sunday || holiday ? 'text-rose-500' : 'text-navy')}>{Number(d.slice(8))}</span>
                      {/* Phone: coloured dots */}
                      <span className="mt-auto flex flex-wrap gap-0.5 sm:hidden">
                        {list.slice(0, 4).map((it) => <span key={it.id} className={cx('h-1.5 w-1.5 rounded-full', KINDS[it.kind].dot)} />)}
                      </span>
                      {/* Larger screens: chips */}
                      <span className="mt-1 hidden w-full space-y-1 sm:block">
                        {list.slice(0, 3).map((it) => (
                          <span key={it.id} className={cx('block truncate rounded-md border px-1.5 py-0.5 text-[11px] leading-4 font-medium', KINDS[it.kind].chip, it.done && 'line-through opacity-60')}>
                            {it.time && <span className="mr-1 opacity-70">{it.time.slice(0, 5)}</span>}{it.title}
                          </span>
                        ))}
                        {list.length > 3 && <span className="block px-1 text-[11px] font-medium text-slate-500">+{list.length - 3} more</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <Agenda items={items} from={range.from} today={today} canEdit={!!data?.can_edit} onEdit={(id) => setEditEvent({ id })} onDelete={(id) => setDelEvent(id)} onToggleTodo={toggleTodo} />
          )}

          {/* Legend / filters */}
          <div className="flex flex-wrap gap-2 border-t border-slate-100 px-4 py-3 sm:px-5">
            {(Object.keys(KINDS) as CalItem['kind'][]).filter((k) => presentKinds.has(k) || hidden.has(k)).map((k) => (
              <button key={k} onClick={() => toggleKind(k)} aria-pressed={!hidden.has(k)}
                className={cx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition', hidden.has(k) ? 'border-slate-200 text-slate-400 line-through' : 'border-slate-200 bg-white text-slate-600 hover:border-sky-200')}>
                <span className={cx('h-2 w-2 rounded-full', KINDS[k].dot, hidden.has(k) && 'opacity-30')} />{KINDS[k].label}
              </button>
            ))}
            {!presentKinds.size && !loading && <span className="text-xs text-slate-400">Nothing scheduled in this period yet.</span>}
          </div>
        </div>

        {/* Side panel: chosen day + coming up */}
        <aside className="space-y-4">
          <div className="card overflow-hidden p-0">
            <div className="relative overflow-hidden bg-gradient-to-br from-brand to-brand-dark px-5 py-4 text-white">
              <span className="pointer-events-none absolute -top-8 -right-6 h-28 w-28 rounded-full bg-white/10" />
              <p className="text-sm text-sky-100">{fmtDate(selected, { weekday: 'long' })}</p>
              <p className="font-display text-2xl font-bold">{fmtDate(selected, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              <p className="mt-0.5 text-xs text-sky-100">{selected === today ? 'Today' : relDay(selected, today)}</p>
            </div>
            <div className="space-y-2 p-4">
              {!selItems.length ? <p className="py-3 text-center text-sm text-slate-400">Nothing on this day.</p> : selItems.map((it) => (
                <DayItem key={it.id} it={it} canEdit={!!data?.can_edit} onEdit={() => setEditEvent({ id: it.event_id })} onDelete={() => setDelEvent(it.event_id!)} onToggleTodo={() => toggleTodo(it)} />
              ))}
              <div className="flex gap-2 pt-1">
                <Button size="sm" variant="outline" icon={LuPlus} className="flex-1" onClick={() => setNewTodo({})}>Task</Button>
                {data?.can_edit && <Button size="sm" icon={LuCalendarPlus} className="flex-1" onClick={() => setEditEvent({ start_date: selected })}>Event</Button>}
              </div>
            </div>
          </div>

          <div className="card p-4">
            <h3 className="mb-3 flex items-center gap-2 font-display font-semibold text-navy"><LuSparkles className="text-amber-500" /> Coming up</h3>
            {!upcoming.length ? <p className="text-sm text-slate-400">Nothing coming up in this view.</p> : (
              <ul className="space-y-2.5">
                {upcoming.map((it) => (
                  <li key={it.id}>
                    <button onClick={() => { setSelected(it.start < today ? today : it.start); }} className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left transition hover:bg-slate-50">
                      <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-xl text-center leading-none', KINDS[it.kind].soft)}>
                        <span><span className="block text-[10px] font-semibold uppercase">{fmtDate(it.start, { month: 'short' })}</span><span className="block font-display text-base font-bold">{Number(it.start.slice(8))}</span></span>
                      </span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-navy">{it.title}</span><span className="block truncate text-xs text-slate-500">{relDay(it.start, today)}{it.start !== it.end ? ` – ${fmtDate(it.end, { day: 'numeric', month: 'short' })}` : ''}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      <EventModal value={editEvent} onClose={() => setEditEvent(null)} onSaved={reload} onDelete={(id) => { setEditEvent(null); setDelEvent(id); }} />
      <TodoModal todo={newTodo} defaultDate={selected} onClose={() => setNewTodo(null)} onSaved={reload} />
      <ConfirmDialog open={!!delEvent} onClose={() => setDelEvent(null)} title="Delete this event?" message="It will be removed from everyone's calendar." confirmLabel="Delete" onConfirm={async () => { await act(() => del(`/api/admin/calendar-events/${delEvent}`), 'Event deleted'); reload(); }} />
    </>
  );
}

function DayItem({ it, canEdit, onEdit, onDelete, onToggleTodo }: { it: CalItem; canEdit: boolean; onEdit: () => void; onDelete: () => void; onToggleTodo: () => void }) {
  return (
    <div className={cx('rounded-xl border-l-4 bg-slate-50/70 p-3', it.kind === 'event' ? 'border-sky-500' : it.kind === 'holiday' ? 'border-emerald-500' : it.kind === 'public_holiday' ? 'border-teal-500' : it.kind === 'exam' ? 'border-violet-500' : it.kind === 'homework' ? 'border-amber-500' : it.kind === 'fee' ? 'border-rose-500' : it.kind === 'notice' ? 'border-indigo-500' : 'border-slate-400')}>
      <div className="flex items-start gap-2">
        {it.kind === 'todo' && (
          <button onClick={onToggleTodo} aria-label={it.done ? 'Mark as not done' : 'Mark as done'} className={cx('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2', it.done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 hover:border-brand')}>
            {it.done && <LuCheck className="text-xs" />}
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className={cx('text-sm font-semibold text-navy', it.done && 'text-slate-400 line-through')}>{it.title}</p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-400 uppercase">{it.category && it.kind === 'event' ? EVENT_CATEGORIES.find(([c]) => c === it.category)?.[1] : KINDS[it.kind].label.replace(/s$/, '')}</p>
          {(it.time || it.start !== it.end) && <p className="mt-1 flex items-center gap-1 text-xs text-slate-600"><LuClock /> {it.start !== it.end && `${fmtDate(it.start, { day: 'numeric', month: 'short' })} – ${fmtDate(it.end, { day: 'numeric', month: 'short' })}`}{it.time && ` ${it.time}`}</p>}
          {it.location && <p className="mt-1 flex items-center gap-1 text-xs text-slate-600"><LuMapPin /> {it.location}</p>}
          {it.detail && <p className="mt-1 text-xs text-slate-500">{it.detail}</p>}
          {it.link && <Link to={it.link} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">Open <LuArrowRight /></Link>}
        </div>
        {canEdit && it.event_id && (
          <div className="flex shrink-0">
            <IconButton icon={LuPencil} label="Edit event" onClick={onEdit} />
            <IconButton icon={LuTrash2} label="Delete event" className="hover:text-danger" onClick={onDelete} />
          </div>
        )}
      </div>
    </div>
  );
}

function Agenda({ items, from, today, canEdit, onEdit, onDelete, onToggleTodo }: { items: CalItem[]; from: string; today: string; canEdit: boolean; onEdit: (id: number) => void; onDelete: (id: number) => void; onToggleTodo: (it: CalItem) => void }) {
  const groups = new Map<string, CalItem[]>();
  for (const it of items) {
    const d = it.start < from ? from : it.start;
    (groups.get(d) ?? groups.set(d, []).get(d)!).push(it);
  }
  const keys = [...groups.keys()].sort();
  if (!keys.length) return <EmptyState icon={LuCalendarDays} title="Nothing scheduled" message="No events in the next three months of this view." />;
  return (
    <div className="divide-y divide-slate-100">
      {keys.map((d) => (
        <div key={d} className="flex gap-4 px-4 py-4 sm:px-5">
          <div className={cx('w-14 shrink-0 text-center', d === today ? 'text-brand' : 'text-navy')}>
            <p className="text-[11px] font-semibold text-slate-400 uppercase">{fmtDate(d, { weekday: 'short' })}</p>
            <p className="font-display text-2xl font-bold">{Number(d.slice(8))}</p>
            <p className="text-[11px] text-slate-500">{fmtDate(d, { month: 'short', year: 'numeric' })}</p>
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            {groups.get(d)!.map((it) => <DayItem key={it.id} it={it} canEdit={canEdit} onEdit={() => onEdit(it.event_id!)} onDelete={() => onDelete(it.event_id!)} onToggleTodo={() => onToggleTodo(it)} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

function EventModal({ value, onClose, onSaved, onDelete }: { value: any; onClose: () => void; onSaved: () => void; onDelete: (id: number) => void }) {
  const f = useForm<Record<string, any>>({});
  const toast = useToast();
  const { data: classes } = useApi<any[]>(value ? '/api/admin/classes' : null);
  const { data: events } = useApi<any[]>(value?.id ? '/api/admin/calendar-events' : null);
  useEffect(() => {
    if (!value) return;
    const e = value.id ? events?.find((x) => x.id === value.id) : null;
    if (value.id && !e) return;
    const s = e ?? value;
    f.setValues({
      title: s.title ?? '', description: s.description ?? '', category: s.category ?? 'event', start_date: s.start_date ?? todayStr(), end_date: s.end_date ?? s.start_date ?? '',
      all_day: !s.start_time, start_time: s.start_time ?? '', end_time: s.end_time ?? '', audience: s.audience ?? 'all', class_id: s.class_id ? String(s.class_id) : '', location: s.location ?? '', notify: !value.id,
    });
    f.setErrors({});
  }, [value, events]); // eslint-disable-line
  const save = async () => {
    try {
      const body = { ...f.values, class_id: f.values.class_id || null };
      const r: any = await f.submit(() => (value.id ? put(`/api/admin/calendar-events/${value.id}`, body) : post('/api/admin/calendar-events', body)));
      toast(`${value.id ? 'Event updated' : 'Event added'}${r?.notified ? ` · ${r.notified} people notified` : ''}`); onClose(); onSaved();
    } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <Modal open={!!value} onClose={onClose} size="lg" title={value?.id ? 'Edit event' : 'New calendar event'}
      footer={<>
        {value?.id && <Button variant="outline" icon={LuTrash2} className="mr-auto text-danger" onClick={() => onDelete(value.id)}>Delete</Button>}
        <Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={f.busy} icon={LuCheck} onClick={save}>{value?.id ? 'Save changes' : 'Add to calendar'}</Button>
      </>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Title" required className="sm:col-span-2" placeholder="e.g. Parent–Teacher Meeting" maxLength={150} {...f.bind('title')} />
        <Select label="Type" {...f.bind('category')}>{EVENT_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Input label="Location (optional)" placeholder="e.g. School hall" maxLength={150} {...f.bind('location')} />
        <Input label="Start date" type="date" required {...f.bind('start_date')} />
        <Input label="End date" type="date" hint="Same as start for a one-day event" {...f.bind('end_date')} />
        <div className="sm:col-span-2"><Checkbox label="All day" checked={!!f.values.all_day} onChange={(v) => f.set('all_day', v)} /></div>
        {!f.values.all_day && <>
          <Input label="Start time" type="time" required {...f.bind('start_time')} />
          <Input label="End time (optional)" type="time" {...f.bind('end_time')} />
        </>}
        <Select label="Who should see it" {...f.bind('audience')}>
          <option value="all">Everyone</option><option value="students">Students</option><option value="parents">Parents</option><option value="teachers">Teachers</option><option value="staff">Staff</option>
        </Select>
        <Select label="Class" hint="Leave as whole school unless it is for one class" {...f.bind('class_id')}>
          <option value="">Whole school</option>{(classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Textarea label="Details (optional)" rows={3} className="sm:col-span-2" maxLength={2000} {...f.bind('description')} />
        <div className="sm:col-span-2"><Checkbox label="Send a notification to the people who can see it" checked={!!f.values.notify} onChange={(v) => f.set('notify', v)} /></div>
      </div>
      {f.values.category === 'holiday' && <p className="mt-3"><Badge tone="green">Holiday days are highlighted in green on everyone's calendar</Badge></p>}
    </Modal>
  );
}
