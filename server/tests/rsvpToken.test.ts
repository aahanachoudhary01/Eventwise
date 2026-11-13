import { describe, expect, it } from "vitest";
import { makeCheckinToken, makeRsvpToken, readCheckinToken, readRsvpToken } from "../src/lib/rsvpToken";

const id = "c8ff8b9b-90f0-4556-905a-374565c0085e";

describe("guest tokens", () => {
  it("round-trips a valid RSVP token", () => {
    expect(readRsvpToken(makeRsvpToken(id))).toBe(id);
  });

  it("rejects a token that was edited", () => {
    const token = makeRsvpToken(id);
    const edited = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
    expect(readRsvpToken(edited)).toBeNull();
  });

  it("does not let an RSVP token work as a check-in pass, or the other way round", () => {
    expect(readCheckinToken(makeRsvpToken(id))).toBeNull();
    expect(readRsvpToken(makeCheckinToken(id))).toBeNull();
  });

  it("rejects garbage", () => {
    expect(readRsvpToken("hello")).toBeNull();
    expect(readRsvpToken("")).toBeNull();
  });
});