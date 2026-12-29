import { simulated, match } from './resources';
import type { Requirements } from './types';
import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { SystemOverview } from './components/SystemOverview';
import { WorkerNetwork } from './components/WorkerNetwork';
import { TaskQueue } from './components/TaskQueue';
import { TaskModal } from './components/TaskModal';
import { RecentExecution } from './components/RecentExecution';
import { Analytics } from './components/Analytics';
import { Architecture } from './components/Architecture';
import { Footer } from './components/Footer';
import { 
  INITIAL_WORKERS, 
  INITIAL_TASKS, 
  INITIAL_LOGS,
  generateOutputForCommand 
} from './services/schedulerService';
import { Worker, Task, ExecutionLog } from './types';
import { Sparkles, Play, Pause, RotateCw, Plus } from 'lucide-react';

export function App() {
  const [workers, setWorkers] = useState<Worker[]>(INITIAL_WORKERS.map(simulated));
  const [tasks, setTasks] = useState<Task[]>(INITIAL_TASKS);
  const [logs, setLogs] = useState<ExecutionLog[]>(INITIAL_LOGS);
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [isTaskModalOpen, setIsTaskModalOpen] = useState<boolean>(false);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(107);
  const [isSimulating, setIsSimulating] = useState<boolean>(true);
  const [backendConnected, setBackendConnected] = useState<boolean>(false);

  const nextTaskIdRef = useRef<number>(113);
  const nextWorkerIdRef = useRef<number>(1005);
  const prevCompletedCountRef = useRef<number>(0);

  const syncFromBackend = async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      const rawTasks: any[] = Array.isArray(data.tasks) ? data.tasks : [];
      const rawWorkers: any[] = Array.isArray(data.workers) ? data.workers : [];

      const mappedTasks: Task[] = rawTasks.map((t) => ({
        task_id: t.task_id,
        command: t.command,
        priority: t.priority,
        complexity: t.complexity,
        min_cpu_cores: t.min_cpu_cores,
        min_ram_mb: t.min_ram_mb,
        required_score: t.required_score,
        status: t.status,
        worker_id: t.worker_id ?? null,
        created_at: t.created_at || '',
        started_at: t.started_at || undefined,
        completed_at: t.completed_at || undefined,
        duration_ms: t.duration_ms ?? undefined,
        output: t.output ?? undefined,
        exit_code: t.exit_code ?? 0,
        description: t.worker_id ? `Executed by Worker #${t.worker_id}` : t.status === 'staged' ? 'Ready to enqueue' : 'Waiting for a compatible idle worker',
      }));

      const mappedWorkers: Worker[] = rawWorkers.map((w, idx) => {
        const activeTask = mappedTasks.find((t) => t.task_id === w.active_task_id) ?? null;
        return {
          worker_id: w.worker_id,
          socket_fd: w.socket_fd,
          is_connected: Boolean(w.is_connected),
          is_busy: Boolean(w.is_busy),
          active_task: activeTask,
          tasks_completed: w.tasks_completed ?? 0,
          ip: '127.0.0.1',
          port: 8080 + idx + 1,
          cpu_usage: w.cpu_usage,
          memory_mb: w.memory_mb,
          cpu_cores: w.cpu_cores,
          available_ram_mb: w.available_ram_mb,
          capability_score: w.capability_score,
          demo: w.demo,
          uptime_sec: 60,
        };
      });

      const completedTasks = mappedTasks
        .filter((t) => t.status === 'completed' || t.status === 'failed')
        .slice()
        .reverse();

      const mappedLogs: ExecutionLog[] = completedTasks.map((t) => ({
        id: `log-${t.task_id}`,
        task_id: t.task_id,
        worker_id: t.worker_id ?? 0,
        command: t.command,
        priority: t.priority,
        output: t.output || '',
        exit_code: t.exit_code ?? 0,
        duration_ms: t.duration_ms ?? 0,
        timestamp: t.completed_at || t.created_at || '',
        framed_packet_bytes: t.command.length + (t.output?.length || 0) + 8,
      }));

      setBackendConnected(true);
      setWorkers(mappedWorkers);
      setTasks(mappedTasks);
      setLogs(mappedLogs);

      if (completedTasks.length > prevCompletedCountRef.current && completedTasks[0]) {
        setSelectedTaskId(completedTasks[0].task_id);
      }
      prevCompletedCountRef.current = completedTasks.length;
      return true;
    } catch {
      setBackendConnected(false);
      return false;
    }
  };

  useEffect(() => {
    syncFromBackend();
    const interval = setInterval(syncFromBackend, 1000);
    return () => clearInterval(interval);
  }, []);

  // Tab navigation scroll handler
  const handleSelectTab = (tabId: string) => {
    setActiveTab(tabId);
    const element = document.getElementById(tabId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Add a newly dispatched task
  const handleDispatchTask = async (command: string, priority: number, description: string, requirements: Requirements) => {
    if (backendConnected) {
      try {
        const res = await fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command, priority, ...requirements }),
        });
        if (res.ok) {
          await syncFromBackend();
          return;
        }
      } catch {
        // Report the failed request without creating a simulated task.
      }
      window.alert("Submission failed. Check the scheduler connection and requirements.");
      return;
    }

    const newTask: Task = {
      task_id: nextTaskIdRef.current++,
      command,
      ...requirements,
      priority,
      status: 'staged',
      worker_id: null,
      created_at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      description,
    };

    setTasks((prev) => [...prev, newTask]);
  };

  // Execute staged task(s)
  const handleExecuteTask = async (taskId?: number) => {
    if (backendConnected) {
      try {
        const res = await fetch('/api/tasks/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(taskId !== undefined ? { task_id: taskId } : {}),
        });
        if (res.ok) {
          await syncFromBackend();
          return;
        }
      } catch {
        // Ignore and fall back
      }
    }

    setTasks((prev) =>
      prev
        .map((t) =>
          t.status === 'staged' && (taskId === undefined || t.task_id === taskId)
            ? { ...t, status: 'pending' as const }
            : t
        )
        .sort((a, b) => {
          if (a.status === 'pending' && b.status === 'pending') {
            return b.priority - a.priority;
          }
          return 0;
        })
    );
  };

  // Toggle worker connection (terminates worker when connected to live backend)
  const handleToggleWorkerConnection = async (workerId: number) => {
    if (backendConnected) {
      try {
        await fetch('/api/workers/disconnect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ worker_id: workerId }),
        });
        setTimeout(() => {
          syncFromBackend();
        }, 250);
      } catch {
        // Ignore
      }
      return;
    }

    setWorkers((prev) =>
      prev.map((w) => {
        if (w.worker_id === workerId) {
          const nextConnected = !w.is_connected;
          return {
            ...w,
            is_connected: nextConnected,
            is_busy: nextConnected ? w.is_busy : false,
            active_task: nextConnected ? w.active_task : null,
          };
        }
        return w;
      })
    );
  };

  // Spawn new worker node
  const handleAddWorker = () => {
    const newWorkerId = nextWorkerIdRef.current++;
    const newWorker: Worker = {
      worker_id: newWorkerId,
      socket_fd: workers.length + 4,
      is_connected: true,
      is_busy: false,
      active_task: null,
      tasks_completed: 0,
      ip: '127.0.0.1',
      port: 52150 + workers.length * 2,
      cpu_usage: 8,
      memory_mb: 260,
      uptime_sec: 10,
    };
    setWorkers((prev) => [...prev, simulated(newWorker, prev.length)]);
  };

  // Simulation step: dispatch pending task to available worker (only when backend is offline)
  useEffect(() => {
    if (backendConnected || !isSimulating) return;

    const timer = setInterval(() => {
      // Find highest priority pending task
      const pendingTasks = tasks.filter((t) => t.status === 'pending');
      if (pendingTasks.length === 0) return;

      // Skip list ensures highest priority is first
      const sortedPending = [...pendingTasks].sort((a, b) => b.priority - a.priority);
      const pair = match(sortedPending, workers);
      if (!pair) return;
      const { nextTask, idleWorker } = pair;

      // Assign task to worker
      const executionDuration = Math.floor(1800 + Math.random() * 2000);

      setWorkers((prev) =>
        prev.map((w) =>
          w.worker_id === idleWorker.worker_id
            ? { ...w, is_busy: true, active_task: nextTask, cpu_usage: Math.floor(65 + Math.random() * 30) }
            : w
        )
      );

      setTasks((prev) =>
        prev.map((t) =>
          t.task_id === nextTask.task_id
            ? {
                ...t,
                status: 'running',
                worker_id: idleWorker.worker_id,
                started_at: new Date().toLocaleTimeString(),
              }
            : t
        )
      );

      // Complete execution after duration
      setTimeout(() => {
        const result = generateOutputForCommand(nextTask.command);
        const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);

        const newLog: ExecutionLog = {
          id: `log-${nextTask.task_id}-${Date.now()}`,
          task_id: nextTask.task_id,
          worker_id: idleWorker.worker_id,
          command: nextTask.command,
          priority: nextTask.priority,
          output: result.output,
          exit_code: result.exit_code,
          duration_ms: executionDuration,
          timestamp,
          framed_packet_bytes: nextTask.command.length + result.output.length + 8,
        };

        setLogs((prev) => [newLog, ...prev.slice(0, 19)]);
        setSelectedTaskId(nextTask.task_id);

        setTasks((prev) =>
          prev.map((t) =>
            t.task_id === nextTask.task_id
              ? {
                  ...t,
                  status: 'completed',
                  completed_at: new Date().toLocaleTimeString(),
                  duration_ms: executionDuration,
                  exit_code: result.exit_code,
                  output: result.output,
                }
              : t
          )
        );

        setWorkers((prev) =>
          prev.map((w) =>
            w.worker_id === idleWorker.worker_id
              ? {
                  ...w,
                  is_busy: false,
                  active_task: null,
                  tasks_completed: w.tasks_completed + 1,
                  cpu_usage: Math.floor(10 + Math.random() * 15),
                }
              : w
          )
        );
      }, executionDuration);
    }, 2500);

    return () => clearInterval(timer);
  }, [backendConnected, isSimulating, tasks, workers]);

  return (
    <div className="min-h-screen bg-dotted-pattern flex flex-col font-sans selection:bg-[#FFF08A]">
      
      {/* Top Status Banner */}
      <div className={`${backendConnected ? 'bg-[#B8F2C6]' : 'bg-[#FFF08A]'} border-b-2 border-[#111111] py-2 px-4 text-center`}>
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between text-xs font-bold text-[#111111] gap-2">
          <div className="flex items-center gap-2 mx-auto sm:mx-0">
            <span className={`w-2.5 h-2.5 rounded-full ${backendConnected ? 'bg-[#10B981]' : 'bg-[#F59E0B]'} border border-black animate-pulse`} />
            <span className="uppercase tracking-wider">
              {backendConnected
                ? 'LIVE BACKEND CONNECTED · REAL C SCHEDULER & WORKERS (PORT 8080 / 8081)'
                : 'BACKEND OFFLINE (START ./scheduler) · LOCAL SIMULATION MODE'}
            </span>
          </div>

          <div className="flex items-center gap-2 mx-auto sm:mx-0">
            {!backendConnected && (
              <button
                onClick={() => setIsSimulating(!isSimulating)}
                className="flex items-center gap-1 px-2.5 py-1 bg-white border border-black rounded text-[11px] font-extrabold hover:bg-gray-100 cursor-pointer shadow-[1px_1px_0px_#111111]"
              >
                {isSimulating ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{isSimulating ? 'Pause Engine' : 'Resume Engine'}</span>
              </button>
            )}
            <span className="hidden md:inline text-black/50">|</span>
            <span className="hidden md:inline font-mono">Port 8080 · TCP Framing v2</span>
          </div>
        </div>
      </div>

      {/* Main Navigation Bar */}
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenNewTaskModal={() => setIsTaskModalOpen(true)}
        onRefresh={syncFromBackend}
        isSimulating={backendConnected ? true : isSimulating}
        onToggleSimulation={() => setIsSimulating(!isSimulating)}
      />

      {/* Page Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-12 space-y-12">
        
        {/* Hero Section */}
        <Hero
          onOpenNewTaskModal={() => setIsTaskModalOpen(true)}
          onExploreWorkers={() => handleSelectTab('workers')}
          onExploreQueue={() => handleSelectTab('queue')}
        />

        {/* Section 1: System Overview (4 Stat Cards) */}
        <SystemOverview workers={workers} tasks={tasks} />

        {/* Section 2: Worker Network (Visual Centerpiece) */}
        <WorkerNetwork
          workers={workers}
          tasks={tasks}
          onToggleWorkerConnection={handleToggleWorkerConnection}
          onAddWorker={handleAddWorker}
        />

        {/* Section 3: Task Queue (Priority Queue Table) */}
        <TaskQueue
          tasks={tasks}
          onOpenNewTaskModal={() => setIsTaskModalOpen(true)}
          onSelectTask={(task) => {
            setSelectedTaskId(task.task_id);
            handleSelectTab('execution');
          }}
          onExecuteTask={(taskId) => handleExecuteTask(taskId)}
          onExecuteAll={() => handleExecuteTask()}
        />

        {/* Section 4: Recent Execution & Terminal Output */}
        <RecentExecution logs={logs} selectedTaskId={selectedTaskId} />

        {/* Section 5: Analytics Charts */}
        <Analytics workers={workers} tasks={tasks} />

        {/* Section 6: Architecture Infographic */}
        <Architecture />

      </main>

      {/* Footer */}
      <Footer />

      {/* Task Submission Modal */}
      <TaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        onSubmit={handleDispatchTask}
      />

    </div>
  );
}

export default App;
