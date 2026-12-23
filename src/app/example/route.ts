import { buildExample } from "@/server/example";

/** Built once at deploy time. Nothing here runs per visitor. */
export const dynamic = "force-static";

export const GET = () => Response.json(buildExample());
