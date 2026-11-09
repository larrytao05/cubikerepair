"use client";

import { useActionState } from "react";
import { addAdminAction, type AddAdminState } from "./actions";

const initialState: AddAdminState = { email: "", message: "", kind: "idle" };

export function AddAdminForm() {
  const [state, action, pending] = useActionState(addAdminAction, initialState);
  return <form className="admin-add-form" action={action}>
    <label htmlFor="admin-email">Email address</label>
    <div className="admin-add-controls">
      <input id="admin-email" name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={state.email} />
      <button className="button" type="submit" disabled={pending}>{pending ? "Adding…" : "Add admin"}</button>
    </div>
    <p className="admin-onboarding">Adding an admin does not send an email. They can open the <a href="/login">sign-in page</a> and request a code using this email.</p>
    <p className="admin-result" role="status" aria-live="polite" aria-atomic="true">{pending ? "Adding admin access…" : state.message}</p>
  </form>;
}
