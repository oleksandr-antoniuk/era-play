import { describe, expect, it } from "vitest";
import { ownerCookieOptions, parseOwnerId } from "./owner";

describe("parseOwnerId", () => {
  it("returns a UUID", () => {
    const id = "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b";
    expect(parseOwnerId(id)).toBe(id);
  });

  it("returns null for anything else", () => {
    for (const value of ["not-a-uuid", "", undefined]) expect(parseOwnerId(value)).toBeNull();
  });
});

describe("ownerCookieOptions", () => {
  it("is httpOnly, lax, site-wide and one year", () => {
    expect(ownerCookieOptions("http://localhost:3000/api/sessions")).toEqual({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 31_536_000,
      secure: false,
    });
  });

  it("is secure only over https", () => {
    expect(ownerCookieOptions("https://era.example/api/sessions").secure).toBe(true);
  });
});
