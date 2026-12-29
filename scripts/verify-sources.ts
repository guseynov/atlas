import { loadEnvConfig } from "@next/env";
import { z } from "zod";

loadEnvConfig(process.cwd(), process.env.NODE_ENV === "development");

async function verify() {
  const { prisma } = await import("../src/lib/db");
  const missing: string[] = [];
  const mismatched: string[] = [];
  const sources = z.array(z.object({ id: z.string(), url: z.string().nullish() }));
  let cursor = "";
  let checked = 0;

  try {
    for (;;) {
      const rows = await prisma.event.findMany({
        where: { id: { gt: cursor } },
        orderBy: { id: "asc" },
        take: 250,
        select: { id: true, raw: true, sources: { select: { sourceId: true, urls: true } } },
      });
      if (!rows.length) break;
      for (const { id, raw, sources: links } of rows) {
        cursor = id;
        checked++;
        const parsed = sources.safeParse((raw as { sources?: unknown } | null)?.sources);
        const expected = parsed.success ? parsed.data.flatMap((item) => {
          const url = item.url?.trim();
          return url && /^https?:\/\//i.test(url) && URL.canParse(url) ? [[item.id, url]] : [];
        }) : [];
        const actual = links.flatMap(({ sourceId, urls }) => urls.map((url) => [sourceId, url]));
        if (!expected.length) missing.push(id);
        if (JSON.stringify(actual.sort()) !== JSON.stringify(expected.sort())) mismatched.push(id);
      }
    }
    console.log(JSON.stringify({ checked, missing, mismatched }));
    if (mismatched.length) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
