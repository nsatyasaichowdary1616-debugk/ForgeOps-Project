import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Bot,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  GitBranch,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Settings,
  ShieldCheck,
  User as UserIcon,
  Wrench,
  X,
} from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { GeometricEmblem } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";

const NAV_GROUPS = [
  {
    group: "Operations",
    items: [
      { to: "/", label: "Command Center", icon: LayoutDashboard, end: true },
      { to: "/requests", label: "Requests", icon: Inbox },
    ],
  },
  {
    group: "Orchestration",
    items: [
      { to: "/workflows", label: "Workflows", icon: GitBranch },
      { to: "/agents", label: "AI Agents", icon: Bot },
      { to: "/approvals", label: "Approvals", icon: CheckSquare },
    ],
  },
  {
    group: "Intelligence",
    items: [
      { to: "/knowledge", label: "Knowledge Center", icon: FileText },
      { to: "/integrations", label: "Integrations", icon: Wrench },
    ],
  },
  {
    group: "Governance",
    items: [
      { to: "/observability", label: "Observability", icon: Activity },
      { to: "/audit-logs", label: "Audit Logs", icon: ScrollText },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const FLAT_NAV = NAV_GROUPS.flatMap((g) => g.items);

export function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("forgeops_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
    setAccountMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [accountMenuOpen]);

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    setMobileMenuOpen(false);
    await logout();
    navigate("/login", { replace: true });
  };

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("forgeops_sidebar_collapsed", String(next));
    } catch {
      // ignore storage failure
    }
  };

  const activeItem =
    FLAT_NAV.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    ) || FLAT_NAV[0];

  return (
    <div className="flex min-h-screen bg-[#F6F3EC] text-[#18181B]">
      {/* Desktop Collapsible Atelier Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-[#18181B]/12 bg-[#EFEAE0]/90 transition-all duration-200 lg:flex ${
          collapsed ? "w-[74px]" : "w-64"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#18181B]/10 px-4">
          <div className="flex min-w-0 items-center gap-3">
            <GeometricEmblem className="h-9 w-9 shrink-0" />
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate font-serif text-sm font-semibold tracking-wider text-[#18181B]">
                  FORGEOPS
                </div>
                <div className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-[#9A6B2F]">
                  Archival Control
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-1.5 text-[#52525B] transition-colors hover:bg-[#18181B]/[0.06] hover:text-[#18181B]"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((grp) => (
            <div key={grp.group}>
              {!collapsed && (
                <p className="mb-1.5 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#52525B]">
                  {grp.group}
                </p>
              )}
              <div className="space-y-1">
                {grp.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    title={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-150 ${
                        collapsed ? "justify-center px-0" : ""
                      } ${
                        isActive
                          ? "border border-[#9A6B2F]/40 bg-[#FCFBF7] text-[#18181B] shadow-paper"
                          : "border border-transparent text-[#52525B] hover:bg-[#FCFBF7]/60 hover:text-[#18181B]"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? "text-[#9A6B2F]" : "text-[#52525B]"
                          }`}
                        />
                        {!collapsed && <span className="truncate">{label}</span>}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-[#18181B]/10 p-3">
          {!collapsed && (
            <div className="mb-2.5 flex items-center gap-2.5 rounded-lg border border-[#18181B]/12 bg-[#FCFBF7] p-2.5 shadow-paper">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#2E6F5E]/30 bg-[#2E6F5E]/10 text-[#2E6F5E]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-[#18181B]">
                  {user?.full_name}
                </p>
                <p className="truncate font-mono text-[10px] uppercase tracking-wider text-[#9A6B2F]">
                  {user?.role}
                </p>
              </div>
            </div>
          )}
          <button
            onClick={() => void handleLogout()}
            title={collapsed ? "Sign Out" : undefined}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#18181B]/14 bg-[#FCFBF7] px-3 py-2 text-xs font-medium text-[#18181B] transition-colors hover:border-[#9F2B2B]/40 hover:bg-[#9F2B2B]/[0.06] hover:text-[#9F2B2B]"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#18181B]/45 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[#18181B]/14 bg-[#EFEAE0] p-4">
            <div className="mb-4 flex items-center justify-between border-b border-[#18181B]/10 pb-3">
              <div className="flex items-center gap-2.5">
                <GeometricEmblem className="h-8 w-8" />
                <span className="font-serif text-sm font-semibold tracking-wider text-[#18181B]">
                  FORGEOPS
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1 text-[#52525B] hover:bg-[#18181B]/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto">
              {NAV_GROUPS.map((grp) => (
                <div key={grp.group}>
                  <p className="mb-1 px-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                    {grp.group}
                  </p>
                  <div className="space-y-1">
                    {grp.items.map(({ to, label, icon: Icon, end }) => (
                      <NavLink
                        key={to}
                        to={to}
                        end={end}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium ${
                            isActive
                              ? "border border-[#9A6B2F]/40 bg-[#FCFBF7] text-[#18181B]"
                              : "text-[#52525B] hover:bg-[#FCFBF7]/60 hover:text-[#18181B]"
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0 text-[#9A6B2F]" />
                        <span>{label}</span>
                      </NavLink>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-col border-b border-[#18181B]/12 bg-[#FCFBF7]/92 backdrop-blur-sm">
          <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg border border-[#18181B]/14 bg-[#F6F3EC] p-1.5 text-[#18181B] hover:bg-[#EFEAE0] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1.5 text-xs text-[#52525B]">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#9A6B2F]">
                  ForgeOps
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[#52525B]/60" />
                <span className="truncate font-medium text-[#18181B]">
                  {activeItem.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <div className="hidden items-center gap-2 rounded-full border border-[#2E6F5E]/30 bg-[#2E6F5E]/10 px-2.5 py-1 text-[11px] text-[#2E6F5E] sm:flex">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2E6F5E]" />
                <span className="font-mono">Operational</span>
              </div>

              {/* Visible Top-Right Account Menu */}
              <div ref={accountMenuRef} className="relative">
                <button
                  type="button"
                  data-testid="account-menu-button"
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  className="flex items-center gap-2 rounded-lg border border-[#18181B]/14 bg-[#F6F3EC] px-2.5 py-1.5 text-left transition hover:border-[#9A6B2F]/55 hover:bg-[#EFEAE0]"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#18181B]/12 bg-[#FCFBF7] text-[#9A6B2F]">
                    <UserIcon className="h-3.5 w-3.5" />
                  </span>
                  <div className="hidden min-w-0 max-w-[200px] sm:block">
                    <p className="truncate font-mono text-[11px] text-[#18181B]">
                      {user?.email}
                    </p>
                  </div>
                  <span className="rounded border border-[#9A6B2F]/35 bg-[#FCFBF7] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7D5522]">
                    {user?.role || "viewer"}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[#52525B] transition-transform ${
                      accountMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    data-testid="account-menu-dropdown"
                    className="paper-surface absolute right-0 z-50 mt-2 w-72 rounded-xl border border-[#18181B]/16 bg-[#FCFBF7] p-3 shadow-paper"
                  >
                    <div className="mb-2.5 rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-[#18181B]">
                          {user?.full_name}
                        </p>
                        <span className="shrink-0 rounded border border-[#9A6B2F]/35 bg-[#FCFBF7] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#7D5522]">
                          {user?.role || "viewer"}
                        </span>
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px] text-[#7D5522]">
                        {user?.email}
                      </p>
                      <p className="mt-1.5 font-mono text-[10px] text-[#52525B]">
                        Signed JWT Session · Server RBAC
                      </p>
                    </div>

                    <div className="space-y-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          navigate("/settings");
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#18181B] transition hover:bg-[#EFEAE0]"
                      >
                        <Settings className="h-3.5 w-3.5 text-[#52525B]" />
                        Account &amp; Settings
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="header-logout-button"
                        onClick={() => void handleLogout()}
                        className="flex w-full items-center gap-2 rounded-lg border border-[#9F2B2B]/30 bg-[#9F2B2B]/[0.06] px-3 py-2 text-xs font-semibold text-[#9F2B2B] transition hover:bg-[#9F2B2B]/12"
                      >
                        <LogOut className="h-3.5 w-3.5 text-[#9F2B2B]" />
                        Logout
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Mobile Compact Quick-Nav Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto border-t border-[#18181B]/10 px-4 py-1.5 lg:hidden">
            {FLAT_NAV.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    isActive
                      ? "border border-[#9A6B2F]/40 bg-[#EFEAE0] text-[#18181B]"
                      : "text-[#52525B] hover:text-[#18181B]"
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          <div key={location.pathname} className="animate-page-enter">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
