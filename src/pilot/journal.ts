import { appendFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import { canonical } from "../core/factory";

export const sha256 = (bytes: string | Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
export const EventInputSchema = z
  .object({
    runId: z.string().min(1),
    loop: z.enum(["collection", "delivery", "repair", "gardener"]),
    stage: z.enum([
      "collect",
      "intent",
      "impact",
      "implement",
      "verify",
      "handoff",
      "learn",
    ]),
    attempt: z.number().int().nonnegative(),
    type: z.string().min(1),
    summary: z.string().min(1),
    details: z.record(z.string(), z.unknown()),
  })
  .strict();
export type EventInput = z.infer<typeof EventInputSchema>;
const EventSchema = EventInputSchema.extend({
  sequence: z.number().int().positive(),
  timestamp: z.string().datetime(),
  previousHash: z.string().regex(/^[a-f0-9]{64}$/),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export type PilotEvent = z.infer<typeof EventSchema>;

export class Journal {
  readonly events: PilotEvent[] = [];
  private pending: Promise<unknown> = Promise.resolve();
  private constructor(readonly path: string) {}
  static async create(path: string) {
    await writeFile(path, "", { flag: "wx" });
    return new Journal(path);
  }
  append(input: EventInput): Promise<PilotEvent> {
    const task = this.pending.then(async () => {
      const data = EventInputSchema.parse(input);
      const payload = {
        ...data,
        sequence: this.events.length + 1,
        timestamp: new Date().toISOString(),
        previousHash: this.events.at(-1)?.hash ?? "0".repeat(64),
      };
      const event = EventSchema.parse({
        ...payload,
        hash: sha256(canonical(payload)),
      });
      await appendFile(this.path, JSON.stringify(event) + "\n");
      this.events.push(event);
      return event;
    });
    this.pending = task;
    return task;
  }
}

export function verifyJournal(raw: string) {
  if (!raw.endsWith("\n"))
    throw new Error("Truncated journal: final newline missing");
  const events = raw
    .trim()
    .split("\n")
    .map((line) => EventSchema.parse(JSON.parse(line)));
  let previousHash = "0".repeat(64);
  for (let i = 0; i < events.length; i++) {
    const { hash, ...payload } = events[i];
    if (
      payload.sequence !== i + 1 ||
      payload.previousHash !== previousHash ||
      sha256(canonical(payload)) !== hash
    )
      throw new Error(`Journal integrity failed at event ${i + 1}`);
    previousHash = hash;
  }
  return { events: events.length, head: previousHash };
}
