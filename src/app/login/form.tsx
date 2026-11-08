"use client";
import { useActionState } from "react";
import { requestCode, verifyCode } from "./actions";

const initial = { email: "", message: "", sent: false };
export function LoginForm() {
  const [request, requestAction, requesting] = useActionState(requestCode, initial);
  const [verify, verifyAction, verifying] = useActionState(verifyCode, initial);
  const email = request.email || verify.email;
  return <div className="auth-form">
    <form action={requestAction}>
      <label htmlFor="email">Email address</label>
      <input id="email" name="email" type="email" defaultValue={email} required autoComplete="email" />
      <button className="button" disabled={requesting}>{request.sent ? "Resend code" : "Send code"}</button>
    </form>
    {request.message && <p role="status">{request.message}</p>}
    {request.sent && <form action={verifyAction}>
      <input type="hidden" name="email" value={email} />
      <label htmlFor="token">Six-digit code</label>
      <input id="token" name="token" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required />
      <button className="button" disabled={verifying}>Sign in</button>
      {verify.message && <p role="alert">{verify.message}</p>}
    </form>}
  </div>;
}
