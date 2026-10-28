// @vitest-environment jsdom
import "./helpers/dom";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CampaignPlaceholder } from "@/components/newgame/CampaignPlaceholder";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
afterEach(() => vi.unstubAllGlobals());

describe("the placeholder game page (stands in for the board, task 8.5)", () => {
  it("shows > CAMPAIGN CREATED, the game id, the player's country and a link back", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ game: { humanPlayerId: "p3", countries: [{ ownerId: "p1", name: "Peru" }, { ownerId: "p3", name: "South Africa" }] } })));
    render(<CampaignPlaceholder gameId="abc123" />);
    expect(screen.getByRole("heading", { name: "> CAMPAIGN CREATED" })).toBeInTheDocument();
    expect(screen.getByText("abc123")).toBeInTheDocument();
    expect(await screen.findByText("South Africa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to home/i })).toHaveAttribute("href", "/");
  });

  it("still shows the id if the game cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    render(<CampaignPlaceholder gameId="abc123" />);
    expect(screen.getByText("abc123")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "> CAMPAIGN CREATED" })).toBeInTheDocument();
  });
});
