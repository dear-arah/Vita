import { useEffect, useState } from "react";
import { Dashboard } from "./pages/Dashboard.tsx";
import { Developers } from "./pages/Developers.tsx";
import { Patient } from "./pages/Patient.tsx";
import { ReportPage } from "./pages/Report.tsx";
import { Settings } from "./pages/Settings.tsx";

const NAV = [
  { path: "", label: "Patient", more: " assistant" },
  { path: "dashboard", label: "Provider", more: " demo" },
  { path: "settings", label: "Settings", more: "" },
  { path: "developers", label: "Developers", more: "" },
];

function useRoute() {
  const read = () => window.location.hash.replace(/^#\/?/, "").split("/");
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => { setRoute(read()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export const Logo = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="var(--brand)" />
    <path d="M5 17h5l3-7 5 13 3-6h6" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function App() {
  const [page = "", param = ""] = useRoute();
  const embedded = new URLSearchParams(window.location.search).has("embed");
  return (
    <div className={embedded ? "app embedded" : "app"}>
      {!embedded && (
        <header className="topbar">
          <a className="brand" href="#/"><Logo /><span>Vita</span><em>Demo</em></a>
          <nav aria-label="Main">
            {NAV.map((item) => (
              <a key={item.path} href={`#/${item.path}`} aria-current={page === item.path ? "page" : undefined}>{item.label}<span className="more">{item.more}</span></a>
            ))}
          </nav>
        </header>
      )}
      <main>
        {page === "dashboard" ? <Dashboard /> : page === "report" ? <ReportPage key={param} id={param} /> : page === "settings" ? <Settings /> : page === "developers" ? <Developers /> : <Patient />}
      </main>
    </div>
  );
}
