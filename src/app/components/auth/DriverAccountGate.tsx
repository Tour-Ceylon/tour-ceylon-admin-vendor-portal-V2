import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate } from "react-router";
import { useAuth as useClerkAuth, useClerk, useSignUp, useUser } from "@clerk/clerk-react";
import { ArrowLeft, Car } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { clerkMessage, createSignUp, verifySignUpCode } from "../../lib/clerkSignUp";

const RETURN_TO = "/register?role=driver";
const SIGN_IN_PATH = `/login?redirect=${encodeURIComponent(RETURN_TO)}`;

export interface DriverAccount {
  email: string;
  fullName: string;
  switchAccount: () => void;
}

interface DriverAccountGateProps {
  onBack?: () => void;
  children: (account: DriverAccount) => ReactNode;
}

const inputClass = "w-full px-3 py-2.5 rounded-lg text-[13px] outline-none";
const inputStyle = {
  background: "var(--input-background)",
  border: "1px solid var(--border-light)",
  color: "var(--text-primary)",
};
const buttonClass = "block w-full py-2.5 rounded-lg text-[13px] font-semibold text-center disabled:opacity-50";
const buttonStyle = { background: "linear-gradient(135deg, #1d4ed8, #2563eb)", color: "white" };
const linkStyle = { color: "var(--accent-navy-light)" };

function Card({ title, text, error, children }: { title: string; text: string; error?: string | null; children?: ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: "var(--bg-main)" }}>
      <div
        className="w-full max-w-md rounded-xl p-8 space-y-4"
        style={{ background: "var(--bg-panel)", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-lg)" }}
      >
        <div className="text-center">
          <Car size={32} className="mx-auto mb-3" style={linkStyle} />
          <h1 className="text-[20px]" style={{ color: "var(--text-primary)", fontWeight: 700 }}>{title}</h1>
          <p className="text-[13px] mt-2" style={{ color: "var(--text-tertiary)" }}>{text}</p>
        </div>
        {error && (
          <div role="alert" className="p-3 rounded-lg text-[13px]" style={{ background: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.3)", color: "#ef4444" }}>
            {error}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/**
 * Driver sign-up needs a signed-in account with a verified email. This shows the steps to get
 * one, then renders the application form. The server makes the final checks.
 */
export function DriverAccountGate({ onBack, children }: DriverAccountGateProps) {
  const { isLoaded, isSignedIn } = useClerkAuth();
  const { user: clerkUser } = useUser();
  const { signOut } = useClerk();
  const { user, loading, error } = useAuth();
  // Once the form is up it stays up, so a profile reload never clears what was typed.
  const formShown = useRef(false);

  const switchAccount = () => void signOut({ redirectUrl: RETURN_TO });

  if (!isLoaded || (isSignedIn && !clerkUser)) return <Card title="Driver Registration" text="Loading your account..." />;

  if (!isSignedIn || !clerkUser) {
    formShown.current = false;
    return <CreateAccount onBack={onBack} />;
  }

  const primaryEmail = clerkUser.primaryEmailAddress;
  if (!formShown.current) {
    // Wait for the profile (or a failed load) before deciding what this account should see.
    if (!user && (loading || !error)) return <Card title="Driver Registration" text="Loading your account..." />;
    // Already a driver: the portal shows the right screen for their application.
    if (user?.role === "driver") return <Navigate to="/dashboard" replace />;
    if (user?.role === "admin" || user?.role === "vendor") {
      return (
        <Card
          title="Use a different account"
          text={`You are signed in with an ${user.role === "admin" ? "admin" : "vendor"} account, which cannot be registered as a driver.`}
        >
          <button type="button" onClick={switchAccount} className={buttonClass} style={buttonStyle}>
            Sign out and use another account
          </button>
          <Link to="/dashboard" className="block text-center text-[12px] underline" style={linkStyle}>
            Back to my portal
          </Link>
        </Card>
      );
    }
  }

  if (primaryEmail?.verification?.status !== "verified") {
    return <VerifyEmail email={primaryEmail} onVerified={() => clerkUser.reload()} onSwitch={switchAccount} />;
  }

  formShown.current = true;
  return (
    <>
      {children({ email: primaryEmail.emailAddress, fullName: clerkUser.fullName || "", switchAccount })}
    </>
  );
}

/** For someone with no session: sign in, or create an account and verify its email. */
function CreateAccount({ onBack }: { onBack?: () => void }) {
  const { isLoaded, signUp, setActive } = useSignUp();
  const [step, setStep] = useState<"form" | "verify">("form");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeSignUpRef = useRef<any>(null);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setLoading(true);
    setError(null);
    try {
      await action();
    } catch (err: any) {
      console.error(err);
      setError(clerkMessage(err, fallback));
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (!isLoaded || !signUp) throw new Error("Sign-up is still loading. Please try again in a moment.");
      const created = await createSignUp(signUp, { email: email.trim(), password, fullName });
      if (created.status === "complete" && created.createdSessionId) {
        await setActive!({ session: created.createdSessionId });
        return;
      }
      activeSignUpRef.current = created;
      await created.prepareEmailAddressVerification({ strategy: "email_code" });
      setStep("verify");
    }, "We could not create your account. Please try again.");
  };

  const handleVerify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const attempt = await verifySignUpCode(activeSignUpRef.current, code, email.trim());
      await setActive!({ session: attempt.createdSessionId });
    }, "We could not verify that code. Please try again.");
  };

  if (step === "verify") {
    return (
      <Card title="Check your email" text={`We sent a verification code to ${email}. Enter it to continue to the driver form.`} error={error}>
        <form onSubmit={handleVerify} className="space-y-4">
          <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="Verification code" required className={`${inputClass} text-center tracking-[0.3em]`} style={inputStyle} />
          <button type="submit" disabled={loading || !code.trim()} className={buttonClass} style={buttonStyle}>
            {loading ? "Verifying..." : "Verify and continue"}
          </button>
        </form>
        <div className="flex justify-between text-[12px]">
          <button type="button" onClick={() => { setStep("form"); setError(null); }} style={{ color: "var(--text-secondary)" }}>
            Use a different email
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void run(() => activeSignUpRef.current.prepareEmailAddressVerification({ strategy: "email_code" }), "We could not send a new code. Please try again.")}
            style={linkStyle}
          >
            Send a new code
          </button>
        </div>
      </Card>
    );
  }

  return (
    <Card title="Create your account first" text="To register as a driver, sign in, or create an account and verify your email. You will then continue to the driver form." error={error}>
      <Link to={SIGN_IN_PATH} className={buttonClass} style={buttonStyle}>
        I already have an account: sign in
      </Link>
      <p className="text-center text-[11px]" style={{ color: "var(--text-tertiary)" }}>or create a new account</p>
      <form onSubmit={handleCreate} className="space-y-3">
        <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name" autoComplete="name" required className={inputClass} style={inputStyle} />
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" autoComplete="email" required className={inputClass} style={inputStyle} />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (minimum 8 characters)" autoComplete="new-password" minLength={8} required className={inputClass} style={inputStyle} />
        {/* Clerk renders its bot check here when the instance has it switched on */}
        <div id="clerk-captcha" />
        <button type="submit" disabled={loading} className={buttonClass} style={buttonStyle}>
          {loading ? "Creating account..." : "Create account"}
        </button>
      </form>
      <Link
        to="/login"
        onClick={onBack ? (e) => { e.preventDefault(); onBack(); } : undefined}
        className="flex items-center justify-center gap-2 text-[12px]"
        style={{ color: "var(--text-secondary)" }}
      >
        <ArrowLeft size={13} />
        {onBack ? "Change Role" : "Back to Login"}
      </Link>
    </Card>
  );
}

