import { parseArgs } from "node:util";
import pino from "pino";

const logger = pino({ name: "benchmark" });

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    user: { type: "string", default: "athlete-50k" },
    iterations: { type: "string", default: "50" },
    pages: { type: "string", default: "100" },
  },
});

interface Scenario {
  name: string;
  path: string;
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function timed(path: string): Promise<{ ms: number; body: unknown }> {
  const started = performance.now();
  const response = await fetch(`${args.url}${path}`);
  const body: unknown = await response.json();
  const ms = performance.now() - started;
  if (!response.ok) throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
  return { ms, body };
}

async function measure(scenario: Scenario, iterations: number) {
  await timed(scenario.path);
  const samples: number[] = [];
  for (let i = 0; i < iterations; i += 1) samples.push((await timed(scenario.path)).ms);
  samples.sort((a, b) => a - b);
  return {
    scenario: scenario.name,
    p50: Number(percentile(samples, 50).toFixed(1)),
    p95: Number(percentile(samples, 95).toFixed(1)),
    max: Number(samples.at(-1)?.toFixed(1)),
  };
}

async function walkPages(base: string, pages: number) {
  let cursor: string | null = null;
  const samples: number[] = [];
  for (let page = 0; page < pages; page += 1) {
    const path: string = cursor ? `${base}&cursor=${encodeURIComponent(cursor)}` : base;
    const { ms, body } = await timed(path);
    samples.push(ms);
    cursor = (body as { meta: { nextCursor: string | null } }).meta.nextCursor;
    if (!cursor) break;
  }
  return {
    scenario: `history: walk ${samples.length} pages of 100`,
    first: Number(samples[0].toFixed(1)),
    last: Number(samples.at(-1)?.toFixed(1)),
    max: Number(Math.max(...samples).toFixed(1)),
  };
}

async function main(): Promise<void> {
  const user = `/api/v1/users/${args.user}`;
  const scenarios: Scenario[] = [
    { name: "history: first page", path: `${user}/workouts` },
    { name: "history: 100 per page, unit=lb", path: `${user}/workouts?limit=100&unit=lb` },
    { name: "history: exercise=bench", path: `${user}/workouts?exercise=bench` },
    { name: "history: exercise with no match", path: `${user}/workouts?exercise=zzz` },
    { name: "history: muscleGroup=quadriceps", path: `${user}/workouts?muscleGroup=quadriceps` },
    {
      name: "history: one month range",
      path: `${user}/workouts?from=2025-03-01&to=2025-03-31&timezone=Asia/Ho_Chi_Minh`,
    },
    { name: "records: all time", path: `${user}/personal-records?exercise=Bench%20Press` },
    {
      name: "records: one month, five years ago",
      path: `${user}/personal-records?exercise=Bench%20Press&from=2021-12-01&to=2021-12-31`,
    },
    {
      name: "records: compare month vs previous",
      path: `${user}/personal-records/compare?exercise=Deadlift&period=month`,
    },
    {
      name: "records: compare year vs previous",
      path: `${user}/personal-records/compare?exercise=Deadlift&period=year&unit=lb`,
    },
  ];

  const iterations = Number(args.iterations);
  const results = [];
  for (const scenario of scenarios) results.push(await measure(scenario, iterations));
  logger.info({ iterations, results }, "latency in ms");
  logger.info(await walkPages(`${user}/workouts?limit=100`, Number(args.pages)), "deep pagination");
}

main().catch((error: unknown) => {
  logger.error({ err: error }, "benchmark failed");
  process.exit(1);
});
