import { z } from "zod";
import { createEmptyCard, fsrs, type Grade } from "ts-fsrs";
const text = z.string().max(5000);
export const fields = z.object({
  term: text.trim().min(1).max(200),
  context: text,
  type: text,
  ipa: text,
  en: text,
  zh: text,
  tw: text,
  tag: text,
  a: text,
  b: text,
  c: text,
});
export const blank = {
  term: "",
  context: "",
  type: "",
  ipa: "",
  en: "",
  zh: "",
  tw: "",
  tag: "",
  a: "",
  b: "",
  c: "",
};
const date = z.iso.datetime();
const integer = z.number().int().nonnegative();
const schedule = z.object({
  due: date,
  last_review: date.optional(),
  state: integer.max(3),
  reps: integer,
  lapses: integer,
  learning_steps: integer,
  elapsed_days: integer,
  scheduled_days: integer,
  stability: z.number().nonnegative(),
  difficulty: z.number().min(0).max(10),
});
const event = z.object({
  id: z.uuid(),
  time: date,
  rating: integer.min(1).max(4),
  schedule,
});
export const entry = fields.extend({
  definitionSource: z
    .object({ model: z.string(), generatedAt: date })
    .optional(),
  id: z.uuid(),
  created: date,
  fav: z.boolean(),
  done: z.boolean().optional(),
  schedule,
  history: z.array(event),
});
export const library = z.object({
  version: z.literal(2),
  goal: integer.min(1).max(100),
  script: z.enum(["zh", "tw"]),
  prompt: z.enum(["term", "en", "zh"]),
  cards: z.array(entry),
});
export type Library = z.infer<typeof library>;
export type Entry = z.infer<typeof entry>;
export const empty: Library = {
  version: 2,
  goal: 5,
  script: "zh",
  prompt: "term",
  cards: [],
};
export function makeCard(values: typeof blank): Entry {
  return {
    ...values,
    id: crypto.randomUUID(),
    fav: false,
    done: false,
    created: new Date().toISOString(),
    schedule: JSON.parse(JSON.stringify(createEmptyCard())),
    history: [],
  };
}
export const normalize = (s: string) =>
  s.trim().toLowerCase().replace(/\s+/g, " ");
export const key = (c: typeof blank) =>
  JSON.stringify([normalize(c.term), normalize(c.context)]);
const engine = fsrs({ enable_fuzz: false });
export function choices(c: Entry, now: Date) {
  const s = c.schedule;
  const outcomes = engine.repeat(
    {
      ...s,
      due: new Date(s.due),
      last_review: s.last_review ? new Date(s.last_review) : undefined,
    },
    now,
  );
  return ([1, 2, 3, 4] as Grade[]).map((rating) => {
    const card = outcomes[rating].card;
    if (rating === 1) card.due = new Date(+now + 1000);
    const minutes = Math.round((+card.due - +now) / 60000);
    return {
      rating,
      interval:
        rating === 1 ? "1 sec" : minutes < 60
          ? minutes + " min"
          : minutes < 1440
            ? Math.round(minutes / 60) + " hr"
            : Math.round(minutes / 1440) + " d",
      schedule: schedule.parse(JSON.parse(JSON.stringify(card))),
    };
  });
}
export function backup(raw: unknown) {
  const legacy = z
    .object({
      version: z.literal(1),
      cards: z.array(fields.extend({ fav: z.boolean(), due: z.number() })),
    })
    .safeParse(raw);
  if (legacy.success)
    return {
      ...empty,
      cards: legacy.data.cards.map((c) => ({
        ...makeCard(fields.parse(c)),
        fav: c.fav,
      })),
    };
  return library.parse(raw);
}
