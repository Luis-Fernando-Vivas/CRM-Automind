import { NextResponse } from "next/server";
import { ADMINS, handler, HttpError, requireUser } from "@/server/auth/guard";
import { MAX_UPLOAD_BYTES, saveUpload } from "@/server/import/jobs";

export const runtime = "nodejs";

export const POST = handler(async (req: Request) => {
  await requireUser(ADMINS);
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 1024 * 1024) throw new HttpError(413, "El archivo supera 60 MB");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Adjunta un archivo");
  try {
    return NextResponse.json(await saveUpload(file));
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
