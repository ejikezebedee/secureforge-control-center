import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import React from "react";

function AuthGateSmoke() {
  return (
    <main>
      <h1>SecureForge Control Center</h1>
      <button>Unlock local console</button>
    </main>
  );
}

describe("frontend auth gate", () => {
  it("renders the local admin gate", () => {
    const html = renderToString(<AuthGateSmoke />);
    expect(html).toContain("SecureForge Control Center");
    expect(html).toContain("Unlock local console");
  });
});
