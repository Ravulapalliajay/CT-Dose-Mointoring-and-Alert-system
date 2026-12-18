import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LoginPage from "../pages/LoginPage";
import StatusBadge from "../components/StatusBadge";
import { AuthProvider } from "../context/AuthContext";

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn().mockResolvedValue({ data: {} }),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  },
  API_BASE_URL: "http://127.0.0.1:8000/api",
  getStoredTokens: () => null,
  setStoredTokens: vi.fn(),
  clearStoredTokens: vi.fn(),
}));

describe("CT Dose TypeScript Web App", () => {
  it("renders accessible login form with show/hide password toggle", () => {
    render(
      <AuthProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    );

    const emailInput = screen.getByLabelText(/Hospital Email/i);
    const passwordInput = screen.getByLabelText("Password");
    expect(emailInput).toHaveAttribute("autocomplete", "username");
    expect(passwordInput).toHaveAttribute("type", "password");

    const toggleBtn = screen.getByRole("button", { name: /Show password/i });
    fireEvent.click(toggleBtn);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(toggleBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("renders status badges for Normal, Warning, Critical, No Reference, New, and Reviewed states", () => {
    const { rerender } = render(<StatusBadge value="NORMAL" />);
    expect(screen.getByText("NORMAL")).toBeInTheDocument();

    rerender(<StatusBadge value="WARNING" />);
    expect(screen.getByText("WARNING")).toBeInTheDocument();

    rerender(<StatusBadge value="CRITICAL" />);
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();

    rerender(<StatusBadge value="NO_REFERENCE" />);
    expect(screen.getByText("NO REFERENCE")).toBeInTheDocument();

    rerender(<StatusBadge value="OPEN" />);
    expect(screen.getByText("NEW")).toBeInTheDocument();

    rerender(<StatusBadge value="REVIEWED" />);
    expect(screen.getByText("REVIEWED")).toBeInTheDocument();
  });

  it("renders one-click demo login buttons on LoginPage", () => {
    render(
      <AuthProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    );
    expect(screen.getByRole("button", { name: "Demo Admin" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Demo Doctor" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Demo Technician" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Demo Viewer" })).toBeInTheDocument();
  });
});

