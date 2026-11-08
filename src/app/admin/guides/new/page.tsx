import { randomUUID } from "node:crypto";
import { requireEditor } from "../../../../lib/auth/guard";
import { GuideForm } from "../guide-form";
import { emptyDocument } from "../form-data";

export default async function NewGuide() {
  await requireEditor();
  return (
    <GuideForm
      id={randomUUID()}
      version={0}
      status="draft"
      initial={emptyDocument()}
    />
  );
}
