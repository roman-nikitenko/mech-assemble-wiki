import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import mainBg from "../assets/main-bg.png";
import logo from "../assets/wiki-logo-3.webp";
import { CalendarPopup } from "../components/CalendarPopup";
import newMark from "../assets/new-mark.png";
import { useSectionNews } from "../lib/useSectionNews";

const TABS = [
  { to: "/", label: "Mechs", section: "mechs" },
  { to: "/builds", label: "Builds" },
  { to: "/weapons", label: "Weapons", section: "weapons" },
  { to: "/accessories", label: "Accessories", section: "accessories" },
  { to: "/pilots", label: "Pilots", section: "pilots" },
  { to: "/drones", label: "Drones", section: "drones" },
  { to: "/aircraft", label: "Aircraft", section: "aircraft" },
  { to: "/final-raid", label: "Final Raid", section: "finalRaid" },
  { to: "/modules", label: "Attack Module", section: "modules" },
  { to: "/chips", label: "Chips", section: "chips" },
  { to: "/calendar", label: "Calendar", section: "calendar" },
  { to: "/feedback", label: "Feedback" },
];

// `section` names the tab's key in GET /api/latest; tabs without one never
// get the "something new" mark.
const buttonStyles = 'border rounded-lg border-accent px-2 py-1';

function UserIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.5 20.25a7.5 7.5 0 0 1 15 0v.25H4.5v-.25Z" />
    </svg>
  );
}

export function PublicLayout() {
  const { pathname } = useLocation();
  const { isAuthenticated, isLoading, me } = useAuth();

  const isActive = (to: string) =>
    to === "/" ? pathname === "/" || pathname.startsWith("/mechs") : pathname.startsWith(to);
  const hasNews = useSectionNews(TABS.find((tab) => isActive(tab.to))?.section);

  return (
    <div className="flex relative min-h-screen flex-col">
      <div className="h-screen w-full fixed flex min-h-screen flex-col bg-bottom bg-no-repeat bg-size-[100%_auto] after:absolute after:inset-x-0 after:z-0 after:bottom-0 after:h-50 after:content-['']
             after:bg-linear-to-t after:from-bg after:to-bg/0"
        style={{ backgroundImage: `url(${mainBg})` }}
      ></div>
      <header className="mx-auto w-full z-10 max-w-6xl px-4 pt-6">
        <div className="flex items-center justify-between">
          <Link to="/">
            {/* The image carries the name, so alt holds the text. It is a div, not an h1: each page owns the single h1. The logo file has
                transparent margins; the negative margin trims them so the header
                doesn't grow taller than the logo's visible art. */}
            <div>
              <img src={logo} alt="Mech Assemble Wiki" className="-my-2 h-14 w-auto object-contain sm:h-20" />
            </div>
          </Link>
          <div className="flex items-center gap-4  ">
            {/* Filled, unlike the outlined Log in beside it: Support is the action we
                want noticed. Not in TABS — the menu is for wiki content. */}
            {/* On phones only the heart shows (the label stays for screen readers). */}
            <CalendarPopup />
            <Link
              to="/support"
              aria-label="Support"
              className="rounded-lg border border-accent bg-accent px-2 py-1 text-sm font-semibold text-bg hover:brightness-110"
            >
              <span aria-hidden="true">❤️</span>
              <span className="hidden sm:inline"> Support</span>
            </Link>
            {isAuthenticated ? (
              <>
                {/* Icon-only on every screen size (name lives in aria-label).
                    Log out lives inside the profile page, next to the tabs. */}
                <Link
                  to="/profile"
                  aria-label={me?.nickname ?? "My Profile"}
                  className="flex items-center text-ink hover:text-accent"
                >
                  <UserIcon className="h-6 w-6" />
                </Link>
              </>
            ) : (
              <Link
                to="/login"
                aria-disabled={isLoading}
                aria-label="Log in"
                className={`${buttonStyles} flex items-center text-sm font-semibold text-accent hover:brightness-110`}
              >
                {/* Phones: just the user icon; from sm up the words too. */}
                <UserIcon className="h-5 w-5 sm:hidden" />
                <span className="hidden sm:inline">Log in</span>
              </Link>
            )}
            {/* No Admin link on purpose — the admin area is reached by
                typing /admin directly (it has its own login). */}
          </div>
        </div>
        <nav aria-label="Site sections" className="mt-4 flex gap-1 overflow-x-auto border-b border-edge">
          {TABS.map((tab) => (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={isActive(tab.to) ? "page" : undefined}
              className={`relative flex min-h-11 items-center whitespace-nowrap px-4 text-sm font-semibold transition-colors ${
                isActive(tab.to)
                  ? "border-b-2 border-accent text-accent"
                  : "text-ink-dim hover:text-ink"
              }`}
            >
              {tab.label}
              {hasNews(tab.section) && <img src={newMark} alt="new items" className="absolute right-0.5 top-1 h-3 w-3" />}
            </Link>
          ))}
        </nav>
      </header>

      {/* z-20, not z-10: the footer below is also a z-10 flex item, so at equal
          z-index it would paint OVER the page content (later in DOM order) and
          swallow anything that overflows downward — an open quality dropdown on
          the last row of the build editor, for one. Both still clear the fixed
          background image, which sits at z-auto. */}
      <div className="flex-1 z-20">
        <Outlet />
      </div>

      <footer className="mt-16 border-t border-edge bg-surface z-10">
        <div className="mx-auto max-w-6xl px-4 py-8 text-ink-dim">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <Link to="/">
              <img src={logo} alt="Mech Assemble Wiki" className="-my-2 h-20 w-auto place-self-center" />
            </Link>
            <nav aria-label="Footer" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {TABS.map((tab) => (
                <Link key={tab.to} to={tab.to} className="hover:text-accent">
                  {tab.label}
                </Link>
              ))}
              <Link to="/support" className="hover:text-accent">
                <span aria-hidden="true">❤️</span> Support
              </Link>
            </nav>
          </div>
          {/* Unofficial fan-site disclaimer — the important part for a
              community wiki. No developer name is asserted (we don't invent
              one); "respective owners" covers the game's trademarks and art. */}
          <p className="mt-6 text-xs leading-relaxed">
            Fan-made, unofficial community wiki. &ldquo;Mech Assemble: Zombie Swarm&rdquo;
            and all related names, artwork, and assets are trademarks and copyrights of
            their respective owners. This site is not affiliated with or endorsed by them.
          </p>
          <p className="mt-2 text-xs">
            &copy; {new Date().getFullYear()} Mech Assemble Wiki.
          </p>
        </div>
      </footer>
    </div>
  );
}
