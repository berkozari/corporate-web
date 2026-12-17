// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { PublicBlogCard } from "@corporate-web/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { BlogImage } from "@/features/blog/components/PublicBlogComponents";

const card = { locale: "en", slug: "fixture" } as PublicBlogCard;
const id = "550e8400-e29b-41d4-a716-446655440000";

afterEach(cleanup);

describe("Publication-aware blog image loading", () => {
  it("keeps listing images lazy and uses the scoped proxy", () => {
    render(<BlogImage card={card} id={id} alt="Cover" />);
    const image = screen.getByRole("img", { name: "Cover" });
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(image.getAttribute("src")).toBe(`/api/public-blog-media/en/fixture/${id}`);
    expect(image.hasAttribute("fetchpriority")).toBe(false);
  });
  it("prioritizes the article cover without using an optimizer URL", () => {
    render(<BlogImage card={card} id={id} alt="Cover" eager />);
    const image = screen.getByRole("img", { name: "Cover" });
    expect(image.getAttribute("loading")).toBe("eager");
    expect(image.getAttribute("fetchpriority")).toBe("high");
    expect(image.getAttribute("src")).toBe(`/api/public-blog-media/en/fixture/${id}`);
  });
  it("reserves dimensions for the decorative author avatar", () => {
    const { container } = render(<BlogImage card={card} id={id} alt="" avatar />);
    const image = container.querySelector("img");
    expect(image?.getAttribute("alt")).toBe("");
    expect(image?.getAttribute("width")).toBe("40");
    expect(image?.getAttribute("height")).toBe("40");
  });
});
