import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";

const mailUrl = "http://127.0.0.1:54324/api/v1";

export function localClient(key) {
  return createClient("http://127.0.0.1:54321", key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function sql(statement) {
  execFileSync("docker", ["exec", "-i", "supabase_db_cubikerepair", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"], {
    input: statement, stdio: ["pipe", "ignore", "pipe"],
  });
}

async function messagesFor(email) {
  const response = await fetch(`${mailUrl}/messages`);
  if (!response.ok) throw new Error("Unable to read local inbox.");
  const data = await response.json();
  return data.messages.filter(message => message.To.some(recipient => recipient.Address === email));
}

export async function deliveredCode(email) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const [message] = await messagesFor(email);
    if (message) {
      const response = await fetch(`${mailUrl}/message/${message.ID}`);
      if (!response.ok) throw new Error("Unable to read local message.");
      const detail = await response.json();
      const code = (detail.Text || detail.HTML).match(/\b\d{6}\b/);
      if (!code) throw new Error("Code missing from local message.");
      return code[0];
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error("Local message was not delivered.");
}

export async function clearMail(email) {
  const messages = await messagesFor(email);
  if (!messages.length) return;
  const response = await fetch(`${mailUrl}/messages`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ IDs: messages.map(message => message.ID) }),
  });
  if (!response.ok) throw new Error("Unable to remove fixture messages.");
}
