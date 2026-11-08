import { notFound } from "next/navigation";
import { getEditorGuide } from "../../../../../lib/guides/editor-queries";
import { documentFromRow } from "../../form-data";
import { GuideForm } from "../../guide-form";

export default async function EditGuide({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const guide = await getEditorGuide(id);
  if (!guide) notFound();
  if (guide.status !== "draft" && guide.status !== "published")
    throw new Error("Invalid guide status.");
  return (
    <GuideForm
      id={id}
      version={guide.version}
      status={guide.status}
      initial={documentFromRow(guide)}
    />
  );
}
