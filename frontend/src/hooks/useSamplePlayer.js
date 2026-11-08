import { useEffect, useRef, useState } from "react";

export default function useSamplePlayer() {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(""); // URL currently playing
  useEffect(() => () => audioRef.current?.pause(), []);

  function stop() {
    audioRef.current?.pause();
    setPlaying("");
  }
  function toggle(url) {
    if (playing === url) return stop();
    audioRef.current?.pause();
    const a = new Audio(url);
    audioRef.current = a;
    const clear = () => setPlaying((p) => (p === url ? "" : p));
    a.onended = clear;
    a.onerror = clear;
    a.play().then(() => setPlaying(url)).catch(clear);
  }
  return { playing, toggle, stop };
}