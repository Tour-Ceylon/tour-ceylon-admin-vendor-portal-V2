/**
 * Helpers for the portal's custom Clerk sign-up forms (vendor application and driver sign-up).
 * The password goes to Clerk from the browser and never through our server.
 */

export function generateUsername(rawEmail: string, suffix = false): string {
  const prefix = (rawEmail.split("@")[0] || "").toLowerCase();
  // Convert dots, hyphens, and non-alphanumeric into clean underscores: trt-stay-vendor -> trt_stay_vendor
  let clean = prefix.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (clean.length < 4) clean = `user_${clean}`;
  if (suffix) {
    return `${clean.slice(0, 24)}_${Math.floor(1000 + Math.random() * 9000)}`;
  }
  return clean.slice(0, 30);
}

export const clerkMessage = (err: any, fallback: string): string =>
  err?.errors?.[0]?.longMessage || err?.errors?.[0]?.message || err?.message || fallback;

/** Start a sign-up, retrying once with another username if the first one is taken. */
export async function createSignUp(
  signUp: any,
  { email, password, fullName }: { email: string; password: string; fullName: string },
): Promise<any> {
  const [firstName, ...rest] = fullName.trim().split(/\s+/);
  const basePayload = {
    emailAddress: email,
    password,
    firstName,
    lastName: rest.join(" ") || undefined,
  };

  try {
    return await signUp.create({ ...basePayload, username: generateUsername(email) });
  } catch (createErr: any) {
    const isUsernameTaken = createErr?.errors?.some(
      (item: any) =>
        item?.meta?.paramName === "username" ||
        String(item?.message || "").toLowerCase().includes("username")
    );
    if (!isUsernameTaken) throw createErr;
    return signUp.create({ ...basePayload, username: generateUsername(email, true) });
  }
}

/** Check the emailed code. Returns a completed sign-up, or throws with a message to show. */
export async function verifySignUpCode(signUp: any, code: string, email: string): Promise<any> {
  let attempt = await signUp.attemptEmailAddressVerification({ code: code.trim() });
  if (attempt.status !== "complete" && attempt.missingFields?.includes("username")) {
    try {
      attempt = await attempt.update({ username: generateUsername(email) });
    } catch {
      attempt = await attempt.update({ username: generateUsername(email, true) });
    }
  }
  if (attempt.status !== "complete") {
    throw new Error(
      attempt.missingFields?.length
        ? `Your account needs one more detail: ${attempt.missingFields.join(", ")}. Please contact support.`
        : "That code was not accepted. Check it and try again."
    );
  }
  return attempt;
}
