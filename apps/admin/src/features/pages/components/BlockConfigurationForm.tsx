import { useState, type ReactNode, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  isPageBlockReady,
  pageBlockContentSchema,
  type PageBlockContent,
  type PageBlockData,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { MediaPicker } from "@/features/media/components/MediaPicker";

const inputClass =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60";
type TextProps = {
  label: string;
  value: string;
  max: number;
  multiline?: boolean;
  change: (value: string) => void;
};
function TextField({ label, value, max, multiline, change }: TextProps) {
  return (
    <label className="block space-y-1 text-sm">
      <span>{label}</span>
      {multiline ? (
        <textarea
          className={inputClass}
          rows={3}
          maxLength={max}
          value={value}
          onChange={(event) => change(event.target.value)}
        />
      ) : (
        <input
          className={inputClass}
          maxLength={max}
          value={value}
          onChange={(event) => change(event.target.value)}
        />
      )}
    </label>
  );
}
function Choice<T extends string>({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: T;
  options: readonly T[];
  change: (value: T) => void;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span>{label}</span>
      <select
        className={inputClass}
        value={value}
        onChange={(event) => {
          const selected = options.find((option) => option === event.target.value);
          if (selected !== undefined) change(selected);
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}
function MediaField({
  label,
  value,
  disabled,
  select,
  remove,
}: {
  label: string;
  value: string | null;
  disabled: boolean;
  select: (id: string) => void;
  remove?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="text-sm font-medium">{label}</p>
      {value && <p className="text-xs break-all text-muted-foreground">{value}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
          {value ? `Change ${label}` : `Select ${label}`}
        </Button>
        {value && remove && (
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={remove}
          >{`Remove ${label}`}</Button>
        )}
      </div>
      {open &&
        !disabled &&
        createPortal(
          <MediaPicker
            multiple={false}
            onSelect={(ids) => {
              setOpen(false);
              if (!disabled && ids[0]) select(ids[0]);
            }}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </div>
  );
}
function LinkFields({
  value,
  change,
}: {
  value: PageBlockData<"CTA">["button"];
  change: (value: PageBlockData<"CTA">["button"]) => void;
}) {
  return (
    <div className="space-y-2 rounded-md border p-3">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={value !== null}
          onChange={(event) => change(event.target.checked ? { label: "", href: "" } : null)}
        />
        Include button
      </label>
      {value && (
        <>
          <TextField
            label="Button label"
            max={100}
            value={value.label}
            change={(label) => change({ ...value, label })}
          />
          <TextField
            label="Button link"
            max={2048}
            value={value.href}
            change={(href) => change({ ...value, href })}
          />
          <p className="text-xs text-muted-foreground">Use an internal path or HTTPS URL.</p>
        </>
      )}
    </div>
  );
}
function replaceAt<T>(items: T[], index: number, value: T): T[] {
  return items.map((item, position) => (position === index ? value : item));
}
function Rows<T>({
  items,
  label,
  limit,
  create,
  change,
  render,
}: {
  items: T[];
  label: string;
  limit: number;
  create?: () => T;
  change: (items: T[]) => void;
  render: (item: T, update: (item: T) => void, index: number) => ReactNode;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        {items.length}/{limit} {label}
      </p>
      {items.map((item, index) => (
        <section
          key={index}
          className="space-y-2 rounded-md border p-3"
          aria-label={`${label} ${index + 1}`}
        >
          {render(item, (next) => change(replaceAt(items, index, next)), index)}
          <Button
            type="button"
            variant="outline"
            onClick={() => change(items.filter((_, position) => position !== index))}
          >{`Remove ${label} ${index + 1}`}</Button>
        </section>
      ))}
      {create && (
        <Button
          type="button"
          variant="outline"
          disabled={items.length >= limit}
          onClick={() => change([...items, create()])}
        >{`Add ${label}`}</Button>
      )}
    </div>
  );
}
function BlockFields({
  content,
  disabled,
  change,
}: {
  content: PageBlockContent;
  disabled: boolean;
  change: (value: PageBlockContent) => void;
}) {
  switch (content.type) {
    case "HERO": {
      const data = content.data;
      const update = (patch: Partial<typeof data>) =>
        change({ ...content, data: { ...data, ...patch } });
      return (
        <>
          <TextField
            label="Title"
            max={255}
            value={data.title}
            change={(title) => update({ title })}
          />
          <TextField
            label="Description"
            max={2000}
            multiline
            value={data.description}
            change={(description) => update({ description })}
          />
          <MediaField
            label="hero image"
            value={data.mediaId}
            disabled={disabled}
            select={(mediaId) => update({ mediaId })}
            remove={() => update({ mediaId: null })}
          />
          <LinkFields value={data.button} change={(button) => update({ button })} />
        </>
      );
    }
    case "RICH_TEXT": {
      const data = content.data;
      return (
        <Rows<PageBlockData<"RICH_TEXT">["sections"][number]>
          items={data.sections}
          label="section"
          limit={50}
          create={() => ({ kind: "PARAGRAPH", text: "" })}
          change={(sections) => change({ ...content, data: { sections } })}
          render={(section, update, index) => (
            <>
              <Choice<PageBlockData<"RICH_TEXT">["sections"][number]["kind"]>
                label={`Section ${index + 1} kind`}
                value={section.kind}
                options={["PARAGRAPH", "HEADING_2", "HEADING_3"]}
                change={(kind) => update({ ...section, kind })}
              />
              <TextField
                label={`Section ${index + 1} text`}
                max={20000}
                multiline
                value={section.text}
                change={(text) => update({ ...section, text })}
              />
            </>
          )}
        />
      );
    }
    case "IMAGE": {
      const data = content.data;
      const update = (patch: Partial<typeof data>) =>
        change({ ...content, data: { ...data, ...patch } });
      return (
        <>
          <MediaField
            label="image"
            value={data.mediaId}
            disabled={disabled}
            select={(mediaId) => update({ mediaId })}
            remove={() => update({ mediaId: null })}
          />
          <TextField
            label="Alternative text"
            max={500}
            value={data.altText}
            change={(altText) => update({ altText })}
          />
          <TextField
            label="Caption"
            max={500}
            value={data.caption}
            change={(caption) => update({ caption })}
          />
        </>
      );
    }
    case "GALLERY": {
      const data = content.data;
      const update = (patch: Partial<typeof data>) =>
        change({ ...content, data: { ...data, ...patch } });
      return (
        <>
          <Choice<"2" | "3" | "4">
            label="Columns"
            value={data.columns === 2 ? "2" : data.columns === 3 ? "3" : "4"}
            options={["2", "3", "4"]}
            change={(value) => update({ columns: value === "2" ? 2 : value === "3" ? 3 : 4 })}
          />
          <Rows
            items={data.images}
            label="image"
            limit={20}
            change={(images) => update({ images })}
            render={(item, edit, index) => (
              <>
                <MediaField
                  label={`gallery image ${index + 1}`}
                  value={item.mediaId}
                  disabled={disabled}
                  select={(mediaId) => edit({ ...item, mediaId })}
                />
                <TextField
                  label={`Image ${index + 1} alternative text`}
                  max={500}
                  value={item.altText}
                  change={(altText) => edit({ ...item, altText })}
                />
                <TextField
                  label={`Image ${index + 1} caption`}
                  max={500}
                  value={item.caption}
                  change={(caption) => edit({ ...item, caption })}
                />
              </>
            )}
          />
          <MediaField
            label="gallery image to add"
            value={null}
            disabled={disabled || data.images.length >= 20}
            select={(mediaId) =>
              update({ images: [...data.images, { mediaId, altText: "", caption: "" }] })
            }
          />
        </>
      );
    }
    case "FEATURES": {
      const data = content.data;
      const update = (patch: Partial<typeof data>) =>
        change({ ...content, data: { ...data, ...patch } });
      return (
        <>
          <TextField
            label="Title"
            max={255}
            value={data.title}
            change={(title) => update({ title })}
          />
          <Rows
            items={data.items}
            label="feature"
            limit={12}
            create={() => ({ title: "", description: "", mediaId: null })}
            change={(items) => update({ items })}
            render={(item, edit, index) => (
              <>
                <TextField
                  label={`Feature ${index + 1} title`}
                  max={255}
                  value={item.title}
                  change={(title) => edit({ ...item, title })}
                />
                <TextField
                  label={`Feature ${index + 1} description`}
                  max={2000}
                  multiline
                  value={item.description}
                  change={(description) => edit({ ...item, description })}
                />
                <MediaField
                  label={`feature image ${index + 1}`}
                  value={item.mediaId}
                  disabled={disabled}
                  select={(mediaId) => edit({ ...item, mediaId })}
                  remove={() => edit({ ...item, mediaId: null })}
                />
              </>
            )}
          />
        </>
      );
    }
    case "CTA": {
      const data = content.data;
      const update = (patch: Partial<typeof data>) =>
        change({ ...content, data: { ...data, ...patch } });
      return (
        <>
          <TextField
            label="Title"
            max={255}
            value={data.title}
            change={(title) => update({ title })}
          />
          <TextField
            label="Description"
            max={2000}
            multiline
            value={data.description}
            change={(description) => update({ description })}
          />
          <LinkFields value={data.button} change={(button) => update({ button })} />
        </>
      );
    }
    case "FAQ": {
      const data = content.data;
      const update = (patch: Partial<typeof data>) =>
        change({ ...content, data: { ...data, ...patch } });
      return (
        <>
          <TextField
            label="Title"
            max={255}
            value={data.title}
            change={(title) => update({ title })}
          />
          <Rows
            items={data.items}
            label="FAQ item"
            limit={20}
            create={() => ({ question: "", answer: "" })}
            change={(items) => update({ items })}
            render={(item, edit, index) => (
              <>
                <TextField
                  label={`Question ${index + 1}`}
                  max={500}
                  value={item.question}
                  change={(question) => edit({ ...item, question })}
                />
                <TextField
                  label={`Answer ${index + 1}`}
                  max={3000}
                  multiline
                  value={item.answer}
                  change={(answer) => edit({ ...item, answer })}
                />
              </>
            )}
          />
        </>
      );
    }
    case "STATISTICS": {
      const data = content.data;
      const update = (patch: Partial<typeof data>) =>
        change({ ...content, data: { ...data, ...patch } });
      return (
        <>
          <TextField
            label="Title"
            max={255}
            value={data.title}
            change={(title) => update({ title })}
          />
          <Rows
            items={data.items}
            label="statistic"
            limit={12}
            create={() => ({ value: "", label: "" })}
            change={(items) => update({ items })}
            render={(item, edit, index) => (
              <>
                <TextField
                  label={`Statistic ${index + 1} value`}
                  max={64}
                  value={item.value}
                  change={(value) => edit({ ...item, value })}
                />
                <TextField
                  label={`Statistic ${index + 1} label`}
                  max={255}
                  value={item.label}
                  change={(label) => edit({ ...item, label })}
                />
              </>
            )}
          />
        </>
      );
    }
    case "SPACER":
      return (
        <Choice<PageBlockData<"SPACER">["size"]>
          label="Size"
          value={content.data.size}
          options={["SM", "MD", "LG", "XL"]}
          change={(size) => change({ ...content, data: { size } })}
        />
      );
  }
}

type Props = {
  allowUnchanged?: boolean;
  initial: PageBlockContent;
  disabled: boolean;
  busy: boolean;
  stale: boolean;
  onSave: (content: PageBlockContent) => void;
  onCancel: () => void;
};
export function BlockConfigurationForm({
  allowUnchanged = false,
  initial,
  disabled,
  busy,
  stale,
  onSave,
  onCancel,
}: Props) {
  const [draft, setDraft] = useState(initial);
  const [attempted, setAttempted] = useState(false);
  const result = pageBlockContentSchema.safeParse(draft);
  const dirty = JSON.stringify(initial) !== JSON.stringify(draft);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || (!dirty && !allowUnchanged)) return;
    setAttempted(true);
    if (result.success) onSave(result.data);
  }
  return (
    <form className="space-y-3" onSubmit={submit}>
      <p className="text-sm text-muted-foreground">
        {dirty ? "Unsaved content changes" : "No content changes"}
      </p>
      {stale && (
        <p role="alert" className="text-sm text-destructive">
          Saved content changed or the block is no longer editable. Cancel and reopen the block
          before editing again.
        </p>
      )}
      <fieldset disabled={disabled} className="min-w-0 space-y-3">
        <BlockFields content={draft} disabled={disabled} change={setDraft} />
      </fieldset>
      {result.success && (
        <p className="text-sm">
          {isPageBlockReady(result.data)
            ? "Content ready for publication"
            : "Incomplete content — can be saved as a draft"}
        </p>
      )}
      {attempted && !result.success && (
        <div role="alert" className="space-y-1 text-sm text-destructive">
          <p>Review the invalid content fields:</p>
          <ul className="list-disc pl-5">
            {result.error.issues.map((issue, index) => (
              <li key={index}>
                {issue.path.join(".") || "Content"}: {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={disabled || (!dirty && !allowUnchanged)}>
          Save content
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel content edit
        </Button>
      </div>
    </form>
  );
}
