import { loadEnvConfig } from "@next/env";
import { defineConfig } from "prisma/config";
import { databaseUrl } from "./src/lib/database-url";

loadEnvConfig(process.cwd(), process.env.NODE_ENV === "development");

// Client generation during install does not connect to a database.
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: process.argv.includes("generate") ? undefined : { url: databaseUrl() },
  migrations: { path: "prisma/migrations" },
});
