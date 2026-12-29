# Capability-aware distributed scheduler

Use Linux or WSL with GCC, Make, Python 3 and Node.js 24. Extract the whole directory. Start all commands from the project root in separate terminals. Keep the scheduler terminal open. Use this project only on an isolated, trusted lab network. The original API accepts shell commands without authentication and workers execute them under their own accounts.

## Quick demo

Run `make demo` from the project root in Linux or WSL with ports 8080 and 8081 free. It starts a loopback-only master and three simulated workers, runs the examples below and prints the assignments. Leave it running. In a second terminal run `cd frontend`, `npm ci` and `npm run dev`. Open the URL printed by Vite. Press Ctrl+C in each terminal to stop. Do not start a second master.

| Command | Priority | Profile | Expected worker score |
|---|---:|---|---:|
| echo heavy | 90 | High | 90 |
| echo medium | 70 | Medium | 45 |
| echo light | 50 | Low | 20 |

Choose profiles manually. These commands demonstrate routing without running a CPU stress test. Use Stage Task for each, then Execute All.

## Run

1. Master terminal — run `make` then `./scheduler`. Ports 8080 and 8081 must be available.
2. Worker terminals — run `./worker 127.0.0.1` on the same computer, or substitute the master IP on another Linux host. Rebuild both ends together. The new framed protocol requires a CAP1 registration before RUN commands.
3. Dashboard terminal — run `cd frontend`, `npm ci`, then `npm run dev`. Open the local URL printed by Vite. Confirm the backend is connected. The offline dashboard simulates jobs locally. The included dist build needs a server that proxies /api to port 8081, as the Vite development configuration does.
4. In Dispatch New Task, enter a command and priority. Select a profile and optionally change its minimums. Stage the task, then use Execute in the queue. The terminal accepts a priority like 90/3 for High. Plain priorities default to Low.

## Demo on one computer

Instead of the automatic worker, start each line in a separate terminal and wait for all three worker cards.

```sh
./worker 127.0.0.1 --cores 2 --ram 4096 --score 20
./worker 127.0.0.1 --cores 4 --ram 8192 --score 45
./worker 127.0.0.1 --cores 12 --ram 32768 --score 90
```

Stage three jobs such as `sleep 3 && echo heavy`, `sleep 3 && echo medium` and `echo light` with High, Medium and Low profiles respectively. Execute together. Expect scores 90, 45 and 20 respectively. Raise a job's minimum RAM to 40000 MB to demonstrate backfilling. It waits while smaller jobs run. A fourth demo worker with 64000 MB and score 95 can pick it up. Demo values are advertised capacity only and do not change real execution speed or constrain resources.

## Scheduling rules

| Profile | API complexity | Logical CPUs | Available MB | Score |
|---|---:|---:|---:|---:|
| Low | 1 | 1 | 256 | 0 |
| Medium | 2 | 4 | 2048 | 30 |
| High | 3 | 8 | 8192 | 60 |
| Extreme | 4 | 12 | 16384 | 80 |

POST /api/tasks accepts command, priority and optional integer fields complexity, min_cpu_cores, min_ram_mb and required_score. POST /api/tasks/execute with {} releases staged tasks. GET /api/state shows resource fields and assignments.

The master scans the Skip List in descending priority, FIFO within ties. It removes the first runnable job and reserves its worker under one lock. Blocked jobs keep their place. No running job is preempted. A short-lived AVL tree indexed by score and slot is rebuilt for each matching pass over up to 32 idle workers. Building costs O(W log W). With custom limits and load, checking N blocked jobs can cost O(NW). The tree prunes branches that cannot improve a match.

Live score uses up to 70 points for logical CPUs (16 saturates) plus 30 for total memory (32768 MB saturates), rounded down per component. This is a hardware estimate, not a benchmark. Linux workers report host metrics at registration, approximately every two seconds while idle and after each job. Busy cards retain the last sample. The first CPU sample averages since boot. Multiple processes on one host share physical resources.

High and Extreme maximize score times idle CPU fraction. Low and Medium minimize excess score plus half the CPU usage percentage. Ties favor the earlier registry slot. All three minimums are mandatory. A task without a match can wait indefinitely. Interrupted commands are marked failed rather than automatically replayed, since a command could have side effects.

## Verify

Stop the master and workers first. Run `make test` from the root with ports 8080 and 8081 free. The integration test starts local processes, runs echo commands and stops its processes. Disconnect notices during test teardown are expected. Run `npm run build` in frontend to type-check and rebuild the UI.

