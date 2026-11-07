"use client";

export default function GuidesError({ retry }: { retry: () => void }) {
  return <section className="state-panel" role="alert">
    <h1>Couldn’t load repair guides</h1>
    <p>Something went wrong while loading the guides. Please try again.</p>
    <button className="button" type="button" onClick={retry}>Try again</button>
  </section>;
}
