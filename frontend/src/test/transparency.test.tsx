import { render, screen } from '@testing-library/react';
import Transparency from '@/pages/Transparency';
import { MemoryRouter } from 'react-router-dom';

test('transparency page renders and shows adapters list', async () => {
  render(<MemoryRouter><Transparency /></MemoryRouter>);
  expect(screen.getByText(/Adapters present in the repository/i)).toBeInTheDocument();
});

test('process cards preserve copy and use a balanced responsive layout', () => {
  render(
    <MemoryRouter>
      <Transparency />
    </MemoryRouter>,
  );

  const expectedCards = [
    {
      title: "Source attribution",
      description: "Official source pages remain the authority. Each listing links to the original event page.",
    },
    {
      title: "Normalization",
      description: "Different platforms are mapped into a common structure so the UI can present consistent fields.",
    },
    {
      title: "Deduplication",
      description: "Duplicate discoveries are consolidated into unique event records using heuristics.",
    },
    {
      title: "Data storage",
      description: "Normalized records are stored in PostgreSQL and served via the public API.",
    },
  ];

  expectedCards.forEach(({ title, description }) => {
    const heading = screen.getByRole("heading", { name: title });
    expect(heading.tagName).toBe("H3");
    expect(screen.getByText(description)).toBeInTheDocument();
  });

  const grid = screen.getByText("Source attribution").closest("article")?.parentElement;
  expect(grid).not.toBeNull();
  expect(grid).toHaveClass("grid", "grid-cols-1", "md:grid-cols-2");

  const processCards = grid?.querySelectorAll("article");
  expect(processCards).toHaveLength(4);
  processCards?.forEach((card) => {
    expect(card).toHaveClass("min-w-0");
  });
});

test("does not reintroduce the removed transparency hero", () => {
  render(
    <MemoryRouter>
      <Transparency />
    </MemoryRouter>,
  );

  expect(screen.queryByRole("heading", { name: "Built in the open" })).not.toBeInTheDocument();
  expect(screen.queryByText("Transparency", { selector: "div" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Pipeline visualization" })).toBeInTheDocument();
});
