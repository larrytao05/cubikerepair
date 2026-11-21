import { notFound } from "next/navigation";
import { requireEditor } from "../../../../../lib/auth/guard";
import { ProviderForm } from "../../provider-form";
export default async function EditProvider({ params }: { params: Promise<{ id: string }> }) {
  const client = await requireEditor();
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [provider, services] = await Promise.all([client.from("repair_providers").select("*,repair_provider_services(service_guide_id)").eq("id", id).maybeSingle(), client.from("repair_services").select("guide_id,label").order("label").order("guide_id")]);
  if (provider.error || services.error) throw new Error("Unable to load provider.");
  if (!provider.data) notFound();
  const { version, is_listed, repair_provider_services, ...document } = provider.data;
  return <ProviderForm id={id} initial={document} initialVersion={version} initialListed={is_listed} selected={repair_provider_services.map(s => s.service_guide_id)} services={services.data} />;
}
