export function databaseUrl() {
  const preview = process.env.VERCEL_ENV === "preview";
  const key = preview ? "PREVIEW_DATABASE_URL" : "DATABASE_URL";
  const value = process.env[key]?.trim();
  if (!value || !/^postgres(ql)?:\/\//.test(value) || !URL.canParse(value)) {
    throw new Error(`Set ${key} to a PostgreSQL connection string.`);
  }
  if (preview && value === process.env.DATABASE_URL?.trim()) {
    throw new Error("Use a separate database for preview deployments.");
  }
  return value;
}
