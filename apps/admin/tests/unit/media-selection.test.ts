import { describe, expect, it } from "vitest";
import { MAX_MEDIA_SELECTION, toggleMediaSelection } from "@/features/media/utils/media-selection";
describe("media picker selection", () => {
  it("replaces single selection", () =>
    expect(toggleMediaSelection(["a"], "b", false)).toEqual(["b"]));
  it("clears single selection", () => expect(toggleMediaSelection(["a"], "a", false)).toEqual([]));
  it("preserves other selections across pages", () =>
    expect(toggleMediaSelection(["a"], "b", true)).toEqual(["a", "b"]));
  it("removes existing selections without duplication", () =>
    expect(toggleMediaSelection(["a", "b"], "a", true)).toEqual(["b"]));
  it("caps multiple selection", () => {
    const ids = Array.from({ length: MAX_MEDIA_SELECTION }, (_, index) => String(index));
    expect(toggleMediaSelection(ids, "extra", true)).toEqual(ids);
  });
});
