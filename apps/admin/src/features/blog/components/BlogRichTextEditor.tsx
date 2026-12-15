import { useEffect, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { blogDocumentSchema, isSafeBlogLink, type BlogDocument } from "@corporate-web/contracts";

export type BlogEditorChange = { valid: true; document: BlogDocument } | { valid: false };

type Props = {
  initialDocument: unknown;
  onChange: (change: BlogEditorChange) => void;
  disabled?: boolean;
  label?: string;
};

// Uncontrolled document session: parent must remount with a new key on record/locale/reset changes.
export function BlogRichTextEditor({ initialDocument, ...props }: Props) {
  const parsed = blogDocumentSchema.safeParse(initialDocument);
  if (!parsed.success) {
    return <p role="alert">Unsupported saved content. Review or repair it before editing.</p>;
  }
  return <EditorSession initialDocument={parsed.data} {...props} />;
}

function EditorSession({
  initialDocument,
  onChange,
  disabled = false,
  label = "Blog content",
}: Omit<Props, "initialDocument"> & { initialDocument: BlogDocument }) {
  const [url, setUrl] = useState("");
  const [valid, setValid] = useState(true);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        trailingNode: false,
        link: {
          openOnClick: false,
          autolink: false,
          linkOnPaste: false,
          markdownLinks: false,
          isAllowedUri: isSafeBlogLink,
          HTMLAttributes: { target: null, rel: null, class: null },
        },
      }),
    ],
    content: initialDocument.content.length
      ? initialDocument
      : { type: "doc", content: [{ type: "paragraph" }] },
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    enableContentCheck: true,
    editable: !disabled,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": label,
        "aria-multiline": "true",
        class:
          "min-h-48 p-3 outline-none whitespace-pre-wrap break-words [&_h2]:text-2xl [&_h3]:text-xl [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_a]:underline [&_pre]:rounded [&_pre]:bg-muted [&_pre]:p-2",
      },
      // Never feed pasted HTML or dropped files/HTML to the editor.
      handleDOMEvents: {
        paste(view, event) {
          event.preventDefault();
          const text = event.clipboardData?.getData("text/plain") ?? "";
          if (view.editable && text && text.length <= 200_000 && !text.includes("\0")) {
            view.dispatch(view.state.tr.insertText(text));
          }
          return true;
        },
        drop(_view, event) {
          event.preventDefault();
          return true;
        },
      },
    },
    onUpdate({ editor: current }) {
      const parsed = blogDocumentSchema.safeParse(current.getJSON());
      setValid(parsed.success);
      onChange(parsed.success ? { valid: true, document: parsed.data } : { valid: false });
    },
    onContentError() {
      setValid(false);
      onChange({ valid: false });
    },
  });

  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  if (!editor) return <p role="status">Loading editor…</p>;
  // The disabled fieldset also gates toolbar actions.
  const tools = [
    {
      name: "Bold",
      active: editor.isActive("bold"),
      action: () => editor.chain().focus().toggleBold().run(),
    },
    {
      name: "Italic",
      active: editor.isActive("italic"),
      action: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      name: "Underline",
      active: editor.isActive("underline"),
      action: () => editor.chain().focus().toggleUnderline().run(),
    },
    {
      name: "Strike",
      active: editor.isActive("strike"),
      action: () => editor.chain().focus().toggleStrike().run(),
    },
    {
      name: "Paragraph",
      active: editor.isActive("paragraph"),
      action: () => editor.chain().focus().setParagraph().run(),
    },
    {
      name: "Heading 2",
      active: editor.isActive("heading", { level: 2 }),
      action: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      name: "Heading 3",
      active: editor.isActive("heading", { level: 3 }),
      action: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      name: "Bullet list",
      active: editor.isActive("bulletList"),
      action: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      name: "Ordered list",
      active: editor.isActive("orderedList"),
      action: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      name: "Quote",
      active: editor.isActive("blockquote"),
      action: () => editor.chain().focus().toggleBlockquote().run(),
    },
    {
      name: "Inline code",
      active: editor.isActive("code"),
      action: () => editor.chain().focus().toggleCode().run(),
    },
    {
      name: "Code block",
      active: editor.isActive("codeBlock"),
      action: () => editor.chain().focus().toggleCodeBlock().run(),
    },
  ];
  const buttonStyle = "rounded border px-2 py-1 text-sm aria-pressed:bg-muted disabled:opacity-50";
  return (
    <div className="space-y-2 rounded-md border p-2">
      <fieldset
        disabled={disabled}
        className="flex flex-wrap gap-2"
        aria-label="Rich text formatting"
      >
        {tools.map((tool) => (
          <button
            key={tool.name}
            type="button"
            className={buttonStyle}
            aria-pressed={tool.active}
            onClick={tool.action}
          >
            {tool.name}
          </button>
        ))}
        <button
          type="button"
          className={buttonStyle}
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
        >
          Divider
        </button>
        <button
          type="button"
          className={buttonStyle}
          disabled={!editor.can().undo()}
          onClick={() => editor.chain().focus().undo().run()}
        >
          Undo
        </button>
        <button
          type="button"
          className={buttonStyle}
          disabled={!editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
        >
          Redo
        </button>
        <label className="flex items-center gap-1 text-sm">
          Link URL
          <input
            className="rounded border px-2 py-1"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://… or /path"
          />
        </label>
        <button
          type="button"
          className={buttonStyle}
          disabled={!isSafeBlogLink(url) || editor.state.selection.empty}
          onClick={() => {
            if (isSafeBlogLink(url))
              editor
                .chain()
                .focus()
                .setLink({ href: url, target: null, rel: null, class: null, title: null })
                .run();
          }}
        >
          Apply link
        </button>
        <button
          type="button"
          className={buttonStyle}
          onClick={() => editor.chain().focus().extendMarkRange("link").unsetLink().run()}
        >
          Remove link
        </button>
      </fieldset>
      <EditorContent editor={editor} className="rounded border" />
      {!valid && (
        <p role="alert">
          Document violates the content policy. Shorten or undo the last edit before saving.
        </p>
      )}
    </div>
  );
}
