import { expect, it, vi } from "vitest";
import { readSelection, storageUnavailable, writeSelection } from "./selection-storage";

it("keeps the provider alive when the browser rejects a write", () => {
  const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  });
  try {
    expect(readSelection("test-quota")).toEqual([]);
    expect(() => writeSelection("test-quota", [])).not.toThrow();
    expect(storageUnavailable()).toBe(true);
  } finally {
    setItem.mockRestore();
  }
});
