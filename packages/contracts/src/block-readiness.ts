import type { PageBlockContent } from "./page-blocks.js";

const filled = (value: string): boolean => value.trim().length > 0;

// Structural validation allows incomplete drafts; enabled blocks must be meaningful at publish time.
export function isPageBlockReady(content: PageBlockContent): boolean {
  switch (content.type) {
    case "HERO":
      return filled(content.data.title);
    case "RICH_TEXT":
      return (
        content.data.sections.length > 0 &&
        content.data.sections.every((section) => filled(section.text))
      );
    case "IMAGE":
      return content.data.mediaId !== null;
    case "GALLERY":
      return content.data.images.length > 0;
    case "FEATURES":
      return (
        content.data.items.length > 0 &&
        content.data.items.every((item) => filled(item.title) && filled(item.description))
      );
    case "CTA":
      return filled(content.data.title) && content.data.button !== null;
    case "FAQ":
      return (
        content.data.items.length > 0 &&
        content.data.items.every((item) => filled(item.question) && filled(item.answer))
      );
    case "STATISTICS":
      return (
        content.data.items.length > 0 &&
        content.data.items.every((item) => filled(item.value) && filled(item.label))
      );
    case "SPACER":
      return true;
  }
}
