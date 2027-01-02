import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FileDropField } from "./FileDropField";

const png = new File(["x"], "a.png", { type: "image/png" });
const json = new File(["{}"], "a.json", { type: "application/json" });
const drop = (files: File[]) => fireEvent.drop(screen.getByText(/Drop/).closest("label")!, { dataTransfer: { files } });

const field = (props: Partial<React.ComponentProps<typeof FileDropField>> = {}) => {
  const onFiles = vi.fn();
  render(<FileDropField label="JSON file" kind="json" onFiles={onFiles} {...props} />);
  return onFiles;
};

describe("FileDropField", () => {
  it("takes a chosen file and shows its name", async () => {
    const onFiles = field();
    await userEvent.upload(screen.getByLabelText("JSON file"), json);
    expect(onFiles).toHaveBeenCalledWith([json]);
    expect(screen.getByText("a.json")).toBeInTheDocument();
  });

  it("takes a dropped file", () => {
    const onFiles = field();
    drop([json]);
    expect(onFiles).toHaveBeenCalledWith([json]);
  });

  it("refuses the wrong kind of file and says so", () => {
    const onFiles = field();
    drop([png]);
    expect(onFiles).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("a.png");
  });

  it("keeps only one file unless several are allowed", () => {
    const onFiles = field();
    drop([json, new File(["{}"], "b.json")]);
    expect(onFiles).toHaveBeenCalledWith([json]);
  });

  it("takes several images", () => {
    const onFiles = field({ kind: "image", multiple: true });
    const two = [png, new File(["x"], "b.webp", { type: "image/webp" })];
    drop(two);
    expect(onFiles).toHaveBeenCalledWith(two);
    expect(screen.getByText("a.png, b.webp")).toBeInTheDocument();
  });

  it("ignores a drop while disabled", () => {
    const onFiles = field({ disabled: true });
    drop([json]);
    expect(onFiles).not.toHaveBeenCalled();
  });

  it("stops a missed drop from making the browser open the file", () => {
    field();
    // fireEvent returns false when preventDefault was called.
    expect(fireEvent.drop(window, { dataTransfer: { files: [json] } })).toBe(false);
  });
});
