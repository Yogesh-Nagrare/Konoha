import { useEffect, useState } from "react";

function parse() {
  const m = window.location.hash.match(/^#\/project\/([a-f0-9]{24})$/i);
  return m ? { page: "project", id: m[1] } : { page: "home" };
}

export function useRoute() {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const onChange = () => setRoute(parse());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export const projectLink = (id) => `#/project/${id}`;