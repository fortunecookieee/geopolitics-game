// @vitest-environment jsdom
import "./helpers/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button, ButtonLink } from "@/components/ui/button";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

describe("Button", () => {
  it("runs onClick, and shows WORKING… and ignores clicks while loading", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Roll</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Roll" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<Button onClick={onClick} loading>Roll</Button>);
    const busy = screen.getByRole("button", { name: /WORKING/ });
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(busy).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(busy);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not run onClick when disabled", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick} disabled>Roll</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Roll" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("a link button is a real link", () => {
    render(<ButtonLink href="/login">Log in</ButtonLink>);
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  });
});
