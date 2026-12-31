import { connection } from "next/server";
import { version } from "@/package.json";

export async function GET() {
  await connection();
  return Response.json(
    { ok: true, app: "Nadir", version },
    { headers: { "Cache-Control": "no-store" } },
  );
}
