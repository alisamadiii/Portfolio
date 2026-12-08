import { useEffect, useState } from "react";
import { Check } from "lucide-react";

import { Button } from "../components/ds/button";
import { Card, CardHeader } from "../components/ds/card";
import { Field, Input, Select } from "../components/ds/field";
import { getAiSettings, MODELS, setAiSettings, type AiSettings } from "../lib/ai";
import { PageHeader } from "./shell";

export function SettingsPage() {
  const [s, setS] = useState<AiSettings | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    getAiSettings().then(setS);
  }, []);
  if (!s) return null;
  return (
    <>
      <PageHeader title="Settings" />
      <Card>
        <CardHeader title="AI tools" divided />
        <form
          className="flex max-w-xl flex-col gap-5 px-6 py-6"
          onSubmit={async (e) => {
            e.preventDefault();
            await setAiSettings(s);
            setSaved(true);
            setTimeout(() => setSaved(false), 1500);
          }}
        >
          <Field label="Anthropic API key" hint="Stored only in this browser. Used for the AI audit and the writing tools.">
            <Input type="password" value={s.apiKey} onChange={(e) => setS({ ...s, apiKey: e.target.value.trim() })} placeholder="sk-ant-…" />
          </Field>
          <Field label="Model">
            <Select value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })}>
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <Button type="submit" variant="primary" icon={saved ? <Check className="size-4" /> : undefined}>
              {saved ? "Saved" : "Save"}
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}
