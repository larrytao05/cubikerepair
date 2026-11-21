import { connection } from "next/server";
import { listRepairProviders } from "../../lib/directory/queries";
import Directory from "./directory";

export default async function ShopsPage({ searchParams }: {
  searchParams: Promise<{ service?: string | string[] }>;
}) {
  await connection();
  const { service } = await searchParams;
  return <Directory data={await listRepairProviders({ service })} />;
}
