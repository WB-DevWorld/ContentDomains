"use client";
import Link from "next/link";
import { useEarlyText } from "./early-text";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import Icon from "@/components/Icon";
import { exploreHref } from "./explore-href";
import { useSession } from "./session";
import "./first-screen.css";

const memberMark = "matlao:member-here";
const styles = ["Braids", "Cuts", "Locs", "Wigs"];

/**
 * Whether to say what Matlao is for (M-173). Visitors see it; members do not. It is there while
 * sign-in is checked, so the page does not jump for the visitor it is written for, except in a
 * browser where someone has signed in before.
 */
export function useFirstScreen() {
  const { session, status } = useSession();
  const [memberHere, setMemberHere] = useState(false);
  useEffect(() => {
    try {
      if (session) localStorage.setItem(memberMark, "1");
      else if (status === "guest") localStorage.removeItem(memberMark);
      setMemberHere(localStorage.getItem(memberMark) === "1");
    } catch { /* storage unavailable: a visitor's page */ }
  }, [session, status]);
  return !session && (status === "guest" || (status === "loading" && !memberHere));
}

/** The promise, then the search that keeps it: a look and an area. Without scripts it is a plain link to Explore. */
export function FirstScreen() {
  const router = useRouter();
  const [look, setLook] = useState("");
  const [area, setArea] = useState("");
  const lookBox = useEarlyText(setLook), areaBox = useEarlyText(setArea);
  function search(event: FormEvent) {
    event.preventDefault();
    // One search of both, so that a place with nothing yet also shows what is nearby.
    router.push(exploreHref({ q: [look.trim(), area.trim()].filter(Boolean).join(" "), area: "", domain: "hair" }));
  }
  return <section className="fs-welcome" aria-labelledby="fs-promise">
    <h1 id="fs-promise">See a hairstyle you like. Find who does it near you.</h1>
    <p>Real work from the people who did it.</p>
    <form action="/explore/" method="get" role="search" aria-label="Find a hairstyle near you" onSubmit={search}>
      <label>Hairstyle<input ref={lookBox} type="search" name="q" autoComplete="off" enterKeyHint="search" placeholder="Knotless braids" maxLength={80} value={look} onChange={event => setLook(event.target.value)} /></label>
      <label>Area<input ref={areaBox} type="search" name="area" autoComplete="off" enterKeyHint="search" placeholder="Osu" maxLength={60} value={area} onChange={event => setArea(event.target.value)} /></label>
      <button type="submit" className="ct-button"><Icon name="search" size={18} />Search</button>
    </form>
    <nav aria-label="Popular styles">{styles.map(style => <Link key={style} href={"/explore/?style=" + encodeURIComponent(style)}>{style}</Link>)}</nav>
  </section>;
}
