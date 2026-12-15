import { Fragment, type ReactNode } from "react";
import {
  blogDocumentSchema,
  isSafeBlogLink,
  type BlogMark,
  type BlogNode,
} from "@corporate-web/contracts";

function markContent(mark: BlogMark, child: ReactNode): ReactNode {
  switch (mark.type) {
    case "bold":
      return <strong>{child}</strong>;
    case "italic":
      return <em>{child}</em>;
    case "strike":
      return <s>{child}</s>;
    case "underline":
      return <u>{child}</u>;
    case "code":
      return <code>{child}</code>;
    case "link":
      return isSafeBlogLink(mark.attrs?.href) ? (
        <a className="underline" href={mark.attrs.href}>
          {child}
        </a>
      ) : (
        child
      );
  }
}
function renderNode(node: BlogNode): ReactNode {
  const children = node.content?.map((child, index) => (
    <Fragment key={index}>{renderNode(child)}</Fragment>
  ));
  switch (node.type) {
    case "text":
      return (node.marks ?? []).reduce<ReactNode>(
        (child, mark) => markContent(mark, child),
        node.text,
      );
    case "hardBreak":
      return <br />;
    case "horizontalRule":
      return <hr />;
    case "paragraph":
      return <p className="break-words whitespace-pre-wrap">{children}</p>;
    case "heading":
      return node.attrs?.level === 3 ? (
        <h3 className="text-xl font-semibold">{children}</h3>
      ) : (
        <h2 className="text-2xl font-semibold">{children}</h2>
      );
    case "blockquote":
      return <blockquote className="border-l-2 pl-4">{children}</blockquote>;
    case "bulletList":
      return <ul className="list-disc space-y-1 pl-6">{children}</ul>;
    case "orderedList":
      return (
        <ol start={node.attrs?.start ?? 1} className="list-decimal space-y-1 pl-6">
          {children}
        </ol>
      );
    case "listItem":
      return <li>{children}</li>;
    case "codeBlock":
      return (
        <pre className="overflow-x-auto rounded bg-muted p-3">
          <code>{children}</code>
        </pre>
      );
  }
}

// Defense in depth: validate persisted data again before constructing any React elements.
export function BlogRichText({ document }: { document: unknown }) {
  const parsed = blogDocumentSchema.safeParse(document);
  if (!parsed.success) return null;
  return (
    <div className="space-y-4">
      {parsed.data.content.map((node, index) => (
        <Fragment key={index}>{renderNode(node)}</Fragment>
      ))}
    </div>
  );
}
