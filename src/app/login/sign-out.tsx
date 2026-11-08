"use client";
import { useActionState } from "react";
import { signOut } from "./actions";
export function SignOut() {
  const [message, action, pending] = useActionState(signOut, "");
  return <form action={action}><button className="button" disabled={pending}>Sign out</button>{message && <p role="alert">{message}</p>}</form>;
}
