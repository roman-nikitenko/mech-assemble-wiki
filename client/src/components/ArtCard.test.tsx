import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ArtCard } from "./ArtCard";

const props = { name: "Iron Colossus", imageUrl: "/uploads/a.webp", createdAt: "2020-01-01T00:00:00Z", rank: "S" as const, type: null, fallback: "🤖" };

describe("ArtCard", () => {
  it("is a link when given an address", () => {
    render(<MemoryRouter><ArtCard {...props} to="/mechs/iron" /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /Iron Colossus/ })).toHaveAttribute("href", "/mechs/iron");
  });

  it("is a button when given an action", async () => {
    const onClick = vi.fn();
    render(<ArtCard {...props} onClick={onClick} />);
    await userEvent.click(screen.getByRole("button", { name: /Iron Colossus/ }));
    expect(onClick).toHaveBeenCalled();
  });
});
