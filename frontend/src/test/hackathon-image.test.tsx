import { fireEvent, render, screen } from "@testing-library/react";
import { HackathonImage } from "@/components/HackathonImage";

describe("HackathonImage", () => {
  it("renders the fallback when the source is missing", () => {
    render(<HackathonImage src={null} alt="Hackathon" />);

    expect(screen.getByRole("img", { name: "Hackathon image unavailable" })).toBeInTheDocument();
    expect(screen.queryByAltText("Hackathon")).not.toBeInTheDocument();
  });

  it("renders the fallback when an image source fails", () => {
    render(<HackathonImage src="https://example.com/broken.png" alt="Hackathon" />);

    fireEvent.error(screen.getByAltText("Hackathon"));

    expect(screen.getByRole("img", { name: "Hackathon image unavailable" })).toBeInTheDocument();
  });

  it("attempts a new source after the previous source fails", () => {
    const { rerender } = render(
      <HackathonImage src="https://example.com/broken.png" alt="Hackathon" />,
    );

    fireEvent.error(screen.getByAltText("Hackathon"));
    expect(screen.getByRole("img", { name: "Hackathon image unavailable" })).toBeInTheDocument();

    rerender(<HackathonImage src="https://example.com/replacement.png" alt="Hackathon" />);

    expect(screen.getByAltText("Hackathon")).toHaveAttribute(
      "src",
      "https://example.com/replacement.png",
    );
  });

  it("does not let an error from the previous image hide the replacement", () => {
    const { rerender } = render(
      <HackathonImage src="https://example.com/old.png" alt="Hackathon" />,
    );
    const oldImage = screen.getByAltText("Hackathon");

    rerender(<HackathonImage src="https://example.com/new.png" alt="Hackathon" />);
    fireEvent.error(oldImage);

    expect(screen.getByAltText("Hackathon")).toHaveAttribute(
      "src",
      "https://example.com/new.png",
    );
  });
});
