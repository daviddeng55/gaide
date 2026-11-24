// The Gemini key box: paste, Save. Used in Settings and on New Project, so a new learner can connect the AI where
// they need it, without a trip to Settings. The key goes straight to the main process (Keychain), never kept here.
import { useState } from "react";
import { Button, Input } from "./ui.tsx";

export const KEY_PAGE = "https://aistudio.google.com/apikey";

export function KeyForm({ id, autoFocus }: { id?: string; autoFocus?: boolean }) {
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setSaving(true);
        void window.api.ai
          .saveKey(key.trim())
          .then((ok) => ok && setKey(""))
          .finally(() => setSaving(false));
      }}
    >
      <Input id={id} type="password" autoComplete="off" autoFocus={autoFocus} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste your key" />
      <Button type="submit" variant="primary" busy={saving} disabled={!key.trim()}>
        Save
      </Button>
    </form>
  );
}
