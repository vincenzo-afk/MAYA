/** Local mode keeps every record and recording on this computer. It is opt-in because it skips email verification. */
export function isLocalStorageMode(env: NodeJS.ProcessEnv = process.env) {
  return env.MAYA_STORAGE?.trim().toLowerCase() === "local";
}

export const ENV = {
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  groqApiKey: process.env.GROQ_API_KEY ?? "",
};
