import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getActiveUser } from "../../app/data";

const originalWindow = globalThis.window;
const originalLocalStorage = globalThis.localStorage;

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, value),
  };
}

describe("getActiveUser", () => {
  let storage: Storage;

  beforeEach(() => {
    storage = memoryStorage();
    Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
    storage.setItem("rezeki_data_version", "2");
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: originalLocalStorage });
  });

  it("returns null and clears a stale active-user ID", async () => {
    storage.setItem("rezeki_active_user_id", "missing-user");
    storage.setItem("rezeki_users_list", "[]");

    await expect(getActiveUser()).resolves.toBeNull();
    expect(storage.getItem("rezeki_active_user_id")).toBeNull();
  });
});
