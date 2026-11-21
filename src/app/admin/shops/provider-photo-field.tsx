"use client";

import { useState, type ChangeEvent } from "react";
import { IMAGE_INPUT_SIZE_MESSAGE, MAX_IMAGE_INPUT_BYTES } from "../../../lib/media/limits";
import { uploadProviderMedia } from "./provider-media-actions";

type Photo = { path: string | null; alt: string | null };
type Props = {
  providerId: string;
  value: Photo;
  disabled: boolean;
  altError?: string;
  onChange: (value: Photo) => void;
  onPendingChange: (pending: boolean) => void;
};

export function ProviderPhotoField({ providerId, value, disabled, altError, onChange, onPendingChange }: Props) {
  const [status, setStatus] = useState("");
  const [uploading, setUploading] = useState(false);
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > MAX_IMAGE_INPUT_BYTES) return setStatus(IMAGE_INPUT_SIZE_MESSAGE);
    const form = new FormData();
    form.set("providerId", providerId);
    form.set("file", file);
    setUploading(true);
    onPendingChange(true);
    setStatus("Uploading photo…");
    try {
      const result = await uploadProviderMedia(form);
      if (result.kind === "uploaded") {
        onChange({ path: result.path, alt: null });
        setStatus("Photo uploaded. Add alt text and save the provider.");
      } else if (result.kind === "invalid") setStatus(result.message);
      else if (result.kind === "forbidden") setStatus("Your editor session is no longer available.");
      else setStatus("The photo could not be uploaded. Try again.");
    } catch {
      setStatus("The photo could not be uploaded. Try again.");
    } finally {
      setUploading(false);
      onPendingChange(false);
    }
  }
  return <div className="image-field">
    <div className="form-field">
      <label htmlFor="provider-photo-upload">Upload or replace photo</label>
      <input id="provider-photo-upload" type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={disabled || uploading} />
      {status && <span role="status">{status}</span>}
    </div>
    {value.path && <div className="image-field-preview">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={value.path} alt={value.alt ?? ""} style={{ maxWidth: "100%", maxHeight: "220px" }} />
      <div className="form-field">
        <label htmlFor="provider-photo-alt">Photo alt text</label>
        <input id="provider-photo-alt" value={value.alt ?? ""}
          onChange={event => onChange({ ...value, alt: event.target.value || null })} disabled={disabled || uploading} required
          aria-invalid={!!altError} aria-describedby={altError ? "provider-photo-alt-error" : undefined} />
        {altError && <span className="field-error" id="provider-photo-alt-error">{altError}</span>}
      </div>
      <button type="button" disabled={disabled || uploading} onClick={() => { onChange({ path: null, alt: null }); setStatus(""); }}>Remove photo</button>
    </div>}
  </div>;
}
