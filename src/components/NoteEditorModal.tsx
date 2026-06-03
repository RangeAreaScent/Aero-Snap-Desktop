import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

interface Props {
  adNumber: string;
  initialBody: string;
  onSave: (body: string) => void;
  onDelete?: () => void;
  onClose: () => void;
}

/// Focused TextEditor in a modal — mirrors the iOS `NoteEditorSheet`
/// (Save button disabled until the text changes; destructive Delete
/// only when there's an existing note).
export function NoteEditorModal({
  adNumber,
  initialBody,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const [text, setText] = useState(initialBody);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-focus the textarea on open + place cursor at end.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const changed = text !== initialBody;

  return (
    <Modal
      title={`Note · AD ${adNumber}`}
      onClose={onClose}
      footer={
        <div className="modal-footer-row">
          {onDelete && (
            <button
              className="btn btn--danger"
              onClick={() => {
                onDelete();
                onClose();
              }}
            >
              Delete note
            </button>
          )}
          <div className="modal-footer-row__spacer" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            disabled={!changed}
            onClick={() => {
              onSave(text);
              onClose();
            }}
          >
            Save
          </button>
        </div>
      }
    >
      <textarea
        ref={textareaRef}
        className="note-editor"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Free-text note for this AD — shop interpretation, compliance reminder, anything that helps the next person open this AD on the bench."
        rows={10}
      />
    </Modal>
  );
}
