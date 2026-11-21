import React, { useState } from 'react';
import { CheckSquare, Plus, Check, Clock, AlertCircle, Sparkles } from 'lucide-react';
import { DailyTask } from '../types/dayflow';

interface TasksWidgetProps {
  tasks: DailyTask[];
  onToggleTask: (id: string) => void;
  onAddTask: (title: string, priority: DailyTask['priority'], dueTime: string) => void;
}

export const TasksWidget: React.FC<TasksWidgetProps> = ({
  tasks,
  onToggleTask,
  onAddTask
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<DailyTask['priority']>('high');
  const [newTaskDue, setNewTaskDue] = useState('02:00 PM');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    onAddTask(newTaskTitle.trim(), newTaskPriority, newTaskDue);
    setNewTaskTitle('');
    setShowAddModal(false);
  };

  const pendingCount = tasks.filter(t => !t.completed).length;

  return (
    <div className="rounded-3xl bg-white border border-slate-200/90 shadow-[0_4px_20px_rgb(0,0,0,0.02)] p-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200/60">
            <CheckSquare className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Action Items & Deadlines
              </h3>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-800">
                {pendingCount} Pending
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Extracted automatically from emails & calendar commitments
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Task</span>
        </button>
      </div>

      {/* Task Items */}
      <div className="mt-3 space-y-2">
        {tasks.map((task) => (
          <div
            key={task.id}
            onClick={() => onToggleTask(task.id)}
            className={`group flex items-start gap-3 p-3 rounded-2xl border transition cursor-pointer ${
              task.completed
                ? 'bg-slate-50/50 border-slate-200/50 opacity-60'
                : 'bg-white hover:bg-slate-50/80 border-slate-200/80 hover:shadow-2xs'
            }`}
          >
            <div className="pt-0.5">
              <div className={`w-5 h-5 rounded-lg border flex items-center justify-center transition ${
                task.completed
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'border-slate-300 group-hover:border-slate-400 bg-white'
              }`}>
                {task.completed && <Check className="w-3.5 h-3.5" />}
              </div>
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className={`text-xs sm:text-sm font-semibold transition ${
                  task.completed ? 'line-through text-slate-400' : 'text-slate-800'
                }`}>
                  {task.title}
                </span>

                <div className="flex items-center gap-2 shrink-0">
                  {task.priority === 'urgent' && !task.completed && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">
                      Urgent
                    </span>
                  )}
                  <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    {task.dueTime}
                  </span>
                </div>
              </div>

              {task.sourceTitle && (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {task.sourceTitle}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Add Task Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <form onSubmit={handleCreate} className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="text-sm font-bold text-slate-900">Add Daily Action Item</h4>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                &times;
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Task Title</label>
              <input
                type="text"
                required
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="e.g. Follow up on contractor agreement"
                className="w-full text-xs sm:text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Priority</label>
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value as any)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Target Time</label>
                <input
                  type="text"
                  value={newTaskDue}
                  onChange={(e) => setNewTaskDue(e.target.value)}
                  placeholder="e.g. 03:00 PM"
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
              >
                Save Task
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
