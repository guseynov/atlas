export function databaseUrl() {
  const value = process.env.DATABASE_URL?.trim();
  if (!value || !/^postgres(ql)?:\/\//.test(value) || !URL.canParse(value)) {
    throw new Error("Set DATABASE_URL to a PostgreSQL connection string.");
  }
  return value;
}
