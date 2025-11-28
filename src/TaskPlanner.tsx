import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  startOfWeek,
  endOfWeek,
  format,
  differenceInCalendarDays,
  addDays,
  isWithinInterval,
  isBefore,
  isAfter,
  parseISO,
} from "date-fns";
import { DndContext, useDraggable } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core/dist/types";

type Category = "Work" | "Personal" | "Urgent" | "Other";
type Status = "To Do" | "In Progress" | "Review" | "Completed";

interface Task {
  id: string;
  title: string;
  start: string;
  end: string;
  category: Category;
  status: Status;
}

function uid(prefix = "t") {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export default function TaskPlanner() {
  const today = useMemo(() => new Date(), []);
  const [currentMonth, setCurrentMonth] = useState<Date>(
    new Date(today.getFullYear(), today.getMonth(), 1)
  );

  const [tasks, setTasks] = useState<Task[]>(() => {
    // seed
    const seed: Task[] = [
      {
        id: uid("task"),
        title: "Design review",
        start: addDays(startOfMonth(new Date()), 10).toISOString().slice(0, 10),
        end: addDays(startOfMonth(new Date()), 13).toISOString().slice(0, 10),
        category: "Work",
        status: "To Do",
      },
      {
        id: uid("task"),
        title: "Prototype",
        start: addDays(startOfMonth(new Date()), 15).toISOString().slice(0, 10),
        end: addDays(startOfMonth(new Date()), 17).toISOString().slice(0, 10),
        category: "Personal",
        status: "In Progress",
      },
    ];

    return seed;
  });

  const [selection, setSelection] = useState<{ start?: string; end?: string }>(
    {}
  );
  const [creating, setCreating] = useState(false);
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<"All" | Category | "">(
    "All"
  );
  const [statusFilter, setStatusFilter] = useState<"All" | "To Do" | "In Progress" | "Review" | "Completed">("All");

  const [minDurationFilter, setMinDurationFilter] = useState<number>(0);
  const [query, setQuery] = useState("");

  const gridRef = useRef<HTMLDivElement | null>(null);
  const [cellWidth, setCellWidth] = useState<number>(120);

  useEffect(() => {
    const resize = () => {
      if (!gridRef.current) return;
      const width = gridRef.current.clientWidth;
      setCellWidth(Math.floor(width / 7));
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const monthRange = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end });
  }, [currentMonth]);

  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const daysBetween = (startIso: string, endIso: string) => {
    const s = parseISO(startIso);
    const e = parseISO(endIso);
    return differenceInCalendarDays(e, s);
  };

  const onCellMouseDown = (dayIso: string) => (e: React.MouseEvent) => {
    // start selection
    setSelection({ start: dayIso, end: dayIso });
    setCreating(true);
  };
  const onCellMouseEnter = (dayIso: string) => (e: React.MouseEvent) => {
    if (!creating) return;
    setSelection((s) => {
      if (!s.start) return { start: dayIso, end: dayIso };
      // order start/end
      const a = parseISO(s.start);
      const b = parseISO(dayIso);
      if (isBefore(b, a)) {
        return { start: dayIso, end: s.start };
      }
      return { start: s.start, end: dayIso };
    });
  };
  const onMouseUp = () => {
    if (!creating) return;
    setCreating(false);
    if (selection.start && selection.end) {
      // open modal pre-filled
      const newTask: Task = {
        id: uid("task"),
        title: "",
        start: selection.start,
        // end should be exclusive -> add 1 day
        end: addDays(parseISO(selection.end), 1).toISOString().slice(0, 10),
        category: "Other",
      };
      setEditTask(newTask);
      setShowForm(true);
    }
    setSelection({});
  };

  useEffect(() => {
    window.addEventListener("mouseup", onMouseUp);
    return () => window.removeEventListener("mouseup", onMouseUp);
  }, [creating, selection]);

  // DnD for tasks - convert horizontal pixel movement to day offset
  const onDragEnd = (e: DragEndEvent) => {
    const { active, delta } = e;
    if (!active) return;
    const id = active.id as string;
    const dx = delta?.x ?? 0;
    const dayShift = Math.round(dx / cellWidth);
    if (dayShift === 0) return;

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const newStart = addDays(parseISO(t.start), dayShift);
        const newEnd = addDays(parseISO(t.end), dayShift);
        return { ...t, start: iso(newStart), end: iso(newEnd) };
      })
    );
  };

  // resizing - mouse-based handles
  const startResize =
    (taskId: string, edge: "start" | "end") => (e: React.MouseEvent) => {
      e.stopPropagation();
      const startX = e.clientX;
      const t0 = tasks.find((t) => t.id === taskId);
      if (!t0) return;
      const original = { ...t0 };

      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - startX;
        const dayShift = Math.round(dx / cellWidth);
        if (edge === "start") {
          const candidate = addDays(parseISO(original.start), dayShift);
          // Prevent start >= end
          if (
            isBefore(candidate, parseISO(original.end)) ||
            candidate.toISOString().slice(0, 10) !== original.end
          ) {
            setTasks((prev) =>
              prev.map((p) =>
                p.id === taskId ? { ...p, start: iso(candidate) } : p
              )
            );
          }
        } else {
          const candidate = addDays(parseISO(original.end), dayShift);
          // Ensure end > start
          if (isAfter(candidate, parseISO(original.start))) {
            setTasks((prev) =>
              prev.map((p) =>
                p.id === taskId ? { ...p, end: iso(candidate) } : p
              )
            );
          }
        }
      };

      const up = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", up);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", up);
    };

  // create / update task form handlers
  const saveTask = (task: Task) => {
    setTasks((prev) => {
      const found = prev.find((p) => p.id === task.id);
      if (found) {
        return prev.map((p) => (p.id === task.id ? task : p));
      }
      return [...prev, task];
    });
    setShowForm(false);
    setEditTask(null);
  };

  const deleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    setShowForm(false);
    setEditTask(null);
  };

  // filtering + search
  const visibleTasks = tasks.filter((t) => {
    if (categoryFilter !== "All" && categoryFilter !== "") {
      if (t.category !== categoryFilter) return false;
    }
    if (minDurationFilter > 0) {
      const dur = daysBetween(t.start, t.end);
      if (dur < minDurationFilter) return false;
    }
    if (query.trim()) {
      if (!t.title.toLowerCase().includes(query.trim().toLowerCase()))
        return false;
    }

    
  if (statusFilter !== "All") {
    if (t.status !== statusFilter) return false;
  }
    return true;
  });

  // helpers to render task bars: determine which week row and left offset / width
  const weeks = useMemo(() => {
    const rows: Date[][] = [];
    for (let i = 0; i < monthRange.length; i += 7) {
      rows.push(monthRange.slice(i, i + 7));
    }
    return rows;
  }, [monthRange]);

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <button
            className="px-3 py-1 rounded border"
            onClick={() => setCurrentMonth(addDays(currentMonth, -30))}
          >
            Prev
          </button>
          <div className="font-semibold text-lg">
            {format(currentMonth, "MMMM yyyy")}
          </div>
          <button
            className="px-3 py-1 rounded border"
            onClick={() => setCurrentMonth(addDays(currentMonth, 30))}
          >
            Next
          </button>
        </div>

        <div className="flex items-center gap-3">
          <input
            className="border rounded px-2 py-1"
            placeholder="Search tasks..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          <select
            className="border rounded px-2 py-1"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as any)}
          >
            <option value="All">All categories</option>
            <option value="Work">Work</option>
            <option value="Personal">Personal</option>
            <option value="Urgent">Urgent</option>
            <option value="Other">Other</option>
          </select>

          <select
            className="border rounded px-2 py-1"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
          >
            <option value="All">All Statuses</option>
            <option value="To Do">To Do</option>
            <option value="In Progress">In Progress</option>
            <option value="Review">Review</option>
            <option value="Completed">Completed</option>
          </select>

          <select
            className="border rounded px-2 py-1"
            value={String(minDurationFilter)}
            onChange={(e) => setMinDurationFilter(Number(e.target.value))}
          >
            <option value={0}>Any duration</option>
            <option value={1}>1+ day</option>
            <option value={3}>3+ days</option>
            <option value={7}>7+ days</option>
          </select>

          <button
            className="px-3 py-1 rounded bg-blue-600 text-white"
            onClick={() => {
              setEditTask({
                id: uid("task"),
                title: "",
                start: iso(startOfMonth(currentMonth)),
                end: iso(addDays(startOfMonth(currentMonth), 1)),
                category: "Other",
                status: "To Do",
              });
              setShowForm(true);
            }}
          >
            + New Task
          </button>
        </div>
      </div>

      <div className="border rounded overflow-hidden">
        {/* calendar container */}
        <div className="grid grid-cols-7 bg-gray-50 text-xs">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="p-2 text-center border-b border-r">
              {d}
            </div>
          ))}
        </div>

        <DndContext onDragEnd={onDragEnd}>
          <div ref={gridRef} className="relative">
            {/* weeks */}
            {weeks.map((week, rowIdx) => (
              <div
                key={rowIdx}
                className="grid grid-cols-7"
                style={{ minHeight: 80 }}
              >
                {week.map((day) => {
                  const dayIso = iso(day);
                  const inMonth = day.getMonth() === currentMonth.getMonth();
                  const selected =
                    selection.start &&
                    selection.end &&
                    isWithinInterval(parseISO(dayIso), {
                      start: parseISO(selection.start),
                      end: parseISO(selection.end),
                    });
                  return (
                    <div
                      key={dayIso}
                      onMouseDown={onCellMouseDown(dayIso)}
                      onMouseEnter={onCellMouseEnter(dayIso)}
                      className={`border-r border-b p-2 relative h-24 ${
                        inMonth ? "" : "bg-gray-50 text-gray-400"
                      } `}
                    >
                      <div className="text-xs mb-1">{format(day, "d")}</div>
                      {selected && (
                        <div className="absolute inset-0 bg-blue-100/40 pointer-events-none rounded" />
                      )}

                      {/* render tasks that intersect this week row */}
                      <div className="absolute left-0 right-0 top-6 bottom-2">
                        {visibleTasks
                          .filter((t) => {
                            // check if task intersects any day in this week
                            const taskStart = parseISO(t.start);
                            const taskEnd = parseISO(t.end);
                            const weekStart = week[0];
                            const weekEnd = week[6];
                            return (
                              isBefore(taskStart, addDays(weekEnd, 1)) &&
                              isAfter(taskEnd, addDays(weekStart, -1))
                            );
                          })
                          .map((t) => {
                            // compute left offset and width in days relative to week
                            const taskStart = parseISO(t.start);
                            const taskEnd = parseISO(t.end);
                            const visibleStart = isBefore(taskStart, week[0])
                              ? week[0]
                              : taskStart;
                            const visibleEnd = isAfter(
                              taskEnd,
                              addDays(week[6], 1)
                            )
                              ? addDays(week[6], 1)
                              : taskEnd;
                            const offsetDays = differenceInCalendarDays(
                              visibleStart,
                              week[0]
                            );
                            const spanDays = differenceInCalendarDays(
                              visibleEnd,
                              visibleStart
                            );
                            const leftPx = offsetDays * cellWidth + 6; // slight padding
                            const widthPx = Math.max(
                              spanDays * cellWidth - 12,
                              36
                            );

                            return (
                              <TaskBar
                                key={t.id + "_" + rowIdx}
                                task={t}
                                style={{ left: leftPx, width: widthPx, top: 0 }}
                                onEdit={() => {
                                  setEditTask(t);
                                  setShowForm(true);
                                }}
                                onResizeStart={startResize}
                              />
                            );
                          })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </DndContext>
      </div>

      {/* form modal (simple) */}
      {showForm && editTask && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center">
          <div className="bg-white p-4 rounded w-[420px]">
            <h3 className="font-semibold mb-2">
              {editTask.title ? "Edit Task" : "New Task"}
            </h3>
            <label className="block text-xs mb-1">Title</label>
            <input
              className="border p-2 w-full mb-2"
              value={editTask.title}
              onChange={(e) =>
                setEditTask({ ...editTask, title: e.target.value })
              }
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs mb-1">Start</label>
                <input
                  type="date"
                  className="border p-2 w-full mb-2"
                  value={editTask.start}
                  onChange={(e) =>
                    setEditTask({ ...editTask, start: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="block text-xs mb-1">End</label>
                <input
                  type="date"
                  className="border p-2 w-full mb-2"
                  value={editTask.end}
                  onChange={(e) =>
                    setEditTask({ ...editTask, end: e.target.value })
                  }
                />
              </div>
            </div>

            <label className="block text-xs mb-1">Category</label>
            <select
              className="border p-2 w-full mb-4"
              value={editTask.category}
              onChange={(e) =>
                setEditTask({
                  ...editTask,
                  category: e.target.value as Category,
                })
              }
            >
              <option>Work</option>
              <option>Personal</option>
              <option>Urgent</option>
              <option>Other</option>
            </select>
            <label className="block text-xs mb-1">Status</label>
            <select
              className="border p-2 w-full mb-4"
              value={editTask.status}
              onChange={(e) =>
                setEditTask({ ...editTask, status: e.target.value as Status })
              }
            >
              <option>To Do</option>
              <option>In Progress</option>
              <option>Review</option>
              <option>Completed</option>
            </select>

            <div className="flex justify-between gap-2">
              <div className="flex gap-2">
                {tasks.find((t) => t.id === editTask.id) && (
                  <button
                    className="px-3 py-1 border rounded"
                    onClick={() => deleteTask(editTask.id)}
                  >
                    Delete
                  </button>
                )}
                <button
                  className="px-3 py-1 border rounded"
                  onClick={() => {
                    setShowForm(false);
                    setEditTask(null);
                  }}
                >
                  Cancel
                </button>
              </div>

              <button
                className="px-3 py-1 bg-blue-600 text-white rounded"
                onClick={() => {
                  // ensure end > start
                  if (!editTask.title.trim()) return alert("Provide a title");
                  if (
                    !isAfter(parseISO(editTask.end), parseISO(editTask.start))
                  )
                    return alert("End must be after start");
                  saveTask(editTask);
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const TaskBar: React.FC<{
  task: Task;
  style: { left: number; width: number; top: number };
  onEdit: () => void;
  onResizeStart: (
    taskId: string,
    edge: "start" | "end"
  ) => (e: React.MouseEvent) => void;
}> = ({ task, style, onEdit, onResizeStart }) => {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: task.id,
  });
  const translate = transform
    ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
    : undefined;

  // color by category
  const color =
    task.category === "Work"
      ? "bg-blue-500"
      : task.category === "Personal"
      ? "bg-green-500"
      : task.category === "Urgent"
      ? "bg-red-500"
      : "bg-indigo-500";

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={{
        position: "absolute",
        left: style.left,
        width: style.width,
        top: style.top,
        transform: translate,
      }}
      className={`rounded text-white text-xs px-2 py-1 shadow cursor-move ${color}`}
      onDoubleClick={onEdit}
    >
      <div className="flex items-center justify-between">
        <div className="truncate mr-2">{task.title || "(no title)"}</div>
       
        <div className="flex gap-1 items-center">
          <div
            onMouseDown={onResizeStart(task.id, "start")}
            className="w-3 h-4 -ml-2 cursor-ew-resize"
            title="Resize start"
          />
          <div
            onMouseDown={onResizeStart(task.id, "end")}
            className="w-3 h-4 -mr-2 cursor-ew-resize"
            title="Resize end"
          />
        </div>
      </div>
    </div>
  );
};
