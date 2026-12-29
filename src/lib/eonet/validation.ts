import { z } from "zod";
import { isCalendarDate } from "@/lib/calendar";
import type { EonetCoordinateNode } from "./types";

const text = z.string().trim().min(1);
const optional = z.string().nullish();
const instant = z.union([z.iso.datetime({ offset: true }), z.string().refine(isCalendarDate)]);
const url = z
  .string()
  .trim()
  .pipe(z.url({ protocol: /^https?$/ }));
const coordinate: z.ZodType<EonetCoordinateNode> = z.lazy(() =>
  z.union([z.number(), z.array(coordinate)]),
);

const category = z.object({ id: text, title: text, description: optional });
export const categoriesResponse = z.object({ categories: z.array(category).min(1) });
export const eventsResponse = z.object({ events: z.array(z.unknown()) });

export const upstreamEvent = z.looseObject({
  id: text.regex(/^[\w.-]+$/),
  title: text,
  description: optional,
  link: url.nullish(),
  closed: instant.nullish(),
  categories: z.array(category),
  sources: z.array(z.looseObject({ id: text, title: optional, url: url.nullish() })),
  geometry: z
    .array(
      z.looseObject({
        date: instant,
        type: optional,
        coordinates: z.array(coordinate).nullish(),
        magnitudeValue: z.number().nullish(),
        magnitudeUnit: optional,
        magnitudeDescription: optional,
      }),
    )
    .min(1),
});
