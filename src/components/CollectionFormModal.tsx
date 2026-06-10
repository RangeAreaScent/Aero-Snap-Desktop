import { useState } from "react";
import type { AircraftCollection } from "../types";
import { Modal } from "./Modal";

interface Props {
  title: string;
  submitLabel: string;
  initial?: {
    name?: string;
    kind?: AircraftCollection["kind"];
    model?: string | null;
    manufacturer?: string | null;
    notes?: string | null;
  };
  onSubmit: (form: {
    name: string;
    kind: AircraftCollection["kind"];
    model: string | null;
    manufacturer: string | null;
    notes: string | null;
  }) => void;
  onClose: () => void;
}

export function CollectionFormModal({
  title, submitLabel, initial, onSubmit, onClose,
}: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<AircraftCollection["kind"]>(initial?.kind ?? "aircraft");
  const [model, setModel] = useState(initial?.model ?? "");
  const [manufacturer, setManufacturer] = useState(initial?.manufacturer ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");

  const valid = name.trim().length > 0;

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <div className="modal-footer-row">
          <div className="modal-footer-row__spacer" />
          <button className="btn" onClick={onClose}>Cancel</button>
          <button
            className="btn btn--primary"
            disabled={!valid}
            onClick={() => {
              onSubmit({
                name: name.trim(),
                kind,
                model: model.trim() || null,
                manufacturer: manufacturer.trim() || null,
                notes: notes.trim() || null,
              });
              onClose();
            }}
          >
            {submitLabel}
          </button>
        </div>
      }
    >
      <div className="form">
        <Field label="Kind">
          <div className="mode-row mode-row--auto">
            <button
              className={`chip${kind === "aircraft" ? " chip--active" : ""}`}
              onClick={() => setKind("aircraft")}
            >
              ✈ Aircraft (tail number)
            </button>
            <button
              className={`chip${kind === "folder" ? " chip--active" : ""}`}
              onClick={() => setKind("folder")}
            >
              🗂 Folder (manual list)
            </button>
          </div>
          <p className="form__hint">
            <strong>Aircraft</strong> auto-matches applicable ADs from the
            model field (and lets you tick compliance per AD).
            <br />
            <strong>Folder</strong> is a generic grouping you populate by hand.
          </p>
        </Field>

        <Field label={kind === "aircraft" ? "Tail number" : "Folder name"}>
          <input
            autoFocus
            className="search-input"
            placeholder={kind === "aircraft" ? "N12345" : "Annual inspection 2026"}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>

        {kind === "aircraft" && (
          <>
            <Field label="Model">
              <input
                className="search-input"
                placeholder='e.g. "Cessna 172" or "PA-28-181"'
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
              <p className="form__hint">
                Used to auto-match applicable ADs via the AD ↔ Make/Model
                table. Broader designations match more (e.g. "172" matches
                all Cessna 172 variants).
              </p>
            </Field>
            <Field label="Manufacturer (optional)">
              <input
                className="search-input"
                placeholder='e.g. "Cessna"'
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
              />
            </Field>
          </>
        )}

        <Field label="Notes (optional)">
          <textarea
            className="note-editor"
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              kind === "aircraft"
                ? "Owner, base, common quirks, current annual cycle…"
                : "What's this folder for?"
            }
          />
        </Field>
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="form__field">
      <label className="form__label">{label}</label>
      {children}
    </div>
  );
}
