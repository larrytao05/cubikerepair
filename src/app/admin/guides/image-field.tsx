"use client";

import { useState, type ChangeEvent } from "react";
import { isGuideMediaPath, isLegacyImagePath } from "../../../lib/guides/content";
import { IMAGE_INPUT_SIZE_MESSAGE, MAX_IMAGE_INPUT_BYTES } from "../../../lib/media/limits";
import { uploadGuideMedia } from "./media-actions";

type ImageValue = { path: string | null; alt: string | null; caption: string | null };
type UploadFeedback =
  | { kind: "idle" }
  | { kind: "uploading" }
  | { kind: "uploaded" }
  | { kind: "invalid"; message: string }
  | { kind: "forbidden" }
  | { kind: "unavailable" };
type Props = {
  guideId: string;
  pathField: string;
  altField: string;
  captionField: string;
  value: ImageValue;
  errors: Record<string, string>;
  disabled: boolean;
  onChange: (value: ImageValue) => void;
  onPendingChange: (pending: boolean) => void;
};

export function ImageField({ guideId, pathField, altField, captionField, value, errors, disabled, onChange, onPendingChange }: Props) {
  const [feedback, setFeedback] = useState<UploadFeedback>({ kind: "idle" });
  const fieldId = pathField.replaceAll(".", "-");
  const uploading = feedback.kind === "uploading";
  const locked = disabled || uploading;

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > MAX_IMAGE_INPUT_BYTES) {
      setFeedback({ kind: "invalid", message: IMAGE_INPUT_SIZE_MESSAGE });
      return;
    }
    const form = new FormData();
    form.set("guideId", guideId);
    form.set("file", file);
    setFeedback({ kind: "uploading" });
    onPendingChange(true);
    try {
      const result = await uploadGuideMedia(form);
      if (result.kind === "uploaded") {
        onChange({ path: result.path, alt: null, caption: null });
        setFeedback({ kind: "uploaded" });
      } else if (result.kind === "invalid") {
        setFeedback({ kind: "invalid", message: result.message });
      } else if (result.kind === "forbidden") {
        setFeedback({ kind: "forbidden" });
      } else {
        setFeedback({ kind: "unavailable" });
      }
    } catch {
      setFeedback({ kind: "unavailable" });
    } finally {
      onPendingChange(false);
    }
  }

  function changePath(path: string) {
    const nextPath = path || null;
    if (nextPath !== value.path) onChange({ path: nextPath, alt: null, caption: null });
    setFeedback({ kind: "idle" });
  }

  const feedbackText = feedback.kind === "invalid" ? feedback.message : {
    idle: "",
    uploading: "Uploading image…",
    uploaded: "Image uploaded. Add its alt text, then save the guide.",
    forbidden: "Your editor session is no longer available. The guide form is still here.",
    unavailable: "The image could not be uploaded. Try again.",
  }[feedback.kind];

  return (
    <div className="image-field">
      <div className="image-field-controls">
        <div className="form-field">
          <label htmlFor={`${fieldId}-path`}>Image</label>
          <select
            id={`${fieldId}-path`}
            name={pathField}
            value={value.path ?? ""}
            onChange={(event) => changePath(event.target.value)}
            aria-invalid={!!errors[pathField]}
            aria-describedby={errors[pathField] ? `${fieldId}-path-error` : undefined}
            disabled={locked}
          >
            <option value="">No image</option>
            <option value="/images/guides/valves.svg">Bicycle valve types diagram</option>
            {value.path && value.path !== "/images/guides/valves.svg" && (
              <option value={value.path}>{isGuideMediaPath(value.path) ? "Current uploaded image" : "Current diagram"}</option>
            )}
          </select>
          {errors[pathField] && <span id={`${fieldId}-path-error`} className="field-error">{errors[pathField]}</span>}
        </div>
        <div className="form-field">
          <label htmlFor={`${fieldId}-upload`}>Upload or replace image</label>
          <input
            id={`${fieldId}-upload`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={upload}
            disabled={locked}
          />
          {feedbackText && <span role="status">{feedbackText}</span>}
        </div>
      </div>
      <div className="image-field-preview">
        {value.path && (isLegacyImagePath(value.path) || isGuideMediaPath(value.path)) ? (
          <figure className="guide-image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={value.path} alt={value.alt ?? ""} />
          </figure>
        ) : <p className="image-field-empty">No image selected.</p>}
        <div className="form-field">
          <label htmlFor={`${fieldId}-alt`}>Image alt text</label>
          <input
            id={`${fieldId}-alt`}
            name={altField}
            value={value.alt ?? ""}
            onChange={(event) => onChange({ ...value, alt: event.target.value || null })}
            aria-invalid={!!errors[altField]}
            aria-describedby={errors[altField] ? `${fieldId}-alt-error` : undefined}
            disabled={locked}
          />
          {errors[altField] && <span id={`${fieldId}-alt-error`} className="field-error">{errors[altField]}</span>}
        </div>
        <div className="form-field">
          <label htmlFor={`${fieldId}-caption`}>Image caption</label>
          <input
            id={`${fieldId}-caption`}
            name={captionField}
            value={value.caption ?? ""}
            onChange={(event) => onChange({ ...value, caption: event.target.value || null })}
            aria-invalid={!!errors[captionField]}
            aria-describedby={errors[captionField] ? `${fieldId}-caption-error` : undefined}
            disabled={locked}
          />
          {errors[captionField] && <span id={`${fieldId}-caption-error`} className="field-error">{errors[captionField]}</span>}
        </div>
      </div>
    </div>
  );
}
