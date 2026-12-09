import { checkPasscode, setAdminCookie } from "@/lib/auth";
import { body, fail, ok } from "@/lib/http";

export async function POST(req: Request) {
  const { passcode } = await body<{ passcode: string }>(req);
  await new Promise((r) => setTimeout(r, 400)); // slow down guessing
  if (!checkPasscode(passcode)) return fail(401, "Sai passcode");
  await setAdminCookie();
  return ok({ admin: true });
}
