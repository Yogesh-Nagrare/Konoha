import { useRoute } from "./hooks/useRoute.js";
import HomePage from "./pages/HomePage.jsx";
import EditorPage from "./pages/EditorPage.jsx";
import ProvideBanner from "./components/common/ProviderBanner.jsx";
import Doodles from "./components/common/Doodles.jsx";
import { useEffect, useState } from "react";
import LandingPage from "./pages/LandingPage.jsx";


export default function App() {
  const route = useRoute();
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    if (!window.location.hash) {
      window.location.hash = "/welcome";
    }
    const on = () => setHash(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const isLanding = hash.startsWith("#/welcome");
  return (
    <div className="app">
      <Doodles back={route.page === "project"} />
      <header className="topbar">
        <a href="#/welcome" className="brand">Reach Studio</a>
        <span className="tagline">Dub videos into Indian languages</span>
        {route.page !== "project" && (
          <a className="stamp-credit" href="https://gnani.ai" target="_blank" rel="noreferrer">
            Speech powered by Gnani.ai
          </a>
        )}
        <nav className="topnav" aria-label="Main">
          <a href="#/welcome" className={isLanding ? "on" : ""}>Home</a>
          <a href="#/" className={!isLanding ? "on" : ""}>Studio</a>
        </nav>
        <ProvideBanner />
      </header>
        <main className={isLanding ? "bare" : undefined}>{route.page === "project" ? <EditorPage id={route.id} /> : isLanding ? <LandingPage /> : <HomePage />}</main>
      <footer className="credit">
        Speech and voices by <a href="https://gnani.ai" target="_blank" rel="noreferrer">Gnani.ai</a> · Built for the Great Indian AI Internship Challenge
      </footer>
    </div>
  );
}