/** For a signed-in account whose primary email is not verified yet. */
function VerifyEmail({ email, onVerified, onSwitch }: { email: any; onVerified: () => Promise<unknown>; onSwitch: () => void }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setLoading(true);
    setError(null);
    try {
      await action();
    } catch (err: any) {
      setError(clerkMessage(err, "We could not verify your email. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  const sendCode = () =>
    void run(async () => {
      await email.prepareVerification({ strategy: "email_code" });
      setSent(true);
    });

  const handleVerify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await email.attemptVerification({ code: code.trim() });
      await onVerified();
    });
  };

  return (
    <Card
      title="Verify your email"
      text={
        email
          ? `Please verify ${email.emailAddress} before registering as a driver.`
          : "This account has no email address. Please use an account with a verified email."
      }
      error={error}
    >
      {email && sent && (
        <form onSubmit={handleVerify} className="space-y-3">
          <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="Verification code" required className={`${inputClass} text-center tracking-[0.3em]`} style={inputStyle} />
          <button type="submit" disabled={loading || !code.trim()} className={buttonClass} style={buttonStyle}>
            Verify and continue
          </button>
        </form>
      )}
      {email && (
        <button type="button" onClick={sendCode} disabled={loading} className={buttonClass} style={sent ? linkStyle : buttonStyle}>
          {sent ? "Send a new code" : "Send verification code"}
        </button>
      )}
      <button type="button" onClick={onSwitch} className="block w-full text-[12px] underline" style={{ color: "var(--text-secondary)" }}>
        Use a different account
      </button>
    </Card>
  );
}
