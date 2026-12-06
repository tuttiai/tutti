import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ErrorBoundary } from "../src/components/ErrorBoundary.js";

describe("ErrorBoundary", () => {
  it("renders its children while nothing has failed", () => {
    const html = renderToStaticMarkup(
      createElement(ErrorBoundary, { region: "replay" }, createElement("p", null, "fine")),
    );
    expect(html).toBe("<p>fine</p>");
  });

  it("switches to a fallback after a render error and does not echo the error", () => {
    const state = ErrorBoundary.getDerivedStateFromError();
    expect(state).toEqual({ failed: true });

    const boundary = new ErrorBoundary({ region: "turn", children: null });
    boundary.state = state;
    const html = renderToStaticMarkup(boundary.render());
    expect(html).toContain('role="alert"');
    expect(html).toContain("The turn could not be displayed");
  });
});
