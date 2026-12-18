import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import StatusBadge from "../components/StatusBadge";
import LoginPage from "../pages/LoginPage";

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
      (this as unknown as { open: boolean }).open = true;
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute("open");
      (this as unknown as { open: boolean }).open = false;
    };
  }
});

const mockLogin = vi.fn();
const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom"
  );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    login: mockLogin,
    user: null,
    isAuthenticated: false,
    loading: false,
  }),
}));

vi.mock("../services/api", () => ({
  default: {
    post: vi.fn().mockResolvedValue({ data: { message: "ok" } }),
  },
}));

describe("CT Dose Web UI & Validation Suite", () => {
  beforeEach(() => {
    mockLogin.mockReset();
    mockNavigate.mockReset();
  });

  it("renders all 10 dose and alert status badge states cleanly", () => {
    const states = [
      { value: "NORMAL", expected: "NORMAL" },
      { value: "WARNING", expected: "WARNING" },
      { value: "CRITICAL", expected: "CRITICAL" },
      { value: "NEW", expected: "NEW" },
      { value: "OPEN", expected: "NEW" },
      { value: "ACKNOWLEDGED", expected: "ACKNOWLEDGED" },
      { value: "UNDER_REVIEW", expected: "UNDER REVIEW" },
      { value: "REVIEWED", expected: "REVIEWED" },
      { value: "CLOSED", expected: "CLOSED" },
      { value: "NO_REFERENCE", expected: "NO REFERENCE" },
    ];

    const { rerender } = render(<StatusBadge value="NORMAL" />);
    for (const s of states) {
      rerender(<StatusBadge value={s.value} />);
      expect(screen.getByText(s.expected)).toBeInTheDocument();
    }
  });

  it("enforces required attributes, remember-me toggle, and forgot-password link", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/Hospital Email/i) as HTMLInputElement;
    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    expect(emailInput.required).toBe(true);
    expect(emailInput.type).toBe("email");
    expect(passwordInput.required).toBe(true);
    expect(passwordInput.type).toBe("password");

    const rememberCheckbox = screen.getByLabelText(/Remember me/i) as HTMLInputElement;
    expect(rememberCheckbox.checked).toBe(true);
    fireEvent.click(rememberCheckbox);
    expect(rememberCheckbox.checked).toBe(false);

    const forgotLink = screen.getByRole("link", { name: /Forgot password\?/i });
    expect(forgotLink.getAttribute("href")).toBe("/forgot-password");
  });

  it("displays an accessible alert banner when authentication fails", async () => {
    mockLogin.mockRejectedValueOnce({
      response: { data: { message: "Invalid email or password." } },
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Hospital Email/i), {
      target: { value: "wrong@citygeneral.org" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "WrongPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Sign In$/i }));

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("Invalid email or password.");
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("opens the Viewer Registration modal when clicking Register Viewer Account", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Register Viewer Account/i })
    );

    expect(
      screen.getByRole("heading", { name: /Register Viewer Account/i })
    ).toBeInTheDocument();
  });
});
