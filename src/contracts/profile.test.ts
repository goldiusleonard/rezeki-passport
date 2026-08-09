import { describe, expect, it } from "vitest";
import { profilePatchSchema } from "./profile";

describe("profilePatchSchema", () => {
  it("does not allow a profile name to be changed", () => {
    expect(profilePatchSchema.safeParse({ name: "Different Name" }).success).toBe(false);
  });

  it("allows editable profile fields", () => {
    expect(profilePatchSchema.parse({ language: "BM", location: "Kota Kinabalu" })).toEqual({
      language: "BM",
      location: "Kota Kinabalu",
      work_types: [],
    });
  });
});
