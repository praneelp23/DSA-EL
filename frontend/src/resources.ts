import type { Requirements, Worker, Task } from './types';

export const names = ['Low', 'Medium', 'High', 'Extreme'];
export const profiles: Requirements[] = [
  [1, 256, 0], [4, 2048, 30], [8, 8192, 60], [12, 16384, 80],
].map(([min_cpu_cores, min_ram_mb, required_score], i) =>
  ({ complexity: i + 1, min_cpu_cores, min_ram_mb, required_score }));

export function simulated(worker: Worker, i: number): Worker {
  const [cpu_cores, memory_mb, capability_score] =
    [[2,4096,20],[4,8192,45],[8,16384,72],[16,32768,95]][i % 4];
  return { ...worker, cpu_cores, memory_mb, capability_score, available_ram_mb: memory_mb, demo: 1 };
}

export function match(tasks: Task[], workers: Worker[]) {
  for (const task of tasks) {
    const q = { ...profiles[0], ...task };
    const eligible = workers.filter(w => w.is_connected && !w.is_busy &&
      (w.cpu_cores ?? 0) >= q.min_cpu_cores &&
      (w.available_ram_mb ?? 0) >= q.min_ram_mb &&
      (w.capability_score ?? 0) >= q.required_score);
    const rank = (w: Worker) => q.complexity >= 3
      ? (w.capability_score ?? 0) * (100 - w.cpu_usage)
      : -2 * (w.capability_score ?? 0) - w.cpu_usage;
    if (eligible.length) return { nextTask: task, idleWorker: eligible.sort((a,b) => rank(b)-rank(a))[0] };
  }
}
