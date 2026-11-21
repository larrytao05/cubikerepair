"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { writeProvider } from "./actions";
import { ProviderPhotoField } from "./provider-photo-field";

type Provider = { name: string; kind: string; street_address: string; city: string; state: string; zip: string; phone: string | null; website: string | null; visit_notes: string | null; photo_path: string | null; photo_alt: string | null };
export const emptyProvider: Provider = { name: "", kind: "bike_shop", street_address: "", city: "", state: "", zip: "", phone: "", website: "", visit_notes: "", photo_path: null, photo_alt: null };
type TextField = Exclude<keyof Provider, "kind" | "photo_path" | "photo_alt">;
export function ProviderForm({ id, initial, initialVersion, initialListed, selected, services }: { id: string; initial: Provider; initialVersion: number; initialListed: boolean; selected: string[]; services: { guide_id: string; label: string }[] }) {
  const router = useRouter();
  const [document, setDocument] = useState(initial);
  const [assigned, setAssigned] = useState(selected);
  const [version, setVersion] = useState(initialVersion);
  const [listed, setListed] = useState(initialListed);
  const [baseline, setBaseline] = useState(() => JSON.stringify([initial, selected]));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = useRef(false);
  const dirty = JSON.stringify([document, assigned]) !== baseline;
  function field(name: TextField, label: string, multiline = false) {
    const props = { id: name, name, value: document[name] ?? "", onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDocument({ ...document, [name]: event.target.value }), "aria-invalid": !!errors[name], "aria-describedby": errors[name] ? `${name}-error` : undefined };
    return <div className="form-field"><label htmlFor={name}>{label}</label>{multiline ? <textarea {...props} rows={4} /> : <input {...props} />}{errors[name] && <span className="field-error" id={`${name}-error`}>{errors[name]}</span>}</div>;
  }
  async function write(change: { kind: "save" } | { kind: "visibility"; listed: boolean }) {
    if (busy.current || uploading) return;
    if (change.kind === "visibility" && dirty) { setMessage("Save or discard your changes before changing visibility."); return; }
    busy.current = true; setPending(true); setErrors({}); setMessage("");
    try {
      const result = await writeProvider(id, version, change.kind === "save" ? { kind: "save", document, services: assigned } : change);
      if (result.kind === "saved") {
        setVersion(result.version);
        if (change.kind === "visibility") setListed(change.listed);
        else { setBaseline(JSON.stringify([document, assigned])); if (version === 0) router.replace(`/admin/shops/${id}/edit`); }
        setMessage(change.kind === "save" ? "Provider saved." : change.listed ? "Provider listed." : "Provider hidden.");
      } else if (result.kind === "invalid") { setErrors(result.errors); setMessage("Review the errors below."); }
      else if (result.kind === "conflict") setMessage("This provider changed elsewhere. Copy your changes and reload before saving.");
      else if (result.kind === "forbidden") setMessage("You no longer have permission to edit providers.");
      else setMessage("The result could not be confirmed. Reload and check the saved provider before trying again.");
    } catch { setMessage("The result could not be confirmed. Reload and check the saved provider before trying again."); }
    finally { busy.current = false; setPending(false); }
  }
  return (
    <section className="editor-page">
      <div className="editor-toolbar">
        <h1>{version ? "Edit provider" : "New provider"}</h1>
        <Link href="/admin/shops">Manage providers</Link>
      </div>
      <p>Status: {listed ? "Listed" : "Hidden"}</p>
      <p role="status">{message}</p>
      {(errors.document || errors.version) && <p className="field-error">{errors.document || errors.version}</p>}
      <form onSubmit={event => { event.preventDefault(); void write({ kind: "save" }); }}>
        <fieldset disabled={pending || uploading}>
          <section>
            <h2>Provider details</h2>
            {field("name", "Name")}
            <div className="form-field">
              <label htmlFor="kind">Type</label>
              <select id="kind" value={document.kind}
                onChange={event => setDocument({ ...document, kind: event.target.value })}
                aria-invalid={!!errors.kind} aria-describedby={errors.kind ? "kind-error" : undefined}>
                <option value="bike_shop">Bike shop</option>
                <option value="fixed_location_program">Fixed-location program</option>
              </select>
              {errors.kind && <span className="field-error" id="kind-error">{errors.kind}</span>}
            </div>
            {field("street_address", "Street address")}
            {field("city", "City")}
            {field("state", "State")}
            {field("zip", "ZIP")}
            {field("phone", "Phone")}
            {field("website", "Website")}
            {field("visit_notes", "Visit notes", true)}
          </section>
          <section>
            <h2>Repair services</h2>
            <p>Select the repairs this provider offers. No selection is required.</p>
            {services.map(service => (
              <div key={service.guide_id}>
                <label>
                  <input type="checkbox" checked={assigned.includes(service.guide_id)}
                    onChange={event => setAssigned(event.target.checked
                      ? [...assigned, service.guide_id]
                      : assigned.filter(value => value !== service.guide_id))} /> {service.label}
                </label>
              </div>
            ))}
            {errors.services && <span className="field-error">{errors.services}</span>}
          </section>
          {version > 0 && (
            <section>
              <h2>Photo</h2>
              <ProviderPhotoField providerId={id}
                value={{ path: document.photo_path, alt: document.photo_alt }}
                altError={errors.photo_alt}
                disabled={pending}
                onPendingChange={setUploading}
                onChange={photo => setDocument(current => ({ ...current, photo_path: photo.path, photo_alt: photo.alt }))} />
              {errors.photo_path && <p className="field-error">{errors.photo_path}</p>}
            </section>
          )}
          <div className="form-actions">
            <button className="button" type="submit">Save provider</button>
            {version > 0 && (
              <button type="button" onClick={() => void write({ kind: "visibility", listed: !listed })}>
                {listed ? "Hide provider" : "List provider"}
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </section>
  );
}
