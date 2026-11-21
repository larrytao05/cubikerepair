import { randomUUID } from "node:crypto";
import { requireEditor } from "../../../../lib/auth/guard";
import { ProviderForm, emptyProvider } from "../provider-form";
export default async function NewProvider() {
  const client = await requireEditor();
  const { data, error } = await client.from("repair_services").select("guide_id,label").order("label").order("guide_id");
  if (error) throw new Error("Unable to load repair services.");
  return <ProviderForm id={randomUUID()} initial={emptyProvider} initialVersion={0} initialListed={false} selected={[]} services={data} />;
}
