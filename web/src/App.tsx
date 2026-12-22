import { useEffect, useState } from "react";
import { Dashboard } from "./pages/Dashboard.tsx";
import { Developers } from "./pages/Developers.tsx";
import { Home } from "./pages/Home.tsx";
import { Patient } from "./pages/Patient.tsx";
import { ReportPage } from "./pages/Report.tsx";
import { Settings } from "./pages/Settings.tsx";
import { Icon, Logo, thumb } from "./ui.tsx";

const NAV = [
  { path: "intake", label: "Patient", icon: "person" },
  { path: "dashboard", label: "Provider", icon: "inbox" },
  { path: "configuration", label: "Configuration", icon: "sliders" },
  { path: "developers", label: "Developers", icon: "code" },
] as const;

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

export function App() {
  const [page = "", param = ""] = useRoute();
  const embedded = new URLSearchParams(window.location.search).has("embed");
  // The website widget opens straight into the intake. "settings" is the old address of Configuration.
  const route = embedded ? "intake" : page === "settings" ? "configuration" : page;
  // A report belongs to the provider's side.
  const section = route === "report" ? "dashboard" : route;
  const active = NAV.findIndex((item) => item.path === section);
  return (
    <div className={`app route-${route || "home"}${embedded ? " embedded" : ""}`}>
      {!embedded && (
        <header className="topbar">
          <a className="brand" href="#/" aria-label="Vita home"><Logo /><span>Vita</span></a>
          <nav aria-label="Main" className={active < 0 ? "segmented none" : "segmented"} style={thumb(NAV.length, active)}>
            {NAV.map((item) => (
              <a key={item.path} href={`#/${item.path}`} aria-current={section === item.path ? "page" : undefined}><Icon name={item.icon} size={22} /><span>{item.label}</span></a>
            ))}
          </nav>
          <div className="top-action"><a className="button primary small" href="#/intake">Start intake</a></div>
        </header>
      )}
      <main>
        {route === "intake" ? <Patient /> : route === "dashboard" ? <Dashboard /> : route === "report" ? <ReportPage key={param} id={param} /> : route === "configuration" ? <Settings /> : route === "developers" ? <Developers /> : <Home />}
      </main>
    </div>
  );
}
